import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DigitalOrderRecord,
  DigitalProductFileRevision,
  DigitalProductRecord,
  DigitalProductStatus,
  calculateDigitalSalesSummary,
  extractGoogleDriveFileId,
  normalizeProductStatus,
  normalizeStorageType,
  resolveEntitledFileForOrder,
  sanitizeOrderForBuyer,
  sanitizePdfFilename,
  sanitizePublicDigitalProduct,
} from '../lib/digitalProducts';
import { buildPlaybookPdfBytes } from '../lib/pdfGenerator';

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
  getPaystackSecretKey: () => Promise<string | null>;
  processedPaystackRefs: Set<string>;
}

function getPrivateBaseDir(): string {
  return path.resolve(
    process.env.DIGITAL_PRODUCTS_DATA_DIR || path.resolve(process.cwd(), 'private_uploads')
  );
}
function getPrivatePdfDir(): string {
  return path.resolve(getPrivateBaseDir(), 'digital-products');
}
function getProductsStorePath(): string {
  return path.resolve(getPrivateBaseDir(), '.digital_products_catalog.json');
}
function getOrdersStorePath(): string {
  return path.resolve(getPrivateBaseDir(), '.digital_products_orders.json');
}

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');
function getSigningSecret(): string {
  return process.env.DIGITAL_PRODUCTS_SIGNING_SECRET || process.env.SUPABASE_JWT_SECRET || EPHEMERAL_SIGNING_SECRET;
}

function ensurePrivateDirs(): void {
  for (const dir of [getPrivateBaseDir(), getPrivatePdfDir()]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function atomicWriteJson(filePath: string, payload: unknown): void {
  ensurePrivateDirs();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  ensurePrivateDirs();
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

function resolvePrivatePdfPath(fileRef: string): string | null {
  const cleanName = fileRef.replace(/^private:\/\//, '').trim();
  if (!cleanName || cleanName.includes('..') || cleanName.includes('/') || cleanName.includes('\\')) {
    return null;
  }
  const pdfDir = getPrivatePdfDir();
  const resolved = path.resolve(pdfDir, cleanName);
  if (!resolved.startsWith(pdfDir + path.sep)) {
    return null;
  }
  return resolved;
}

function signAccessToken(orderId: string, userId: string, ttlSeconds = 3600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ o: orderId, u: userId, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAccessToken(token: string): { orderId: string; userId: string } | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.o || !decoded?.u || typeof decoded?.exp !== 'number') return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return { orderId: String(decoded.o), userId: String(decoded.u) };
  } catch {
    return null;
  }
}

function buildOrderWithSignedLinks(order: DigitalOrderRecord): DigitalOrderRecord {
  const sanitized = sanitizeOrderForBuyer(order);
  if (sanitized.status !== 'completed') {
    return sanitized;
  }
  const token = signAccessToken(sanitized.orderId, sanitized.userId);
  const encodedOrderId = encodeURIComponent(sanitized.orderId);
  const encodedToken = encodeURIComponent(token);
  return {
    ...sanitized,
    accessUrl: `/api/digital-products/files/${encodedOrderId}/access?token=${encodedToken}`,
    downloadUrl: `/api/digital-products/files/${encodedOrderId}/access?token=${encodedToken}&download=1`,
  };
}

// Concurrency lock per composite key (prevents double-spend / duplicate checkout races)
const mutexChains = new Map<string, Promise<unknown>>();
async function withMutex<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = mutexChains.get(key) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  const nextChain = previous.then(() => gate);
  mutexChains.set(key, nextChain);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (mutexChains.get(key) === nextChain) {
      mutexChains.delete(key);
    }
  }
}

function ensureSeedStarterPdf(product: {
  id: string;
  title: string;
  category: string;
  description: string;
  long_description?: string;
  whats_included?: string[];
  access_instructions?: string;
}): { fileRef: string; fileName: string; fileSizeBytes: number } {
  ensurePrivateDirs();
  const safeSlug = sanitizePdfFilename(product.id);
  const fileName = `${safeSlug}.pdf`;
  const targetPath = path.resolve(getPrivatePdfDir(), fileName);

  if (!fs.existsSync(targetPath)) {
    const content = [
      `# ${product.title}`,
      '',
      product.description,
      '',
      '## Executive Overview',
      product.long_description || product.description,
      '',
      '## Key Deliverables & What Is Included',
      ...(product.whats_included || []).map((item, idx) => `${idx + 1}. ${item}`),
      '',
      '## Implementation Playbook',
      '1. Review each blueprint step carefully and tailor it to your business niche.',
      '2. Set clear measurable targets for impressions, WhatsApp inquiries, and conversions.',
      '3. Deploy your creatives on GGD Ad Network campaigns and track performance weekly.',
      '',
      '## Access Notes',
      product.access_instructions || 'Licensed for individual buyer use via GGD Digital Products Store.',
    ].join('\n');

    const pdfBytes = buildPlaybookPdfBytes({
      title: product.title,
      authorName: 'Goodgift Digital (GGD Official)',
      category: product.category,
      description: product.description,
      content,
    });
    fs.writeFileSync(targetPath, pdfBytes);
  }

  const stat = fs.statSync(targetPath);
  return {
    fileRef: `private://${fileName}`,
    fileName: `${sanitizePdfFilename(product.title)}.pdf`,
    fileSizeBytes: stat.size,
  };
}

