import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_DIGITAL_PRODUCT_CATEGORIES,
  DEFAULT_NAIRA_PER_GGG,
  DIGITAL_PRODUCT_CATEGORIES_SETTINGS_KEY,
  DigitalListingMetaRecord,
  DigitalOrderRecord,
  DigitalProductRecord,
  calculateRedeemCreditsCost,
  normalizeSafeHttpUrl,
  parseDigitalProductCategories,
  sanitizeOrderForBuyer,
  sanitizePublicDigitalProduct,
} from '../lib/digitalProducts';

export interface DigitalRouteAuthResult {
  ok?: boolean;
  isAdmin?: boolean;
  userId?: string;
  email?: string;
  token?: string;
  error?: string;
  status: number;
}

export interface DigitalProductsRouteDeps {
  verifyServerUserToken: (req: Request) => Promise<DigitalRouteAuthResult>;
  verifyServerAdminToken: (req: Request) => Promise<DigitalRouteAuthResult>;
  getServerSupabaseConfig: () => { url: string; key: string };
  getPaystackSecretKey?: () => Promise<string | null>;
  processedPaystackRefs?: Set<string>;
  fetchImpl?: typeof fetch;
}

function getPrivateBaseDir(): string {
  return path.resolve(
    process.env.DIGITAL_PRODUCTS_DATA_DIR || path.resolve(process.cwd(), 'private_uploads')
  );
}

function getListingMetaStorePath(): string {
  return path.resolve(getPrivateBaseDir(), '.digital_listing_meta.json');
}

function getOrdersStorePath(): string {
  return path.resolve(getPrivateBaseDir(), '.digital_products_orders.json');
}

function ensurePrivateDir(): void {
  const dir = getPrivateBaseDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function atomicWriteJson(filePath: string, payload: unknown): void {
  ensurePrivateDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  ensurePrivateDir();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(raw) as T;
    }
  } catch (err) {
    console.warn('[DigitalProducts] Failed reading JSON store:', err);
  }
  return fallback;
}

function readAllListingMeta(): Record<string, DigitalListingMetaRecord> {
  const raw = readJsonSafe<Record<string, DigitalListingMetaRecord>>(getListingMetaStorePath(), {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw;
}

function writeAllListingMeta(metaMap: Record<string, DigitalListingMetaRecord>): void {
  atomicWriteJson(getListingMetaStorePath(), metaMap);
}

function readLocalOrders(): DigitalOrderRecord[] {
  const raw = readJsonSafe<DigitalOrderRecord[]>(getOrdersStorePath(), []);
  return Array.isArray(raw) ? raw : [];
}

function saveLocalOrder(order: DigitalOrderRecord): void {
  const orders = readLocalOrders();
  const idx = orders.findIndex((o) => o.orderId === order.orderId);
  if (idx >= 0) {
    orders[idx] = order;
  } else {
    orders.unshift(order);
  }
  atomicWriteJson(getOrdersStorePath(), orders);
}

// Per-key async mutex to prevent concurrent duplicate credit deductions
const activeLocks = new Map<string, Promise<unknown>>();
async function withMutex<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = activeLocks.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  activeLocks.set(key, prev.then(() => current));
  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (activeLocks.get(key) === current) {
      activeLocks.delete(key);
    }
  }
}

async function fetchCategoriesFromSupabase(deps: DigitalProductsRouteDeps): Promise<string[]> {
  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const doFetch = deps.fetchImpl || fetch;
  if (!supabaseUrl || !supabaseKey) return [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES];

  try {
    const resp = await doFetch(
      `${supabaseUrl}/rest/v1/app_settings?key=eq.${encodeURIComponent(DIGITAL_PRODUCT_CATEGORIES_SETTINGS_KEY)}&select=value`,
      { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` } }
    );
    if (!resp.ok) return [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES];
    const rows = await resp.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return parseDigitalProductCategories(rows[0]?.value);
    }
  } catch {}
  return [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES];
}

async function fetchCreditExchangeRate(deps: DigitalProductsRouteDeps): Promise<number> {
  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const doFetch = deps.fetchImpl || fetch;
  if (!supabaseUrl || !supabaseKey) return DEFAULT_NAIRA_PER_GGG;

  try {
    const resp = await doFetch(
      `${supabaseUrl}/rest/v1/app_settings?key=eq.credit_exchange_rate&select=value`,
      { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` } }
    );
    if (!resp.ok) return DEFAULT_NAIRA_PER_GGG;
    const rows = await resp.json();
    const parsed = Array.isArray(rows) && rows.length > 0 ? Number(rows[0]?.value) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  } catch {}
  return DEFAULT_NAIRA_PER_GGG;
}

