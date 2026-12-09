import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AdminDigitalProductRecord,
  DEFAULT_DIGITAL_PRODUCT_CATEGORIES,
  DEFAULT_NAIRA_PER_GGG,
  DIGITAL_PRODUCT_CATEGORIES_SETTINGS_KEY,
  DigitalListingMetaRecord,
  DigitalOrderRecord,
  DigitalProductRecord,
  calculateRedeemCreditsCost,
  normalizeSafeDigitalAccessTarget,
  normalizeSafeHttpUrl,
  normalizeSafeProductImageUrl,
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

const MAX_DIGITAL_FILE_BYTES = 25 * 1024 * 1024; // 25MB limit for admin uploaded digital goods

function getPrivateBaseDir(): string {
  return path.resolve(
    process.env.DIGITAL_PRODUCTS_DATA_DIR || path.resolve(process.cwd(), 'private_uploads')
  );
}

function getDigitalFilesDir(): string {
  return path.resolve(getPrivateBaseDir(), 'digital_files');
}

function getListingMetaStorePath(): string {
  return path.resolve(getPrivateBaseDir(), '.digital_listing_meta.json');
}

function getAdminProductsStorePath(): string {
  return path.resolve(getPrivateBaseDir(), '.digital_admin_products.json');
}

function getOrdersStorePath(): string {
  return path.resolve(getPrivateBaseDir(), '.digital_products_orders.json');
}

function ensurePrivateDir(): void {
  const dir = getPrivateBaseDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filesDir = getDigitalFilesDir();
  if (!fs.existsSync(filesDir)) {
    fs.mkdirSync(filesDir, { recursive: true });
  }
}