function buildDefaultProducts(): DigitalProductRecord[] {
  const now = new Date().toISOString();
  const seeds = [
    {
      id: 'dp_whatsapp_closing_masterclass',
      title: 'WhatsApp Viral Closing & Broadcast Sales Masterclass',
      description: 'Comprehensive playbook, swipe files, and direct closing scripts to turn WhatsApp status viewers into paying customers.',
      long_description: 'Includes 12 actionable modules, 45 high-converting copy templates, automated follow-up sequences, and objection-handling scripts specifically crafted for the Nigerian market.',
      whats_included: [
        '45 WhatsApp broadcast & status closing scripts',
        'Objection handling handbook for Nigerian buyers',
        '7-day conversion follow-up cadence',
        'Print-ready PDF playbook (lifetime updates)',
      ],
      category: 'WhatsApp Growth',
      tags: ['whatsapp', 'closing', 'sales', 'playbook'],
      price: 7500,
      image_url: 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=1200&q=80',
      access_instructions: 'Open or download your licensed PDF playbook directly from your GGD Purchased Products library.',
      payment_methods: 'both' as const,
      is_featured: true,
      sort_order: 1,
    },
    {
      id: 'dp_500_ad_copy_vault',
      title: '500+ High-Converting Nigerian Ad Copy & Script Blueprints',
      description: 'Ready-to-use advert copy, headline hooks, and video sales scripts tested across Facebook, Instagram, and TikTok ads.',
      long_description: 'Categorized by industry: E-Commerce, Real Estate, Fashion, Digital Products, Health & Beauty, and Professional Services. Fill-in-the-blank templates engineered for higher conversions.',
      whats_included: [
        '500+ tested headline hooks & CTA frameworks',
        'Industry-specific Nigerian sales templates',
        'Video reel & banner copy swipe vault',
      ],
      category: 'Ad Copy & Scripts',
      tags: ['ad copy', 'scripts', 'templates', 'roas'],
      price: 5000,
      image_url: 'https://images.unsplash.com/photo-1542744094-24638eff58bb?auto=format&fit=crop&w=1200&q=80',
      access_instructions: 'Download your complete PDF copywriting vault directly to your phone or computer.',
      payment_methods: 'both' as const,
      is_featured: true,
      sort_order: 2,
    },
    {
      id: 'dp_ecommerce_starter_system',
      title: 'Ultimate 7-Figure E-Commerce & Dropshipping Starter Kit',
      description: 'Complete supplier directory playbook, importation guides, pricing calculators, and conversion storefront frameworks.',
      long_description: 'Direct operational strategies for verified local and international sourcing channels, delivery logistics workflows, and pay-on-delivery risk management.',
      whats_included: [
        'Sourcing & supplier verification checklist',
        'Unit economics & profit margin worksheet',
        'Delivery logistics & COD risk mitigation guide',
      ],
      category: 'E-Commerce & Sourcing',
      tags: ['ecommerce', 'sourcing', 'logistics', 'dropshipping'],
      price: 12000,
      image_url: 'https://images.unsplash.com/photo-1472851294608-062f824d29cc?auto=format&fit=crop&w=1200&q=80',
      access_instructions: 'Instant PDF playbook unlock via Naira Wallet checkout.',
      payment_methods: 'wallet_only' as const,
      is_featured: false,
      sort_order: 3,
    },
    {
      id: 'dp_vixora_ai_prompts_suite',
      title: 'Vixora Autonomous Video Ads & Prompt Engineering Suite',
      description: 'Over 300 viral AI video prompts, audio jingle cues, and visual storyboarding playbooks for business growth.',
      long_description: 'Step-by-step manual on scaling short-form ad creatives for TikTok, YouTube Shorts, WhatsApp Status, and Instagram Reels.',
      whats_included: [
        '300+ structured commercial prompt formulas',
        'Short-form storyboard & hook pacing blueprint',
        'Commercial brand jingle cue templates',
      ],
      category: 'AI & Automation',
      tags: ['ai', 'prompts', 'video ads', 'vixora'],
      price: 10000,
      image_url: 'https://images.unsplash.com/photo-1535378917042-10a22c95931a?auto=format&fit=crop&w=1200&q=80',
      access_instructions: 'Your PDF prompt playbook is unlocked immediately after verification.',
      payment_methods: 'paystack_only' as const,
      is_featured: false,
      sort_order: 4,
    },
  ];

  return seeds.map((s) => {
    const fileInfo = ensureSeedStarterPdf(s);
    return {
      ...s,
      storage_type: 'uploaded_pdf',
      digital_access_url: fileInfo.fileRef,
      file_name: fileInfo.fileName,
      file_size_bytes: fileInfo.fileSizeBytes,
      file_version: 1,
      file_history: [
        {
          version: 1,
          storage_type: 'uploaded_pdf',
          file_ref: fileInfo.fileRef,
          file_name: fileInfo.fileName,
          file_size_bytes: fileInfo.fileSizeBytes,
          updated_at: now,
        },
      ],
      status: 'published',
      is_active: true,
      is_digital: true,
      created_at: now,
      updated_at: now,
    };
  });
}

let catalogMemoryCache: DigitalProductRecord[] | null = null;
let ordersMemoryCache: Record<string, DigitalOrderRecord> | null = null;

export function resetDigitalProductsCacheForTests(): void {
  catalogMemoryCache = null;
  ordersMemoryCache = null;
}

function normalizeLoadedProduct(raw: any): DigitalProductRecord {
  const status = normalizeProductStatus(raw.status, raw.is_active);
  const storageType = normalizeStorageType(raw.storage_type, raw.digital_access_url || raw.file_ref);
  const fileRef = String(raw.digital_access_url || raw.file_ref || '').trim();
  const price = Number(raw.price_naira ?? raw.price ?? 0) || 0;
  return {
    id: String(raw.id),
    title: String(raw.title || '').trim(),
    description: String(raw.short_description ?? raw.description ?? '').trim(),
    long_description: String(raw.long_description ?? raw.description ?? '').trim(),
    whats_included: Array.isArray(raw.whats_included) ? raw.whats_included.map(String).filter(Boolean) : [],
    category: String(raw.category || 'Business Playbooks'),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String).filter(Boolean) : [],
    price,
    image_url: String(raw.cover_image_url ?? raw.image_url ?? '').trim(),
    storage_type: storageType,
    digital_access_url: fileRef,
    file_name: String(raw.file_name || ''),
    file_size_bytes: Number(raw.file_size_bytes) || 0,
    file_version: Number(raw.file_version) || 1,
    file_history: Array.isArray(raw.file_history) ? raw.file_history : [],
    access_instructions: String(raw.access_instructions || ''),
    payment_methods:
      raw.payment_methods === 'wallet_only' || raw.payment_methods === 'paystack_only'
        ? raw.payment_methods
        : 'both',
    status,
    is_active: status === 'published',
    is_featured: Boolean(raw.is_featured),
    is_digital: true,
    sort_order: Number(raw.sort_order) || 0,
    created_by: raw.created_by ? String(raw.created_by) : undefined,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
  };
}

async function getAuthoritativeProducts(deps: DigitalProductsRouteDeps): Promise<DigitalProductRecord[]> {
  if (catalogMemoryCache && catalogMemoryCache.length > 0) {
    return catalogMemoryCache;
  }

  // 1. Check local authoritative catalog file first
  const localCatalog = readJsonSafe<any[]>(getProductsStorePath(), []);
  if (Array.isArray(localCatalog) && localCatalog.length > 0) {
    catalogMemoryCache = localCatalog.map(normalizeLoadedProduct);
    return catalogMemoryCache;
  }

  // 2. Try normalized Supabase table (using service_role if configured)
  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    try {
      const resp = await fetch(`${supabaseUrl}/rest/v1/digital_products?select=*&order=sort_order.asc,created_at.desc`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${serviceKey}` },
      });
      if (resp.ok) {
        const rows = await resp.json();
        if (Array.isArray(rows) && rows.length > 0) {
          catalogMemoryCache = rows.map(normalizeLoadedProduct);
          atomicWriteJson(getProductsStorePath(), catalogMemoryCache);
          return catalogMemoryCache;
        }
      }
    } catch {}
  }

  // 3. Legacy migration check from app_settings(admin_digital_products)
  try {
    const resp = await fetch(`${supabaseUrl}/rest/v1/app_settings?key=eq.admin_digital_products&select=value`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${serviceKey || supabaseKey}` },
    });
    if (resp.ok) {
      const data = await resp.json();
      const rawVal = data?.[0]?.value;
      if (rawVal) {
        const parsed = JSON.parse(rawVal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          catalogMemoryCache = parsed.map(normalizeLoadedProduct);
          atomicWriteJson(getProductsStorePath(), catalogMemoryCache);
          return catalogMemoryCache;
        }
      }
    }
  } catch {}

  // 4. Seed default digital products with genuine downloadable PDFs
  const defaults = buildDefaultProducts();
  catalogMemoryCache = defaults;
  atomicWriteJson(getProductsStorePath(), defaults);
  return catalogMemoryCache;
}