interface RawBusinessListingRow {
  id: string;
  business_profile_id?: string | null;
  user_id?: string | null;
  title?: string | null;
  description?: string | null;
  long_description?: string | null;
  price?: number | null;
  image_url?: string | null;
  extra_images?: string[] | null;
  is_active?: boolean | null;
  is_featured?: boolean | null;
  listing_type?: string | null;
  created_at?: string | null;
}

interface RawBusinessProfileRow {
  id?: string | null;
  user_id?: string | null;
  business_name?: string | null;
  logo_url?: string | null;
  is_verified?: boolean | null;
}

async function fetchListingById(
  listingId: string,
  deps: DigitalProductsRouteDeps,
  token?: string
): Promise<RawBusinessListingRow | null> {
  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const doFetch = deps.fetchImpl || fetch;
  if (!supabaseUrl || !supabaseKey) return null;

  const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || token || supabaseKey;
  const resp = await doFetch(
    `${supabaseUrl}/rest/v1/business_listings?id=eq.${encodeURIComponent(listingId)}&select=*`,
    { headers: { apikey: supabaseKey, Authorization: `Bearer ${bearer}` } }
  );
  if (!resp.ok) return null;
  const rows = await resp.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function fetchActiveDigitalListings(
  deps: DigitalProductsRouteDeps
): Promise<{ items: DigitalProductRecord[]; rate: number }> {
  const metaMap = readAllListingMeta();
  const digitalListingIds = Object.keys(metaMap).filter((id) => {
    const meta = metaMap[id];
    return Boolean(meta?.isDigital && normalizeSafeHttpUrl(meta.accessUrl));
  });

  const rate = await fetchCreditExchangeRate(deps);
  if (digitalListingIds.length === 0) {
    return { items: [], rate };
  }

  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const doFetch = deps.fetchImpl || fetch;
  if (!supabaseUrl || !supabaseKey) {
    return { items: [], rate };
  }

  const inExpr = digitalListingIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
  const listingsResp = await doFetch(
    `${supabaseUrl}/rest/v1/business_listings?id=in.(${encodeURIComponent(inExpr)})&is_active=eq.true&select=*&order=created_at.desc`,
    { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` } }
  );

  if (!listingsResp.ok) {
    return { items: [], rate };
  }

  const listingRows: RawBusinessListingRow[] = (await listingsResp.json().catch(() => [])) || [];
  if (!Array.isArray(listingRows) || listingRows.length === 0) {
    return { items: [], rate };
  }

  const bizIds = Array.from(
    new Set(listingRows.map((l) => l.business_profile_id).filter((id): id is string => Boolean(id)))
  );
  const bizById = new Map<string, RawBusinessProfileRow>();

  if (bizIds.length > 0) {
    try {
      const bizIn = bizIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
      const bizResp = await doFetch(
        `${supabaseUrl}/rest/v1/business_profiles?id=in.(${encodeURIComponent(bizIn)})&select=id,user_id,business_name,logo_url,is_verified`,
        { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` } }
      );
      if (bizResp.ok) {
        const bizRows: RawBusinessProfileRow[] = (await bizResp.json().catch(() => [])) || [];
        for (const b of bizRows) {
          if (b?.id) bizById.set(b.id, b);
        }
      }
    } catch {}
  }

  const items: DigitalProductRecord[] = [];
  for (const row of listingRows) {
    const meta = metaMap[row.id];
    const safeUrl = normalizeSafeHttpUrl(meta?.accessUrl);
    if (!meta || !meta.isDigital || !safeUrl) continue;

    const biz = row.business_profile_id ? bizById.get(row.business_profile_id) : undefined;
    const price = Math.max(0, Number(row.price) || 0);
    items.push({
      id: row.id,
      business_profile_id: row.business_profile_id || null,
      user_id: row.user_id || biz?.user_id || null,
      title: String(row.title || 'Digital Product'),
      description: String(row.description || ''),
      long_description: row.long_description || undefined,
      category: meta.category || DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0],
      price,
      credit_cost: calculateRedeemCreditsCost(price, rate),
      image_url: row.image_url || '',
      extra_images: Array.isArray(row.extra_images) ? row.extra_images : [],
      digital_access_url: safeUrl,
      access_instructions:
        meta.accessInstructions ||
        'Unlocked via GGD Redeem Hub. Open your digital product link directly below.',
      is_active: Boolean(row.is_active),
      is_digital: true,
      is_featured: Boolean(row.is_featured),
      status: row.is_active ? 'published' : 'draft',
      seller_name: biz?.business_name || 'GGD Verified Business',
      seller_logo_url: biz?.logo_url || null,
      seller_verified: Boolean(biz?.is_verified),
      created_at: row.created_at || undefined,
      updated_at: meta.updatedAt,
    });
  }

  return { items, rate };
}