function resolveSafeDigitalFilePath(fileKey: string | null | undefined): string | null {
  if (!fileKey || typeof fileKey !== 'string') return null;
  const cleanName = path.basename(fileKey.trim()).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!cleanName || cleanName !== fileKey.trim()) return null;
  const baseDir = getDigitalFilesDir();
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function sanitizeDownloadFilename(rawName: string | null | undefined): string {
  const base = path
    .basename(String(rawName || 'ggd_digital_product'))
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .trim();
  return base || 'ggd_digital_product';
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

function readAdminProducts(): AdminDigitalProductRecord[] {
  const raw = readJsonSafe<AdminDigitalProductRecord[]>(getAdminProductsStorePath(), []);
  return Array.isArray(raw) ? raw : [];
}

function writeAdminProducts(products: AdminDigitalProductRecord[]): void {
  atomicWriteJson(getAdminProductsStorePath(), products);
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

function mapAdminRecordToDigitalProduct(
  adminProd: AdminDigitalProductRecord,
  rate: number
): DigitalProductRecord | null {
  if (!adminProd.isActive) return null;

  const deliveryTarget =
    adminProd.deliveryType === 'file'
      ? `/api/digital-products/download/${adminProd.id}`
      : normalizeSafeHttpUrl(adminProd.accessUrl);

  if (!deliveryTarget) return null;
  if (adminProd.deliveryType === 'file') {
    const filePath = resolveSafeDigitalFilePath(adminProd.fileKey);
    if (!filePath || !fs.existsSync(filePath)) return null;
  }

  const price = Math.max(0, Number(adminProd.price) || 0);
  return {
    id: adminProd.id,
    source: 'admin',
    business_profile_id: null,
    user_id: adminProd.createdBy || null,
    title: String(adminProd.title || 'Official Digital Product'),
    description: String(adminProd.description || ''),
    long_description: adminProd.long_description || undefined,
    category: adminProd.category || DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0],
    price,
    credit_cost: calculateRedeemCreditsCost(price, rate),
    image_url: adminProd.image_url || '',
    extra_images: [],
    digital_access_url: deliveryTarget,
    digital_file_name: adminProd.deliveryType === 'file' ? adminProd.fileName || null : null,
    digital_file_size: adminProd.deliveryType === 'file' ? adminProd.fileSize || null : null,
    access_instructions:
      adminProd.accessInstructions ||
      (adminProd.deliveryType === 'file'
        ? 'Unlocked via GGD Redeem Hub. Click below to download or open your official digital file anytime in My Purchases.'
        : 'Unlocked via GGD Redeem Hub. Open your digital product link directly below.'),
    is_active: true,
    is_digital: true,
    is_featured: Boolean(adminProd.isFeatured),
    status: 'published',
    seller_name: 'GGD Official Digital Store',
    seller_logo_url: null,
    seller_verified: true,
    created_at: adminProd.createdAt,
    updated_at: adminProd.updatedAt,
  };
}

async function fetchActiveDigitalListings(
  deps: DigitalProductsRouteDeps
): Promise<{ items: DigitalProductRecord[]; rate: number }> {
  const rate = await fetchCreditExchangeRate(deps);

  // 1. Collect active admin-published digital products
  const adminProducts = readAdminProducts();
  const adminItems: DigitalProductRecord[] = [];
  for (const ap of adminProducts) {
    const mapped = mapAdminRecordToDigitalProduct(ap, rate);
    if (mapped) adminItems.push(mapped);
  }

  // 2. Collect active verified-business digital listings
  const metaMap = readAllListingMeta();
  const digitalListingIds = Object.keys(metaMap).filter((id) => {
    const meta = metaMap[id];
    return Boolean(meta?.isDigital && normalizeSafeHttpUrl(meta.accessUrl));
  });

  const businessItems: DigitalProductRecord[] = [];
  if (digitalListingIds.length > 0) {
    const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
    const doFetch = deps.fetchImpl || fetch;
    if (supabaseUrl && supabaseKey) {
      try {
        const inExpr = digitalListingIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
        const listingsResp = await doFetch(
          `${supabaseUrl}/rest/v1/business_listings?id=in.(${encodeURIComponent(inExpr)})&is_active=eq.true&select=*&order=created_at.desc`,
          { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` } }
        );

        if (listingsResp.ok) {
          const listingRows: RawBusinessListingRow[] = (await listingsResp.json().catch(() => [])) || [];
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

          for (const row of listingRows) {
            const meta = metaMap[row.id];
            const safeUrl = normalizeSafeHttpUrl(meta?.accessUrl);
            if (!meta || !meta.isDigital || !safeUrl) continue;

            const biz = row.business_profile_id ? bizById.get(row.business_profile_id) : undefined;
            const price = Math.max(0, Number(row.price) || 0);
            businessItems.push({
              id: row.id,
              source: 'business_listing',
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
              digital_file_name: null,
              digital_file_size: null,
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
        }
      } catch (err) {
        console.warn('[DigitalProducts] Failed fetching business listings:', err);
      }
    }
  }

  return { items: [...adminItems, ...businessItems], rate };
}

export function registerDigitalProductsRoutes(
  app: Express,
  deps: DigitalProductsRouteDeps
): void {
  const { verifyServerUserToken, verifyServerAdminToken, getServerSupabaseConfig } = deps;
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
  // ADMIN DIGITAL PRODUCT FILE UPLOAD & CRUD (ADMIN ONLY)
  // ----------------------------------------------------
  app.post('/api/digital-products/admin/upload-file', async (req: Request, res: Response) => {
    try {
      const adminAuth = await verifyServerAdminToken(req);
      if (!adminAuth.isAdmin || !adminAuth.userId) {
        return res.status(adminAuth.status || 403).json({
          success: false,
          error: adminAuth.error || 'Admin access required to upload digital product files.',
        });
      }

      const rawName = String(req.body?.fileName || 'digital_product').trim();
      const rawData = String(req.body?.fileDataBase64 || '').trim();
      const requestedMime = String(req.body?.mimeType || '').trim();

      if (!rawData) {
        return res.status(400).json({ success: false, error: 'Missing file payload.' });
      }

      let base64Body = rawData;
      let detectedMime = requestedMime || 'application/octet-stream';
      if (rawData.startsWith('data:')) {
        const match = rawData.match(/^data:([^;]*);base64,(.+)$/);
        if (!match || match.length !== 3) {
          return res.status(400).json({ success: false, error: 'Invalid base64 file encoding.' });
        }
        detectedMime = match[1] || detectedMime;
        base64Body = match[2];
      }

      const buffer = Buffer.from(base64Body, 'base64');
      if (buffer.length === 0) {
        return res.status(400).json({ success: false, error: 'Uploaded file is empty.' });
      }
      if (buffer.length > MAX_DIGITAL_FILE_BYTES) {
        return res.status(413).json({ success: false, error: 'Digital product file exceeds 25MB limit.' });
      }

      const extMatch = path.extname(rawName).toLowerCase().replace(/[^a-z0-9.]/g, '');
      const allowedExts = ['.pdf', '.zip', '.txt', '.csv', '.json', '.docx', '.xlsx', '.pptx', '.png', '.jpg', '.jpeg', '.webp', '.mp3', '.mp4', '.epub'];
      const safeExt = allowedExts.includes(extMatch) ? extMatch : '.bin';
      const fileKey = `dfile_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${safeExt}`;
      const safeDest = resolveSafeDigitalFilePath(fileKey);

      if (!safeDest) {
        return res.status(400).json({ success: false, error: 'Invalid file destination.' });
      }

      ensurePrivateDir();
      fs.writeFileSync(safeDest, buffer);

      return res.json({
        success: true,
        fileKey,
        fileName: sanitizeDownloadFilename(rawName),
        fileMime: detectedMime,
        fileSize: buffer.length,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to upload digital product file',
      });
    }
  });

  app.get('/api/digital-products/admin', async (req: Request, res: Response) => {
    try {
      const adminAuth = await verifyServerAdminToken(req);
      if (!adminAuth.isAdmin || !adminAuth.userId) {
        return res.status(adminAuth.status || 403).json({
          success: false,
          error: adminAuth.error || 'Admin access required.',
        });
      }

      const [products, categories, rate] = await Promise.all([
        Promise.resolve(readAdminProducts()),
        fetchCategoriesFromSupabase(deps),
        fetchCreditExchangeRate(deps),
      ]);

      const sorted = [...products].sort((a, b) =>
        String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))
      );

      return res.json({
        success: true,
        products: sorted,
        categories,
        creditExchangeRate: rate,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to load admin digital products',
      });
    }
  });

  app.post('/api/digital-products/admin', async (req: Request, res: Response) => {
    try {
      const adminAuth = await verifyServerAdminToken(req);
      if (!adminAuth.isAdmin || !adminAuth.userId) {
        return res.status(adminAuth.status || 403).json({
          success: false,
          error: adminAuth.error || 'Admin access required.',
        });
      }

      const title = String(req.body?.title || '').trim();
      const description = String(req.body?.description || '').trim();
      const longDescription = String(req.body?.long_description || req.body?.longDescription || '').trim() || undefined;
      const category = String(req.body?.category || '').trim() || DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0];
      const price = Math.max(0, Number(req.body?.price) || 0);
      const imageUrl = normalizeSafeProductImageUrl(req.body?.image_url ?? req.body?.imageUrl);
      const deliveryType: 'link' | 'file' = req.body?.deliveryType === 'file' ? 'file' : 'link';
      const isActive = req.body?.isActive !== false;
      const isFeatured = Boolean(req.body?.isFeatured);
      const accessInstructions = String(req.body?.accessInstructions || '').trim() || undefined;

      if (!title) {
        return res.status(400).json({ success: false, error: 'Product title is required.' });
      }
      if (!description) {
        return res.status(400).json({ success: false, error: 'Product description is required.' });
      }

      const id = `dgt_admin_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      let accessUrl = '';
      let fileKey: string | null = null;
      let fileName: string | null = null;
      let fileMime: string | null = null;
      let fileSize: number | null = null;

      if (deliveryType === 'file') {
        const candidateKey = String(req.body?.fileKey || '').trim();
        const filePath = resolveSafeDigitalFilePath(candidateKey);
        if (!filePath || !fs.existsSync(filePath)) {
          return res.status(400).json({
            success: false,
            error: 'Please upload a valid digital product file before saving.',
          });
        }
        fileKey = path.basename(filePath);
        fileName = sanitizeDownloadFilename(req.body?.fileName || fileKey);
        fileMime = String(req.body?.fileMime || 'application/octet-stream').trim();
        fileSize = Number(req.body?.fileSize) || fs.statSync(filePath).size;
        accessUrl = `/api/digital-products/download/${id}`;
      } else {
        const safeUrl = normalizeSafeHttpUrl(req.body?.accessUrl);
        if (!safeUrl) {
          return res.status(400).json({
            success: false,
            error: 'Please provide a valid digital access URL starting with http:// or https://.',
          });
        }
        accessUrl = safeUrl;
      }

      const nowIso = new Date().toISOString();
      const record: AdminDigitalProductRecord = {
        id,
        title,
        description,
        long_description: longDescription,
        category,
        price,
        image_url: imageUrl,
        deliveryType,
        accessUrl,
        fileKey,
        fileName,
        fileMime,
        fileSize,
        accessInstructions,
        isActive,
        isFeatured,
        createdBy: adminAuth.userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const existing = readAdminProducts();
      existing.unshift(record);
      writeAdminProducts(existing);

      return res.status(201).json({ success: true, product: record });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to create admin digital product',
      });
    }
  });

  app.put('/api/digital-products/admin/:id', async (req: Request, res: Response) => {
    try {
      const adminAuth = await verifyServerAdminToken(req);
      if (!adminAuth.isAdmin || !adminAuth.userId) {
        return res.status(adminAuth.status || 403).json({
          success: false,
          error: adminAuth.error || 'Admin access required.',
        });
      }

      const id = String(req.params.id || '').trim();
      const products = readAdminProducts();
      const idx = products.findIndex((p) => p.id === id);
      if (idx < 0) {
        return res.status(404).json({ success: false, error: 'Admin digital product not found.' });
      }

      const prev = products[idx];
      const nextTitle = req.body?.title !== undefined ? String(req.body.title).trim() : prev.title;
      const nextDescription =
        req.body?.description !== undefined ? String(req.body.description).trim() : prev.description;
      if (!nextTitle || !nextDescription) {
        return res.status(400).json({ success: false, error: 'Title and description are required.' });
      }

      const nextDeliveryType: 'link' | 'file' =
        req.body?.deliveryType === 'file' || req.body?.deliveryType === 'link'
          ? req.body.deliveryType
          : prev.deliveryType;

      let nextAccessUrl = prev.accessUrl;
      let nextFileKey = prev.fileKey || null;
      let nextFileName = prev.fileName || null;
      let nextFileMime = prev.fileMime || null;
      let nextFileSize = prev.fileSize || null;

      if (nextDeliveryType === 'file') {
        const requestedKey = req.body?.fileKey ? String(req.body.fileKey).trim() : prev.fileKey;
        const resolved = resolveSafeDigitalFilePath(requestedKey);
        if (!resolved || !fs.existsSync(resolved)) {
          return res.status(400).json({
            success: false,
            error: 'Please upload a valid digital product file.',
          });
        }
        nextFileKey = path.basename(resolved);
        nextFileName = sanitizeDownloadFilename(req.body?.fileName || prev.fileName || nextFileKey);
        nextFileMime = String(req.body?.fileMime || prev.fileMime || 'application/octet-stream').trim();
        nextFileSize = Number(req.body?.fileSize || prev.fileSize) || fs.statSync(resolved).size;
        nextAccessUrl = `/api/digital-products/download/${prev.id}`;
      } else {
        const candidateUrl = req.body?.accessUrl !== undefined ? req.body.accessUrl : prev.accessUrl;
        const safeUrl = normalizeSafeHttpUrl(candidateUrl);
        if (!safeUrl) {
          return res.status(400).json({
            success: false,
            error: 'Please enter a valid access link starting with http:// or https://.',
          });
        }
        nextAccessUrl = safeUrl;
        nextFileKey = null;
        nextFileName = null;
        nextFileMime = null;
        nextFileSize = null;
      }

      const updated: AdminDigitalProductRecord = {
        ...prev,
        title: nextTitle,
        description: nextDescription,
        long_description:
          req.body?.long_description !== undefined
            ? String(req.body.long_description).trim() || undefined
            : req.body?.longDescription !== undefined
            ? String(req.body.longDescription).trim() || undefined
            : prev.long_description,
        category:
          req.body?.category !== undefined
            ? String(req.body.category).trim() || prev.category
            : prev.category,
        price: req.body?.price !== undefined ? Math.max(0, Number(req.body.price) || 0) : prev.price,
        image_url:
          req.body?.image_url !== undefined || req.body?.imageUrl !== undefined
            ? normalizeSafeProductImageUrl(req.body?.image_url ?? req.body?.imageUrl)
            : prev.image_url,
        deliveryType: nextDeliveryType,
        accessUrl: nextAccessUrl,
        fileKey: nextFileKey,
        fileName: nextFileName,
        fileMime: nextFileMime,
        fileSize: nextFileSize,
        accessInstructions:
          req.body?.accessInstructions !== undefined
            ? String(req.body.accessInstructions).trim() || undefined
            : prev.accessInstructions,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : prev.isActive,
        isFeatured: req.body?.isFeatured !== undefined ? Boolean(req.body.isFeatured) : prev.isFeatured,
        updatedAt: new Date().toISOString(),
      };

      products[idx] = updated;
      writeAdminProducts(products);

      return res.json({ success: true, product: updated });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to update admin digital product',
      });
    }
  });

  app.delete('/api/digital-products/admin/:id', async (req: Request, res: Response) => {
    try {
      const adminAuth = await verifyServerAdminToken(req);
      if (!adminAuth.isAdmin || !adminAuth.userId) {
        return res.status(adminAuth.status || 403).json({
          success: false,
          error: adminAuth.error || 'Admin access required.',
        });
      }

      const id = String(req.params.id || '').trim();
      const products = readAdminProducts();
      const target = products.find((p) => p.id === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Admin digital product not found.' });
      }

      const nextProducts = products.filter((p) => p.id !== id);
      writeAdminProducts(nextProducts);

      // Remove orphaned uploaded file only if no buyer has completed an order for this product
      if (target.fileKey) {
        const hasBuyerOrders = readLocalOrders().some(
          (o) => o.productId === id && o.status === 'completed'
        );
        if (!hasBuyerOrders) {
          const safeFile = resolveSafeDigitalFilePath(target.fileKey);
          if (safeFile && fs.existsSync(safeFile)) {
            try {
              fs.unlinkSync(safeFile);
            } catch {}
          }
        }
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to delete admin digital product',
      });
    }
  });

  // ----------------------------------------------------
  // PROTECTED DIGITAL FILE DOWNLOAD (Entitled Buyers & Admins Only)
  // ----------------------------------------------------
  app.get('/api/digital-products/download/:productId', async (req: Request, res: Response) => {
    try {
      const auth = await verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status || 401).json({
          success: false,
          error: auth.error || 'Please sign in to access this digital product file.',
        });
      }

      const productId = String(req.params.productId || '').trim();
      const hasOrder = readLocalOrders().some(
        (o) => o.userId === auth.userId && o.productId === productId && o.status === 'completed'
      );

      if (!auth.isAdmin && !hasOrder) {
        return res.status(403).json({
          success: false,
          error: 'You must unlock this digital product before downloading its file.',
        });
      }

      const adminProduct = readAdminProducts().find((p) => p.id === productId);
      if (!adminProduct || adminProduct.deliveryType !== 'file' || !adminProduct.fileKey) {
        return res.status(404).json({ success: false, error: 'Digital product file not found.' });
      }

      const filePath = resolveSafeDigitalFilePath(adminProduct.fileKey);
      if (!filePath || !fs.existsSync(filePath)) {
        return res.status(404).json({ success: false, error: 'Stored digital file is missing.' });
      }

      const downloadName = sanitizeDownloadFilename(adminProduct.fileName || adminProduct.title);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      if (adminProduct.fileMime && !adminProduct.fileMime.includes('html') && !adminProduct.fileMime.includes('svg')) {
        res.setHeader('Content-Type', adminProduct.fileMime);
      } else {
        res.setHeader('Content-Type', 'application/octet-stream');
      }

      return res.sendFile(filePath);
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to deliver digital product file',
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
  // CUSTOMER DIGITAL PRODUCTS CATALOG (Admin + Business Listings, NEVER leaks access URLs)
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
                message: 'Purchase already confirmed. Digital access unlocked.',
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

        // 2. Authoritative product check from either Admin Digital Products OR Business Listings
        const rate = await fetchCreditExchangeRate(deps);
        let resolvedTitle = 'Digital Product';
        let resolvedCoverImageUrl: string | undefined;
        let resolvedCategory: string = DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0];
        let resolvedPrice = 0;
        let resolvedAccessTarget: string | null = null;
        let resolvedInstructions: string | undefined;
        let resolvedSource: 'admin' | 'business_listing' = 'business_listing';
        let resolvedFileName: string | null = null;

        const adminProductRaw = readAdminProducts().find((p) => p.id === productId);
        const mappedAdminProduct = adminProductRaw
          ? mapAdminRecordToDigitalProduct(adminProductRaw, rate)
          : null;

        if (mappedAdminProduct && adminProductRaw) {
          resolvedSource = 'admin';
          resolvedTitle = mappedAdminProduct.title;
          resolvedCoverImageUrl = mappedAdminProduct.image_url || undefined;
          resolvedCategory = mappedAdminProduct.category;
          resolvedPrice = mappedAdminProduct.price;
          resolvedAccessTarget = normalizeSafeDigitalAccessTarget(mappedAdminProduct.digital_access_url);
          resolvedInstructions = mappedAdminProduct.access_instructions;
          resolvedFileName = adminProductRaw.deliveryType === 'file' ? adminProductRaw.fileName || null : null;
        } else {
          const listing = await fetchListingById(productId, deps, auth.token);
          const metaMap = readAllListingMeta();
          const meta = metaMap[productId];
          const safeUrl = normalizeSafeHttpUrl(meta?.accessUrl);

          if (!listing || !listing.is_active || !meta?.isDigital || !safeUrl) {
            return {
              status: 404,
              body: { success: false, error: 'This digital product is currently unavailable.' },
            };
          }

          resolvedSource = 'business_listing';
          resolvedTitle = String(listing.title || 'Digital Product');
          resolvedCoverImageUrl = listing.image_url || undefined;
          resolvedCategory = meta.category;
          resolvedPrice = Math.max(0, Number(listing.price) || 0);
          resolvedAccessTarget = safeUrl;
          resolvedInstructions = meta.accessInstructions;
        }

        if (!resolvedAccessTarget) {
          return {
            status: 404,
            body: { success: false, error: 'This digital product is currently unavailable.' },
          };
        }

        const creditCost = calculateRedeemCreditsCost(resolvedPrice, rate);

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

        // 5. Persist unlocked digital order record keyed to buyer's account
        const nowIso = new Date().toISOString();
        const orderId = `ord_dgt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const orderRecord: DigitalOrderRecord = {
          orderId,
          productId,
          productSource: resolvedSource,
          productTitle: resolvedTitle,
          coverImageUrl: resolvedCoverImageUrl,
          category: resolvedCategory,
          amount: resolvedPrice,
          creditCost,
          paymentMethod: 'redeem_credits',
          paymentReference: `REDEEM-${orderId}`,
          idempotencyKey,
          userId,
          userEmail: userProfile.email || userEmail,
          purchasedAt: nowIso,
          completedAt: nowIso,
          digitalAccessUrl: resolvedAccessTarget,
          fileName: resolvedFileName,
          accessInstructions:
            resolvedInstructions ||
            'Digital product unlocked via Redeem Hub. Access your unlocked link or file anytime from My Purchases.',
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
            message: 'Digital product redeemed successfully! Saved to My Purchases.',
          },
        };
      });

      return res.status(outcome.status).json(outcome.body);
    } catch (err: any) {
      console.error('Error during Redeem Hub digital checkout:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Digital product redemption failed' });
    }
  });

  // ----------------------------------------------------
  // SINGLE DIGITAL PRODUCT DETAIL (MUST stay after static sub-routes)
  // ----------------------------------------------------
  app.get('/api/digital-products/:id', async (req: Request, res: Response) => {
    try {
      const productId = String(req.params.id || '').trim();
      const { items, rate } = await fetchActiveDigitalListings(deps);
      const found = items.find((p) => p.id === productId);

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

      if (!found) {
        return res.status(404).json({ success: false, error: 'Digital product not found' });
      }

      return res.json({
        success: true,
        product: {
          ...sanitizePublicDigitalProduct(found),
          is_purchased: Boolean(purchasedOrder),
        },
        creditExchangeRate: rate,
        purchasedOrder,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load digital product' });
    }
  });
}