async function saveAuthoritativeProducts(
  products: DigitalProductRecord[],
  deps: DigitalProductsRouteDeps,
  adminBearerToken?: string
): Promise<void> {
  catalogMemoryCache = products;
  atomicWriteJson(getProductsStorePath(), products);

  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || adminBearerToken;

  if (bearer) {
    try {
      const rows = products.map((p) => ({
        id: p.id,
        title: p.title,
        short_description: p.description || '',
        long_description: p.long_description || '',
        whats_included: p.whats_included || [],
        category: p.category || 'Business Playbooks',
        tags: p.tags || [],
        price_naira: Number(p.price) || 0,
        cover_image_url: p.image_url || '',
        storage_type: p.storage_type || 'uploaded_pdf',
        file_ref: p.digital_access_url || '',
        file_name: p.file_name || '',
        file_size_bytes: Number(p.file_size_bytes) || 0,
        file_version: Number(p.file_version) || 1,
        file_history: p.file_history || [],
        access_instructions: p.access_instructions || '',
        payment_methods: p.payment_methods || 'both',
        status: p.status,
        is_featured: Boolean(p.is_featured),
        sort_order: Number(p.sort_order) || 0,
        created_by: p.created_by || null,
        created_at: p.created_at || new Date().toISOString(),
        updated_at: p.updated_at || new Date().toISOString(),
      }));

      await fetch(`${supabaseUrl}/rest/v1/digital_products`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify(rows),
      });
    } catch {
      // Non-blocking if remote migration hasn't been pushed yet
    }
  }
}

function getLocalOrdersMap(): Record<string, DigitalOrderRecord> {
  if (!ordersMemoryCache) {
    ordersMemoryCache = readJsonSafe<Record<string, DigitalOrderRecord>>(getOrdersStorePath(), {});
  }
  return ordersMemoryCache;
}

function saveLocalOrder(order: DigitalOrderRecord): void {
  const map = getLocalOrdersMap();
  map[order.orderId] = order;
  atomicWriteJson(getOrdersStorePath(), map);
}

async function syncOrderToSupabase(
  order: DigitalOrderRecord,
  deps: DigitalProductsRouteDeps
): Promise<void> {
  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return;

  try {
    await fetch(`${supabaseUrl}/rest/v1/digital_product_orders`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        order_ref: order.orderId,
        idempotency_key: order.idempotencyKey || null,
        product_id: order.productId,
        user_id: order.userId,
        user_email: order.userEmail || '',
        product_title: order.productTitle,
        cover_image_url: order.coverImageUrl || '',
        amount_naira: order.amount,
        payment_method: order.paymentMethod,
        payment_reference: order.paymentReference || order.paystackReference || order.orderId,
        status: order.status,
        entitled_file_version: order.entitledFileVersion || 1,
        entitled_storage_type: order.entitledStorageType || 'uploaded_pdf',
        entitled_file_ref: order.entitledFileRef || '',
        entitled_file_name: order.entitledFileName || '',
        access_instructions: order.accessInstructions || '',
        created_at: order.purchasedAt,
        completed_at: order.completedAt || order.purchasedAt,
      }),
    });
  } catch {
    // Non-blocking mirror
  }
}