export function registerDigitalProductsRoutes(
  app: Express,
  deps: DigitalProductsRouteDeps
): void {
  const { verifyServerUserToken, getServerSupabaseConfig } = deps;
  const doFetch = deps.fetchImpl || fetch;

  // ----------------------------------------------------
  // DYNAMIC DIGITAL PRODUCT CATEGORIES (from app_settings)
  // ----------------------------------------------------
  app.get('/api/digital-products/categories', async (_req: Request, res: Response) => {
    try {
      const categories = await fetchCategoriesFromSupabase(deps);
      return res.json({ success: true, categories });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to load categories',
        categories: [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES],
      });
    }
  });

  // ----------------------------------------------------
  // LISTING DIGITAL CLASSIFICATION METADATA (Owner / Admin Only)
  // ----------------------------------------------------
  app.get('/api/digital-products/listing-meta/:listingId', async (req: Request, res: Response) => {
    try {
      const auth = await verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Authentication required' });
      }

      const listingId = String(req.params.listingId || '').trim();
      if (!listingId) {
        return res.status(400).json({ success: false, error: 'Missing listingId' });
      }

      const listing = await fetchListingById(listingId, deps, auth.token);
      if (!listing) {
        return res.status(404).json({ success: false, error: 'Listing not found' });
      }

      if (listing.user_id !== auth.userId && !auth.isAdmin) {
        return res.status(403).json({ success: false, error: 'You do not have permission to view this listing metadata.' });
      }

      const metaMap = readAllListingMeta();
      const meta = metaMap[listingId] || null;
      return res.json({ success: true, meta });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch listing digital metadata' });
    }
  });

  app.put('/api/digital-products/listing-meta/:listingId', async (req: Request, res: Response) => {
    try {
      const auth = await verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Authentication required' });
      }

      const listingId = String(req.params.listingId || '').trim();
      if (!listingId) {
        return res.status(400).json({ success: false, error: 'Missing listingId' });
      }

      const listing = await fetchListingById(listingId, deps, auth.token);
      if (!listing) {
        return res.status(404).json({ success: false, error: 'Business listing not found' });
      }

      if (listing.user_id !== auth.userId && !auth.isAdmin) {
        return res.status(403).json({ success: false, error: 'You do not own this business listing.' });
      }

      const isDigital = Boolean(req.body?.isDigital);
      const metaMap = readAllListingMeta();

      if (!isDigital) {
        delete metaMap[listingId];
        writeAllListingMeta(metaMap);
        return res.json({ success: true, isDigital: false, meta: null });
      }

      const safeUrl = normalizeSafeHttpUrl(req.body?.accessUrl);
      if (!safeUrl) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid digital product access URL starting with http:// or https://.',
        });
      }

      const category = String(req.body?.category || '').trim() || DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0];
      const accessInstructions = String(req.body?.accessInstructions || '').trim() || undefined;

      const record: DigitalListingMetaRecord = {
        listingId,
        isDigital: true,
        category,
        accessUrl: safeUrl,
        accessInstructions,
        updatedBy: auth.userId,
        updatedAt: new Date().toISOString(),
      };

      metaMap[listingId] = record;
      writeAllListingMeta(metaMap);

      return res.json({ success: true, isDigital: true, meta: record });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save listing digital metadata' });
    }
  });

  app.delete('/api/digital-products/listing-meta/:listingId', async (req: Request, res: Response) => {
    try {
      const auth = await verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Authentication required' });
      }

      const listingId = String(req.params.listingId || '').trim();
      const listing = listingId ? await fetchListingById(listingId, deps, auth.token) : null;

      if (listing && listing.user_id !== auth.userId && !auth.isAdmin) {
        return res.status(403).json({ success: false, error: 'Not authorized to remove metadata for this listing.' });
      }

      const metaMap = readAllListingMeta();
      if (metaMap[listingId]) {
        delete metaMap[listingId];
        writeAllListingMeta(metaMap);
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to remove listing metadata' });
    }
  });

  // ----------------------------------------------------
  // CUSTOMER DIGITAL PRODUCTS CATALOG (NEVER leaks access URLs)
  // ----------------------------------------------------
  app.get('/api/digital-products', async (req: Request, res: Response) => {
    try {
      const [{ items, rate }, categories] = await Promise.all([
        fetchActiveDigitalListings(deps),
        fetchCategoriesFromSupabase(deps),
      ]);

      let purchasedIds = new Set<string>();
      try {
        const auth = await verifyServerUserToken(req);
        if (auth.ok && auth.userId) {
          const userOrders = readLocalOrders().filter(
            (o) => o.userId === auth.userId && o.status === 'completed'
          );
          purchasedIds = new Set(userOrders.map((o) => o.productId));
        }
      } catch {}

      const publicProducts = items.map((item) => ({
        ...sanitizePublicDigitalProduct(item),
        is_purchased: purchasedIds.has(item.id),
      }));

      return res.json({
        success: true,
        products: publicProducts,
        categories,
        creditExchangeRate: rate,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load digital products' });
    }
  });

  // ----------------------------------------------------
  // MY PURCHASED PRODUCTS (Persistent unlocked access links for buyer)
  // ----------------------------------------------------
  app.get('/api/digital-products/my-purchases', async (req: Request, res: Response) => {
    try {
      const auth = await verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Authentication required' });
      }

      const orders = readLocalOrders()
        .filter((o) => o.userId === auth.userId && o.status === 'completed')
        .sort((a, b) => String(b.purchasedAt || '').localeCompare(String(a.purchasedAt || '')))
        .map(sanitizeOrderForBuyer);

      return res.json({ success: true, purchases: orders });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load purchased products' });
    }
  });

  // ----------------------------------------------------
  // SINGLE DIGITAL PRODUCT DETAIL
  // ----------------------------------------------------
  app.get('/api/digital-products/:id', async (req: Request, res: Response) => {
    try {
      const productId = String(req.params.id || '').trim();
      const { items, rate } = await fetchActiveDigitalListings(deps);
      const found = items.find((p) => p.id === productId);

      if (!found) {
        return res.status(404).json({ success: false, error: 'Digital product not found' });
      }

      let purchasedOrder: ReturnType<typeof sanitizeOrderForBuyer> | null = null;
      try {
        const auth = await verifyServerUserToken(req);
        if (auth.ok && auth.userId) {
          const existing = readLocalOrders().find(
            (o) => o.userId === auth.userId && o.productId === productId && o.status === 'completed'
          );
          if (existing) {
            purchasedOrder = sanitizeOrderForBuyer(existing);
          }
        }
      } catch {}

      return res.json({
        success: true,
        product: sanitizePublicDigitalProduct(found),
        creditExchangeRate: rate,
        purchasedOrder,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load digital product' });
    }
  });

  // ----------------------------------------------------
  // PURCHASE VIA EXISTING REDEEM HUB CREDITS (profiles.credits)
  // ----------------------------------------------------
  app.post('/api/digital-products/checkout/redeem', async (req: Request, res: Response) => {
    try {
      const auth = await verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Please sign in to unlock this digital product.' });
      }

      const productId = String(req.body?.productId || '').trim();
      const idempotencyKey = String(req.body?.idempotencyKey || '').trim() || undefined;
      if (!productId) {
        return res.status(400).json({ success: false, error: 'Missing productId' });
      }

      const userId = auth.userId;
      const userEmail = auth.email;

      const outcome = await withMutex(`${userId}::${productId}`, async () => {
        const orders = readLocalOrders();

        // 1. Idempotency / duplicate-purchase check (never double charge)
        if (idempotencyKey) {
          const matchingKey = orders.find(
            (o) => o.userId === userId && o.idempotencyKey === idempotencyKey && o.status === 'completed'
          );
          if (matchingKey) {
            const safeOrder = sanitizeOrderForBuyer(matchingKey);
            return {
              status: 200,
              body: {
                success: true,
                alreadyOwned: true,
                order: safeOrder,
                accessUrl: safeOrder.accessUrl,
                message: 'Purchase already confirmed. Digital access link unlocked.',
              },
            };
          }
        }

        const existingOwned = orders.find(
          (o) => o.userId === userId && o.productId === productId && o.status === 'completed'
        );
        if (existingOwned) {
          const safeOrder = sanitizeOrderForBuyer(existingOwned);
          return {
            status: 200,
            body: {
              success: true,
              alreadyOwned: true,
              order: safeOrder,
              accessUrl: safeOrder.accessUrl,
              message: 'You already unlocked this digital product.',
            },
          };
        }

        // 2. Authoritative product check from business_listings + private metadata
        const listing = await fetchListingById(productId, deps, auth.token);
        const metaMap = readAllListingMeta();
        const meta = metaMap[productId];
        const safeAccessUrl = normalizeSafeHttpUrl(meta?.accessUrl);

        if (!listing || !listing.is_active || !meta?.isDigital || !safeAccessUrl) {
          return {
            status: 404,
            body: { success: false, error: 'This digital product is currently unavailable.' },
          };
        }

        const authoritativePrice = Math.max(0, Number(listing.price) || 0);
        const rate = await fetchCreditExchangeRate(deps);
        const creditCost = calculateRedeemCreditsCost(authoritativePrice, rate);

        const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
        const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || auth.token || supabaseKey;

        // 3. Read current Redeem Hub balance (profiles.credits)
        const profileResp = await doFetch(
          `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(userId)}&select=user_id,credits,email`,
          { headers: { apikey: supabaseKey, Authorization: `Bearer ${bearer}` } }
        );

        if (!profileResp.ok) {
          return { status: 500, body: { success: false, error: 'Could not verify your Redeem Hub credits.' } };
        }

        const profiles = await profileResp.json();
        const userProfile = Array.isArray(profiles) && profiles.length > 0 ? profiles[0] : null;
        if (!userProfile) {
          return { status: 404, body: { success: false, error: 'User profile not found.' } };
        }

        const currentCredits = Number(userProfile.credits) || 0;
        if (currentCredits < creditCost) {
          return {
            status: 400,
            body: {
              success: false,
              code: 'INSUFFICIENT_CREDITS',
              error: `Insufficient Redeem Hub credits. You have ${currentCredits.toLocaleString()} credits, but this item requires ${creditCost.toLocaleString()} credits.`,
              requiredCredits: creditCost,
              currentCredits,
              shortfall: Math.max(0, creditCost - currentCredits),
            },
          };
        }

        // 4. Conditional atomic credit deduction on profiles.credits
        let remainingCredits = currentCredits;
        if (creditCost > 0) {
          remainingCredits = currentCredits - creditCost;
          const patchResp = await doFetch(
            `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(userId)}&credits=eq.${encodeURIComponent(String(userProfile.credits))}`,
            {
              method: 'PATCH',
              headers: {
                apikey: supabaseKey,
                Authorization: `Bearer ${bearer}`,
                'Content-Type': 'application/json',
                Prefer: 'return=representation',
              },
              body: JSON.stringify({ credits: remainingCredits }),
            }
          );

          if (!patchResp.ok) {
            return { status: 500, body: { success: false, error: 'Failed to deduct Redeem Hub credits.' } };
          }

          const updatedRows = await patchResp.json().catch(() => []);
          if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
            return {
              status: 409,
              body: { success: false, error: 'Credit balance changed concurrently. Please try again.' },
            };
          }
        }

        // 5. Persist unlocked digital order record
        const nowIso = new Date().toISOString();
        const orderId = `ord_dgt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const orderRecord: DigitalOrderRecord = {
          orderId,
          productId,
          productTitle: String(listing.title || 'Digital Product'),
          coverImageUrl: listing.image_url || undefined,
          category: meta.category,
          amount: authoritativePrice,
          creditCost,
          paymentMethod: 'redeem_credits',
          paymentReference: `REDEEM-${orderId}`,
          idempotencyKey,
          userId,
          userEmail: userProfile.email || userEmail,
          purchasedAt: nowIso,
          completedAt: nowIso,
          digitalAccessUrl: safeAccessUrl,
          accessInstructions:
            meta.accessInstructions ||
            'Digital product unlocked via Redeem Hub. Click Open Resource Link anytime.',
          status: 'completed',
        };

        saveLocalOrder(orderRecord);
        const safeOrder = sanitizeOrderForBuyer(orderRecord);

        return {
          status: 200,
          body: {
            success: true,
            order: safeOrder,
            remainingCredits,
            creditCost,
            accessUrl: safeOrder.accessUrl,
            message: 'Digital product redeemed successfully! Access link unlocked.',
          },
        };
      });

      return res.status(outcome.status).json(outcome.body);
    } catch (err: any) {
      console.error('Error during Redeem Hub digital checkout:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Digital product redemption failed' });
    }
  });
}