async function listAllOrders(
  deps: DigitalProductsRouteDeps,
  options?: { userId?: string; userToken?: string }
): Promise<DigitalOrderRecord[]> {
  const map = { ...getLocalOrdersMap() };
  const { url: supabaseUrl, key: supabaseKey } = deps.getServerSupabaseConfig();
  const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || options?.userToken;

  if (bearer) {
    try {
      const filter = options?.userId ? `user_id=eq.${encodeURIComponent(options.userId)}&` : '';
      const resp = await fetch(`${supabaseUrl}/rest/v1/digital_product_orders?${filter}select=*&order=created_at.desc`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${bearer}` },
      });
      if (resp.ok) {
        const rows = await resp.json();
        if (Array.isArray(rows)) {
          for (const r of rows) {
            const key = String(r.order_ref || r.id);
            if (!map[key]) {
              map[key] = {
                orderId: String(r.order_ref || r.id),
                id: String(r.id),
                productId: String(r.product_id),
                productTitle: String(r.product_title),
                coverImageUrl: String(r.cover_image_url || ''),
                amount: Number(r.amount_naira) || 0,
                paymentMethod: r.payment_method === 'paystack' ? 'paystack' : 'wallet',
                paymentReference: r.payment_reference || undefined,
                paystackReference: r.payment_method === 'paystack' ? r.payment_reference : undefined,
                idempotencyKey: r.idempotency_key || undefined,
                userId: String(r.user_id),
                userEmail: String(r.user_email || ''),
                purchasedAt: r.created_at,
                completedAt: r.completed_at || undefined,
                entitledFileVersion: Number(r.entitled_file_version) || 1,
                entitledStorageType: normalizeStorageType(r.entitled_storage_type, r.entitled_file_ref),
                entitledFileRef: r.entitled_file_ref || '',
                entitledFileName: r.entitled_file_name || '',
                accessInstructions: r.access_instructions || '',
                status: r.status || 'completed',
              };
            }
          }
        }
      }
    } catch {}
  }

  return Object.values(map)
    .filter((o) => (!options?.userId ? true : o.userId === options.userId))
    .sort((a, b) => String(b.purchasedAt || '').localeCompare(String(a.purchasedAt || '')));
}

async function getGoogleDriveBearerToken(): Promise<string | null> {
  if (process.env.GOOGLE_DRIVE_ACCESS_TOKEN) {
    return process.env.GOOGLE_DRIVE_ACCESS_TOKEN.trim();
  }
  const saRaw = process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON;
  if (!saRaw) return null;

  try {
    const sa = JSON.parse(saRaw);
    if (!sa?.client_email || !sa?.private_key) return null;

    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claim = Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/drive.readonly',
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now,
      })
    ).toString('base64url');

    const sign = crypto.createSign('RSA-SHA256');
    sign.update(`${header}.${claim}`);
    sign.end();
    const signature = sign.sign(sa.private_key, 'base64url');
    const assertion = `${header}.${claim}.${signature}`;

    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    if (!tokenResp.ok) return null;
    const tokenJson = await tokenResp.json();
    return tokenJson?.access_token || null;
  } catch {
    return null;
  }
}

export function registerDigitalProductsRoutes(
  app: Express,
  deps: DigitalProductsRouteDeps
): void {
  const {
    verifyServerUserToken,
    verifyServerAdminToken,
    getServerSupabaseConfig,
    getPaystackSecretKey,
    processedPaystackRefs,
  } = deps;

  // ----------------------------------------------------
  // PUBLIC / CUSTOMER CATALOG (NEVER leaks file_ref / Drive URLs)
  // ----------------------------------------------------
  app.get('/api/digital-products', async (req: Request, res: Response) => {
    try {
      const products = await getAuthoritativeProducts(deps);
      const wantAll = req.query.all === 'true';

      let authUserId: string | undefined;
      let isAdmin = false;
      if (req.headers.authorization) {
        const auth = await verifyServerUserToken(req);
        if (auth.ok && auth.userId) {
          authUserId = auth.userId;
          isAdmin = Boolean(auth.isAdmin);
        }
      }

      if (wantAll) {
        if (!isAdmin) {
          return res.status(403).json({ success: false, error: 'Forbidden: Admin privileges required.' });
        }
        return res.json({ success: true, products });
      }

      const published = products.filter((p) => normalizeProductStatus(p.status, p.is_active) === 'published');

      // Attach ownership badges if user is signed in
      const ownedByProduct = new Map<string, string>();
      if (authUserId) {
        const userOrders = await listAllOrders(deps, { userId: authUserId });
        for (const o of userOrders) {
          if (o.status === 'completed' && !ownedByProduct.has(o.productId)) {
            ownedByProduct.set(o.productId, o.orderId);
          }
        }
      }

      const sanitized = published.map((p) =>
        sanitizePublicDigitalProduct(p, {
          isPurchased: ownedByProduct.has(p.id),
          purchasedOrderId: ownedByProduct.get(p.id),
        })
      );

      return res.json({ success: true, products: sanitized });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load digital products' });
    }
  });

  // ----------------------------------------------------
  // CUSTOMER PURCHASED LIBRARY (MUST be registered before /:id route!)
  // ----------------------------------------------------
  app.get('/api/digital-products/my-purchases', async (req: Request, res: Response) => {
    try {
      const auth = await verifyServerUserToken(req);
      if (!auth.ok || !auth.userId) {
        return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Unauthorized' });
      }

      const requestedId = String(req.query.userId || auth.userId).trim();
      if (requestedId !== auth.userId && !auth.isAdmin) {
        return res.status(403).json({ success: false, error: 'Forbidden: Cannot view another user purchases.' });
      }

      const orders = await listAllOrders(deps, { userId: requestedId, userToken: auth.token });
      const completedOnly = orders.filter((o) => o.status === 'completed');
      const products = await getAuthoritativeProducts(deps);
      const prodMap = new Map(products.map((p) => [p.id, p]));

      const enriched = completedOnly.map((o) => {
        const p = prodMap.get(o.productId);
        return buildOrderWithSignedLinks({
          ...o,
          coverImageUrl: o.coverImageUrl || p?.image_url || '',
        });
      });

      return res.json({ success: true, purchases: enriched });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load purchases' });
    }
  });

  // ----------------------------------------------------
  // ADMIN CATALOG + SALES & ORDERS OVERVIEW
  // ----------------------------------------------------
  app.get('/api/admin/digital-products', async (req: Request, res: Response) => {
    try {
      const authCheck = await verifyServerAdminToken(req);
      if (!authCheck.isAdmin) {
        return res.status(authCheck.status || 403).json({ success: false, error: authCheck.error || 'Admin access required.' });
      }

      const products = await getAuthoritativeProducts(deps);
      const orders = await listAllOrders(deps, { userToken: authCheck.token });
      const salesSummary = calculateDigitalSalesSummary(products, orders);

      return res.json({
        success: true,
        products: products.map((p) => ({
          ...p,
          has_file: Boolean(p.digital_access_url && p.digital_access_url.trim()),
        })),
        salesSummary,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load admin catalog' });
    }
  });

  app.get('/api/admin/digital-products/sales', async (req: Request, res: Response) => {
    try {
      const authCheck = await verifyServerAdminToken(req);
      if (!authCheck.isAdmin) {
        return res.status(authCheck.status || 403).json({ success: false, error: authCheck.error || 'Admin access required.' });
      }

      const products = await getAuthoritativeProducts(deps);
      const allOrders = await listAllOrders(deps, { userToken: authCheck.token });
      const statusFilter = String(req.query.status || 'all').toLowerCase();
      const productFilter = String(req.query.productId || 'all');

      const filteredOrders = allOrders
        .filter((o) => (statusFilter === 'all' ? true : o.status === statusFilter))
        .filter((o) => (productFilter === 'all' ? true : o.productId === productFilter))
        .map(sanitizeOrderForBuyer);

      const summary = calculateDigitalSalesSummary(products, allOrders);
      return res.json({
        success: true,
        summary,
        orders: filteredOrders,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load sales report' });
    }
  });

  // ----------------------------------------------------
  // ADMIN PRIVATE PDF UPLOAD (never stored in /uploads static public directory)
  // ----------------------------------------------------
  app.post('/api/admin/digital-products/upload-pdf', async (req: Request, res: Response) => {
    try {
      const authCheck = await verifyServerAdminToken(req);
      if (!authCheck.isAdmin) {
        return res.status(authCheck.status || 403).json({ success: false, error: authCheck.error || 'Admin access required.' });
      }

      const { fileName, pdfBase64 } = req.body || {};
      if (!pdfBase64 || typeof pdfBase64 !== 'string') {
        return res.status(400).json({ success: false, error: 'Missing PDF file payload.' });
      }

      const base64Clean = pdfBase64.includes('base64,') ? pdfBase64.split('base64,')[1] : pdfBase64;
      const buffer = Buffer.from(base64Clean.trim(), 'base64');

      if (!buffer || buffer.length < 16) {
        return res.status(400).json({ success: false, error: 'Uploaded PDF file is empty or invalid.' });
      }
      if (buffer.length > 35 * 1024 * 1024) {
        return res.status(413).json({ success: false, error: 'PDF exceeds the 35MB maximum file limit.' });
      }

      // Verify %PDF- magic bytes
      const header = buffer.subarray(0, 5).toString('ascii');
      if (header !== '%PDF-') {
        return res.status(400).json({ success: false, error: 'Invalid file format: Only valid PDF documents are accepted.' });
      }

      ensurePrivateDirs();
      const baseName = sanitizePdfFilename(fileName || 'ggd-playbook');
      const storedFilename = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}_${baseName}.pdf`;
      const pdfDir = getPrivatePdfDir();
      const targetPath = path.resolve(pdfDir, storedFilename);
      if (!targetPath.startsWith(pdfDir + path.sep)) {
        return res.status(400).json({ success: false, error: 'Invalid file path.' });
      }

      fs.writeFileSync(targetPath, buffer);

      // Best-effort mirror to private Supabase Storage bucket if service key available
      const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
      const storageBearer = process.env.SUPABASE_SERVICE_ROLE_KEY || authCheck.token;
      if (storageBearer) {
        try {
          await fetch(`${supabaseUrl}/storage/v1/object/digital-products-files/${encodeURIComponent(storedFilename)}`, {
            method: 'POST',
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${storageBearer}`,
              'Content-Type': 'application/pdf',
              'x-upsert': 'true',
            },
            body: buffer,
          });
        } catch {}
      }

      return res.json({
        success: true,
        storage_type: 'uploaded_pdf',
        file_ref: `private://${storedFilename}`,
        file_name: `${baseName}.pdf`,
        file_size_bytes: buffer.length,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'PDF upload failed' });
    }
  });

  // ----------------------------------------------------
  // PUBLIC SINGLE PRODUCT DETAILS (strictly sanitized)
  // ----------------------------------------------------
  app.get('/api/digital-products/:id', async (req: Request, res: Response) => {
    try {
      const products = await getAuthoritativeProducts(deps);
      const found = products.find((p) => p.id === req.params.id);

      let authUserId: string | undefined;
      let isAdmin = false;
      if (req.headers.authorization) {
        const auth = await verifyServerUserToken(req);
        if (auth.ok && auth.userId) {
          authUserId = auth.userId;
          isAdmin = Boolean(auth.isAdmin);
        }
      }

      if (!found) {
        return res.status(404).json({ success: false, error: 'Digital product not found' });
      }

      const status = normalizeProductStatus(found.status, found.is_active);
      if (status !== 'published' && !isAdmin) {
        return res.status(404).json({ success: false, error: 'Digital product is not published' });
      }

      let purchasedOrder: DigitalOrderRecord | null = null;
      if (authUserId) {
        const userOrders = await listAllOrders(deps, { userId: authUserId });
        purchasedOrder =
          userOrders.find((o) => o.productId === found.id && o.status === 'completed') || null;
      }

      return res.json({
        success: true,
        product: sanitizePublicDigitalProduct(found, {
          isPurchased: Boolean(purchasedOrder),
          purchasedOrderId: purchasedOrder?.orderId,
        }),
        purchasedOrder: purchasedOrder ? buildOrderWithSignedLinks(purchasedOrder) : null,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load digital product' });
    }
  });

  // ----------------------------------------------------
  // ADMIN CREATE / UPDATE / STATUS / DELETE
  // ----------------------------------------------------
  const handleUpsertProduct = async (req: Request, res: Response) => {
    try {
      const authCheck = await verifyServerAdminToken(req);
      if (!authCheck.isAdmin) {
        return res.status(authCheck.status || 403).json({
          success: false,
          error: authCheck.error || 'Unauthorized: Only administrators can create or manage digital products',
        });
      }

      const body = req.body || {};
      const paramId = req.params.id;
      const targetId = String(paramId || body.id || '').trim() || `dp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      const products = await getAuthoritativeProducts(deps);
      const existingIndex = products.findIndex((p) => p.id === targetId);
      const existing = existingIndex >= 0 ? products[existingIndex] : null;

      const title = String(body.title ?? existing?.title ?? '').trim();
      if (!title) {
        return res.status(400).json({ success: false, error: 'Product title is required' });
      }

      const numPrice = Number(body.price ?? existing?.price);
      if (!Number.isFinite(numPrice) || numPrice < 0) {
        return res.status(400).json({ success: false, error: 'Valid price (₦) is required' });
      }

      const status = normalizeProductStatus(body.status ?? existing?.status, body.is_active ?? existing?.is_active);
      const validMethods = ['wallet_only', 'paystack_only', 'both'] as const;
      const chosenMethod = validMethods.includes(body.payment_methods)
        ? body.payment_methods
        : existing?.payment_methods || 'both';

      const incomingFileRef = String(body.digital_access_url ?? body.file_ref ?? existing?.digital_access_url ?? '').trim();
      if (status === 'published' && !incomingFileRef) {
        return res.status(400).json({
          success: false,
          error: 'Upload a PDF or provide a valid Google Drive file ID/URL before publishing.',
        });
      }

      const storageType = normalizeStorageType(body.storage_type ?? existing?.storage_type, incomingFileRef);

      if (storageType === 'google_drive' && incomingFileRef && !extractGoogleDriveFileId(incomingFileRef)) {
        return res.status(400).json({
          success: false,
          error: 'Enter a valid Google Drive link or file ID.',
        });
      }

      const nowIso = new Date().toISOString();
      let nextVersion = existing?.file_version || 1;
      const nextHistory: DigitalProductFileRevision[] = Array.isArray(existing?.file_history)
        ? [...existing.file_history]
        : [];

      const incomingFileName = String(
        body.file_name ?? existing?.file_name ?? `${sanitizePdfFilename(title)}.pdf`
      ).trim();
      const incomingFileSize = Number(body.file_size_bytes ?? existing?.file_size_bytes ?? 0) || 0;

      // Version history preservation whenever an admin replaces the PDF/file source
      if (existing && incomingFileRef && incomingFileRef !== existing.digital_access_url) {
        if (existing.digital_access_url && nextHistory.length === 0) {
          nextHistory.push({
            version: existing.file_version || 1,
            storage_type: existing.storage_type,
            file_ref: existing.digital_access_url,
            file_name: existing.file_name || `${sanitizePdfFilename(existing.title)}.pdf`,
            file_size_bytes: existing.file_size_bytes || 0,
            updated_at: existing.updated_at || existing.created_at || nowIso,
          });
        }
        nextVersion = (existing.file_version || 1) + 1;
        nextHistory.push({
          version: nextVersion,
          storage_type: storageType,
          file_ref: incomingFileRef,
          file_name: incomingFileName,
          file_size_bytes: incomingFileSize,
          updated_at: nowIso,
        });
      } else if (!existing && incomingFileRef) {
        nextHistory.push({
          version: 1,
          storage_type: storageType,
          file_ref: incomingFileRef,
          file_name: incomingFileName,
          file_size_bytes: incomingFileSize,
          updated_at: nowIso,
        });
      }

      const whatsIncluded = Array.isArray(body.whats_included)
        ? body.whats_included.map((x: any) => String(x).trim()).filter(Boolean)
        : existing?.whats_included || [];

      const tags = Array.isArray(body.tags)
        ? body.tags.map((x: any) => String(x).trim()).filter(Boolean)
        : existing?.tags || [];

      const updatedProduct: DigitalProductRecord = {
        id: targetId,
        title,
        description: String(body.description ?? existing?.description ?? '').trim(),
        long_description: String(body.long_description ?? body.description ?? existing?.long_description ?? '').trim(),
        whats_included: whatsIncluded,
        category: String(body.category ?? existing?.category ?? 'Business Playbooks').trim() || 'Business Playbooks',
        tags,
        price: numPrice,
        image_url:
          String(body.image_url ?? existing?.image_url ?? '').trim() ||
          'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=1200&auto=format&fit=crop',
        storage_type: storageType,
        digital_access_url: incomingFileRef,
        file_name: incomingFileName,
        file_size_bytes: incomingFileSize,
        file_version: nextVersion,
        file_history: nextHistory,
        access_instructions:
          String(body.access_instructions ?? existing?.access_instructions ?? '').trim() ||
          'Your purchased digital PDF playbook is unlocked in your Purchased Products library.',
        payment_methods: chosenMethod,
        status,
        is_active: status === 'published',
        is_featured: body.is_featured !== undefined ? Boolean(body.is_featured) : Boolean(existing?.is_featured),
        is_digital: true,
        sort_order: Number(body.sort_order ?? existing?.sort_order ?? 0) || 0,
        created_by: existing?.created_by || authCheck.userId,
        created_at: existing?.created_at || nowIso,
        updated_at: nowIso,
      };

      const nextList = [...products];
      if (existingIndex >= 0) {
        nextList[existingIndex] = updatedProduct;
      } else {
        nextList.unshift(updatedProduct);
      }

      await saveAuthoritativeProducts(nextList, deps, authCheck.token);
      return res.json({ success: true, product: updatedProduct });
    } catch (err: any) {
      console.error('Error saving digital product:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save digital product' });
    }
  };

  app.post('/api/digital-products', handleUpsertProduct);
  app.patch('/api/digital-products/:id', handleUpsertProduct);

  app.patch('/api/admin/digital-products/:id/status', async (req: Request, res: Response) => {
    try {
      const authCheck = await verifyServerAdminToken(req);
      if (!authCheck.isAdmin) {
        return res.status(authCheck.status || 403).json({ success: false, error: authCheck.error || 'Admin access required.' });
      }
      const nextStatus = normalizeProductStatus(req.body?.status) as DigitalProductStatus;
      const products = await getAuthoritativeProducts(deps);
      const idx = products.findIndex((p) => p.id === req.params.id);
      if (idx < 0) {
        return res.status(404).json({ success: false, error: 'Digital product not found.' });
      }
      if (nextStatus === 'published' && !products[idx].digital_access_url?.trim()) {
        return res.status(400).json({ success: false, error: 'Cannot publish without an attached PDF or Drive source.' });
      }
      products[idx] = {
        ...products[idx],
        status: nextStatus,
        is_active: nextStatus === 'published',
        updated_at: new Date().toISOString(),
      };
      await saveAuthoritativeProducts(products, deps, authCheck.token);
      return res.json({ success: true, product: products[idx] });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Status update failed' });
    }
  });

  app.delete('/api/digital-products/:id', async (req: Request, res: Response) => {
    try {
      const authCheck = await verifyServerAdminToken(req);
      if (!authCheck.isAdmin) {
        return res.status(authCheck.status || 403).json({
          success: false,
          error: authCheck.error || 'Unauthorized: Only administrators can delete digital products',
        });
      }

      const products = await getAuthoritativeProducts(deps);
      const target = products.find((p) => p.id === req.params.id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Product not found' });
      }

      const existingOrders = (await listAllOrders(deps, { userToken: authCheck.token })).filter(
        (o) => o.productId === target.id && o.status === 'completed'
      );

      if (existingOrders.length > 0) {
        // Archive cleanly instead of breaking historical order FK/buyer entitlement continuity
        const updated = products.map((p) =>
          p.id === target.id
            ? { ...p, status: 'archived' as DigitalProductStatus, is_active: false, updated_at: new Date().toISOString() }
            : p
        );
        await saveAuthoritativeProducts(updated, deps, authCheck.token);
        return res.json({
          success: true,
          archived: true,
          message: 'Product has confirmed customer purchases and was archived to preserve buyer access.',
        });
      }

      const filtered = products.filter((p) => p.id !== req.params.id);
      await saveAuthoritativeProducts(filtered, deps, authCheck.token);
      return res.json({ success: true, archived: false, message: 'Digital product deleted successfully' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Delete failed' });
    }
  });

  // ----------------------------------------------------
  // CUSTOMER CHECKOUT 1: ATOMIC IDEMPOTENT WALLET PURCHASE
  // ----------------------------------------------------
  app.post('/api/digital-products/checkout/wallet', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const userId = auth.userId;
    const userEmail = auth.email || '';
    const body = req.body || {};
    const productId = String(body.productId || '').trim();
    const headerIdem = String(req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || '').trim();
    const bodyIdem = String(body.idempotencyKey || body.idempotency_key || '').trim();
    const idempotencyKey = headerIdem || bodyIdem || undefined;

    if (!productId) {
      return res.status(400).json({ success: false, error: 'Product ID is required' });
    }

    const lockKey = idempotencyKey ? `idem:${userId}:${idempotencyKey}` : `buy:${userId}:${productId}`;

    try {
      const outcome = await withMutex(lockKey, async () => {
        const products = await getAuthoritativeProducts(deps);
        const product = products.find((p) => p.id === productId);
        if (!product || normalizeProductStatus(product.status, product.is_active) !== 'published') {
          return { status: 404, body: { success: false, error: 'Digital product is not available for purchase.' } };
        }

        if (product.payment_methods === 'paystack_only') {
          return {
            status: 400,
            body: {
              success: false,
              error: 'Wallet balance is disabled for this digital product by the administrator. Please checkout via Paystack.',
            },
          };
        }

        // Check replay by idempotency key or existing completed purchase
        const userOrders = await listAllOrders(deps, { userId, userToken: auth.token });
        if (idempotencyKey) {
          const replayed = userOrders.find((o) => o.idempotencyKey === idempotencyKey);
          if (replayed) {
            const safeOrder = buildOrderWithSignedLinks(replayed);
            return {
              status: 200,
              body: {
                success: true,
                replayed: true,
                order: safeOrder,
                accessUrl: safeOrder.accessUrl,
                downloadUrl: safeOrder.downloadUrl,
                accessInstructions: safeOrder.accessInstructions,
                message: 'Order confirmed! Access ready.',
              },
            };
          }
        }

        const alreadyOwned = userOrders.find((o) => o.productId === product.id && o.status === 'completed');
        if (alreadyOwned) {
          const safeOrder = buildOrderWithSignedLinks(alreadyOwned);
          return {
            status: 200,
            body: {
              success: true,
              alreadyOwned: true,
              order: safeOrder,
              accessUrl: safeOrder.accessUrl,
              downloadUrl: safeOrder.downloadUrl,
              accessInstructions: safeOrder.accessInstructions,
              message: 'You already own this digital product! Access unlocked without additional charge.',
            },
          };
        }

        const authoritativePrice = Number(product.price) || 0;
        const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
        const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || auth.token || supabaseKey;

        // 1. Check authoritative task_wallets balance
        const walletResp = await fetch(
          `${supabaseUrl}/rest/v1/task_wallets?user_id=eq.${encodeURIComponent(userId)}&select=*`,
          {
            headers: { apikey: supabaseKey, Authorization: `Bearer ${bearer}` },
          }
        );

        if (!walletResp.ok) {
          return { status: 500, body: { success: false, error: 'Could not verify your wallet balance.' } };
        }

        const wallets = await walletResp.json();
        const userWallet = Array.isArray(wallets) && wallets.length > 0 ? wallets[0] : null;
        const currentBalance = Number(userWallet?.balance) || 0;

        if (!userWallet || currentBalance < authoritativePrice) {
          return {
            status: 400,
            body: {
              success: false,
              code: 'INSUFFICIENT_BALANCE',
              error: `Insufficient wallet balance. You have ₦${currentBalance.toLocaleString()} but this product costs ₦${authoritativePrice.toLocaleString()}.`,
              requiredBalance: authoritativePrice,
              currentBalance,
              shortfall: Math.max(0, authoritativePrice - currentBalance),
              walletFundUrl: '/?tab=wallet',
            },
          };
        }

        // 2. Conditional optimistic balance deduction
        const newBalance = Number((currentBalance - authoritativePrice).toFixed(2));
        const newTotalSpent = Number(((Number(userWallet.total_spent) || 0) + authoritativePrice).toFixed(2));

        const updateWalletResp = await fetch(
          `${supabaseUrl}/rest/v1/task_wallets?user_id=eq.${encodeURIComponent(userId)}&balance=eq.${encodeURIComponent(String(userWallet.balance))}`,
          {
            method: 'PATCH',
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${bearer}`,
              'Content-Type': 'application/json',
              Prefer: 'return=representation',
            },
            body: JSON.stringify({
              balance: newBalance,
              total_spent: newTotalSpent,
              updated_at: new Date().toISOString(),
            }),
          }
        );

        if (!updateWalletResp.ok) {
          return { status: 500, body: { success: false, error: 'Failed to deduct wallet balance.' } };
        }

        const updatedRows = await updateWalletResp.json().catch(() => []);
        if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
          return { status: 409, body: { success: false, error: 'Wallet balance changed concurrently. Please try again.' } };
        }

        const nowIso = new Date().toISOString();
        const orderId = `ord_dgt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const orderRecord: DigitalOrderRecord = {
          orderId,
          productId: product.id,
          productTitle: product.title,
          coverImageUrl: product.image_url,
          amount: authoritativePrice,
          paymentMethod: 'wallet',
          paymentReference: `WALLET-${orderId}`,
          idempotencyKey,
          userId,
          userEmail,
          purchasedAt: nowIso,
          completedAt: nowIso,
          entitledFileVersion: product.file_version || 1,
          entitledStorageType: normalizeStorageType(product.storage_type, product.digital_access_url),
          entitledFileRef: product.digital_access_url || '',
          entitledFileName: product.file_name || `${sanitizePdfFilename(product.title)}.pdf`,
          accessInstructions: product.access_instructions,
          status: 'completed',
        };

        saveLocalOrder(orderRecord);
        await syncOrderToSupabase(orderRecord, deps);

        const safeOrder = buildOrderWithSignedLinks(orderRecord);
        return {
          status: 200,
          body: {
            success: true,
            order: safeOrder,
            newWalletBalance: newBalance,
            accessUrl: safeOrder.accessUrl,
            downloadUrl: safeOrder.downloadUrl,
            accessInstructions: safeOrder.accessInstructions,
            message: 'Payment completed successfully via Wallet balance! Access granted.',
          },
        };
      });

      return res.status(outcome.status).json(outcome.body);
    } catch (err: any) {
      console.error('Error during wallet digital purchase:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Wallet checkout failed' });
    }
  });

  // ----------------------------------------------------
  // CUSTOMER CHECKOUT 2: PAYSTACK VERIFICATION
  // ----------------------------------------------------
  app.post('/api/digital-products/checkout/paystack/verify', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status || 401).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const { reference, productId } = req.body || {};
    const userId = auth.userId;
    const userEmail = auth.email || '';

    if (!reference || !productId) {
      return res.status(400).json({ success: false, error: 'Reference and Product ID are required' });
    }

    try {
      const outcome = await withMutex(`paystack:${reference}`, async () => {
        const existingOrders = await listAllOrders(deps, { userToken: auth.token });
        const existingRefOrder = existingOrders.find(
          (o) => o.paystackReference === reference || o.paymentReference === reference
        );
        if (existingRefOrder) {
          if (existingRefOrder.userId === userId) {
            const safeOrder = buildOrderWithSignedLinks(existingRefOrder);
            return {
              status: 200,
              body: {
                success: true,
                replayed: true,
                order: safeOrder,
                accessUrl: safeOrder.accessUrl,
                downloadUrl: safeOrder.downloadUrl,
                accessInstructions: safeOrder.accessInstructions,
                message: 'Payment already verified. Access ready.',
              },
            };
          }
          return { status: 400, body: { success: false, error: 'This transaction reference has already been processed.' } };
        }

        if (processedPaystackRefs.has(reference)) {
          return { status: 400, body: { success: false, error: 'This transaction reference has already been processed.' } };
        }

        const products = await getAuthoritativeProducts(deps);
        const product = products.find((p) => p.id === productId);
        if (!product || normalizeProductStatus(product.status, product.is_active) !== 'published') {
          return { status: 404, body: { success: false, error: 'Digital product not found or inactive' } };
        }

        if (product.payment_methods === 'wallet_only') {
          return {
            status: 400,
            body: {
              success: false,
              error: 'Paystack is disabled for this digital product by the administrator. Please use Wallet balance.',
            },
          };
        }

        const authoritativePrice = Number(product.price) || 0;
        const expectedAmountKobo = Math.round(authoritativePrice * 100);

        const secretKey = await getPaystackSecretKey();
        if (!secretKey) {
          return { status: 500, body: { success: false, error: 'Paystack secret key is not configured on the server' } };
        }

        const verifyResp = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${secretKey}` },
        });
        if (!verifyResp.ok) {
          return { status: 400, body: { success: false, error: 'Paystack verification request failed' } };
        }

        const verifyData = await verifyResp.json();
        if (!verifyData.status || !verifyData.data || verifyData.data.status !== 'success') {
          return { status: 400, body: { success: false, error: 'Paystack payment was not successful' } };
        }

        const paidAmountKobo = Number(verifyData.data.amount);
        if (paidAmountKobo < expectedAmountKobo) {
          return {
            status: 400,
            body: {
              success: false,
              error: `Underpaid: Expected ₦${authoritativePrice} but received ₦${paidAmountKobo / 100}`,
            },
          };
        }

        processedPaystackRefs.add(reference);
        const nowIso = new Date().toISOString();
        const orderRecord: DigitalOrderRecord = {
          orderId: `ord_dgt_paystack_${reference}`,
          paystackReference: reference,
          paymentReference: reference,
          productId: product.id,
          productTitle: product.title,
          coverImageUrl: product.image_url,
          amount: authoritativePrice,
          paymentMethod: 'paystack',
          userId,
          userEmail: userEmail || verifyData.data.customer?.email || '',
          purchasedAt: nowIso,
          completedAt: nowIso,
          entitledFileVersion: product.file_version || 1,
          entitledStorageType: normalizeStorageType(product.storage_type, product.digital_access_url),
          entitledFileRef: product.digital_access_url || '',
          entitledFileName: product.file_name || `${sanitizePdfFilename(product.title)}.pdf`,
          accessInstructions: product.access_instructions,
          status: 'completed',
        };

        saveLocalOrder(orderRecord);
        await syncOrderToSupabase(orderRecord, deps);

        const safeOrder = buildOrderWithSignedLinks(orderRecord);
        return {
          status: 200,
          body: {
            success: true,
            order: safeOrder,
            accessUrl: safeOrder.accessUrl,
            downloadUrl: safeOrder.downloadUrl,
            accessInstructions: safeOrder.accessInstructions,
            message: 'Paystack payment verified! Access granted.',
          },
        };
      });

      return res.status(outcome.status).json(outcome.body);
    } catch (err: any) {
      console.error('Error verifying Paystack digital purchase:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Verification failed' });
    }
  });

  // ----------------------------------------------------
  // PROTECTED PDF STREAMING / DOWNLOAD PROXY (entitlement enforced)
  // ----------------------------------------------------
  app.get('/api/digital-products/files/:orderId/access', async (req: Request, res: Response) => {
    try {
      const orderId = String(req.params.orderId || '').trim();
      if (!orderId) {
        return res.status(400).json({ success: false, error: 'Order ID is required' });
      }

      let verifiedUserId: string | null = null;
      let isAdmin = false;
      let userToken: string | undefined;

      if (req.headers.authorization?.startsWith('Bearer ')) {
        const auth = await verifyServerUserToken(req);
        if (!auth.ok || !auth.userId) {
          return res.status(401).json({ success: false, error: 'Unauthorized: Invalid session' });
        }
        verifiedUserId = auth.userId;
        isAdmin = Boolean(auth.isAdmin);
        userToken = auth.token;
      } else if (typeof req.query.token === 'string' && req.query.token.trim()) {
        const tokenData = verifyAccessToken(req.query.token.trim());
        if (!tokenData || tokenData.orderId !== orderId) {
          return res.status(403).json({ success: false, error: 'Invalid or expired download authorization token.' });
        }
        verifiedUserId = tokenData.userId;
      } else {
        return res.status(401).json({ success: false, error: 'Authentication required to access purchased digital files.' });
      }

      const orders = await listAllOrders(deps, {
        userId: isAdmin ? undefined : verifiedUserId,
        userToken,
      });
      const order = orders.find((o) => o.orderId === orderId);

      if (!order) {
        return res.status(404).json({ success: false, error: 'Purchase order not found.' });
      }
      if (order.userId !== verifiedUserId && !isAdmin) {
        return res.status(403).json({ success: false, error: 'Forbidden: You do not own this purchase.' });
      }
      if (order.status !== 'completed') {
        return res.status(403).json({ success: false, error: 'Purchase is not completed yet.' });
      }

      const products = await getAuthoritativeProducts(deps);
      const product = products.find((p) => p.id === order.productId) || null;
      const entitled = resolveEntitledFileForOrder(order, product);

      if (!entitled || !entitled.fileRef) {
        return res.status(404).json({ success: false, error: 'Digital resource file is unavailable.' });
      }

      const downloadMode = req.query.download === '1' || req.query.download === 'true';
      const safeDownloadName = `${sanitizePdfFilename(entitled.fileName || order.productTitle)}.pdf`;
      const disposition = downloadMode
        ? `attachment; filename="${safeDownloadName}"`
        : `inline; filename="${safeDownloadName}"`;

      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (entitled.storageType === 'uploaded_pdf') {
        const diskPath = resolvePrivatePdfPath(entitled.fileRef);
        if (diskPath && fs.existsSync(diskPath)) {
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', disposition);
          return fs.createReadStream(diskPath).pipe(res);
        }

        // Attempt Supabase Private Bucket fetch if file not on local disk
        const cleanObjectName = entitled.fileRef.replace(/^private:\/\//, '').trim();
        const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (serviceKey && cleanObjectName && !cleanObjectName.includes('..')) {
          const sbFileResp = await fetch(
            `${supabaseUrl}/storage/v1/object/digital-products-files/${encodeURIComponent(cleanObjectName)}`,
            { headers: { apikey: supabaseKey, Authorization: `Bearer ${serviceKey}` } }
          );
          if (sbFileResp.ok) {
            const arrayBuf = await sbFileResp.arrayBuffer();
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', disposition);
            return res.send(Buffer.from(arrayBuf));
          }
        }

        return res.status(404).json({ success: false, error: 'Private PDF file could not be located on server storage.' });
      }

      if (entitled.storageType === 'google_drive') {
        const driveId = extractGoogleDriveFileId(entitled.fileRef);
        if (!driveId) {
          return res.status(400).json({ success: false, error: 'Invalid Google Drive file configuration.' });
        }

        const driveToken = await getGoogleDriveBearerToken();
        if (driveToken) {
          const driveResp = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?alt=media`,
            { headers: { Authorization: `Bearer ${driveToken}` } }
          );
          if (driveResp.ok) {
            const bytes = Buffer.from(await driveResp.arrayBuffer());
            res.setHeader('Content-Type', driveResp.headers.get('content-type') || 'application/pdf');
            res.setHeader('Content-Disposition', disposition);
            return res.send(bytes);
          }
        }

        // Attempt server-side fetch of Drive export/uc stream (NEVER redirect or expose raw URL to browser)
        const directStreamResp = await fetch(
          `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`
        );
        const contentType = (directStreamResp.headers.get('content-type') || '').toLowerCase();
        if (directStreamResp.ok && contentType.includes('pdf')) {
          const bytes = Buffer.from(await directStreamResp.arrayBuffer());
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', disposition);
          return res.send(bytes);
        }

        return res.status(502).json({
          success: false,
          error: 'Google Drive file could not be streamed directly. Ensure GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON is configured or upload the PDF directly.',
        });
      }

      // Private external URL proxied server-side (never exposed in public responses)
      if (/^https?:\/\//i.test(entitled.fileRef)) {
        const upstream = await fetch(entitled.fileRef);
        const ct = (upstream.headers.get('content-type') || '').toLowerCase();
        if (upstream.ok && (ct.includes('pdf') || ct.includes('octet-stream'))) {
          const bytes = Buffer.from(await upstream.arrayBuffer());
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', disposition);
          return res.send(bytes);
        }
      }

      return res.status(502).json({
        success: false,
        error: 'Digital resource could not be streamed.',
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'File delivery failed' });
    }
  });
}
