export const DEFAULT_NAIRA_PER_GGG = 0.48;

export const DEFAULT_DIGITAL_PRODUCT_CATEGORIES = [
  'Business Playbooks',
  'Software',
  'Mobile Applications',
  'Templates',
  'Marketing Tools',
  'Digital Resources',
  'Learning Materials',
] as const;

export const DIGITAL_PRODUCT_CATEGORIES = DEFAULT_DIGITAL_PRODUCT_CATEGORIES;

export const DIGITAL_PRODUCT_CATEGORIES_SETTINGS_KEY = 'digital_product_categories';

export type DigitalProductStatus = 'published' | 'draft' | 'archived';

export interface DigitalProductRecord {
  id: string;
  source?: 'business_listing' | 'admin';
  business_profile_id?: string | null;
  user_id?: string | null;
  title: string;
  description: string;
  long_description?: string;
  category: string;
  tags?: string[];
  price: number;
  credit_cost?: number;
  image_url: string;
  extra_images?: string[];
  digital_access_url?: string;
  digital_file_name?: string | null;
  digital_file_size?: number | null;
  access_instructions?: string;
  is_active: boolean;
  is_digital: boolean;
  is_featured?: boolean;
  status?: DigitalProductStatus;
  seller_name?: string | null;
  seller_slug?: string | null;
  seller_logo_url?: string | null;
  seller_verified?: boolean;
  is_purchased?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface DigitalListingMetaRecord {
  listingId: string;
  isDigital: boolean;
  category: string;
  accessUrl: string;
  accessInstructions?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface AdminDigitalProductRecord {
  id: string;
  title: string;
  description: string;
  long_description?: string;
  category: string;
  price: number;
  image_url: string;
  deliveryType: 'link' | 'file';
  accessUrl: string;
  fileKey?: string | null;
  fileName?: string | null;
  fileMime?: string | null;
  fileSize?: number | null;
  accessInstructions?: string;
  isActive: boolean;
  isFeatured: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DigitalOrderRecord {
  orderId: string;
  productId: string;
  productSource?: 'business_listing' | 'admin';
  productTitle: string;
  coverImageUrl?: string;
  category?: string;
  amount: number;
  creditCost: number;
  paymentMethod: 'redeem_credits';
  paymentReference: string;
  idempotencyKey?: string;
  userId: string;
  userEmail?: string;
  purchasedAt: string;
  completedAt: string;
  digitalAccessUrl: string;
  accessUrl?: string;
  fileName?: string | null;
  accessInstructions?: string;
  status: 'completed';
}

export interface DigitalProductFilterParams {
  search?: string;
  category?: string;
  sort?: 'featured' | 'newest' | 'price_asc' | 'price_desc';
}

/**
 * Validates and normalizes an external digital resource URL.
 * Only http:// and https:// URLs are permitted (blocks javascript:, data:, vbscript:, etc.).
 */
export function normalizeSafeHttpUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates either a safe external http(s) URL OR an authenticated internal GGD digital download path.
 */
export function normalizeSafeDigitalAccessTarget(rawTarget: unknown): string | null {
  if (typeof rawTarget !== 'string') return null;
  const trimmed = rawTarget.trim();
  if (!trimmed) return null;

  if (/^\/api\/digital-products\/download\/[a-zA-Z0-9_-]{3,80}$/.test(trimmed)) {
    return trimmed;
  }

  return normalizeSafeHttpUrl(trimmed);
}

/**
 * Validates an image URL for digital products (supports https://, http://, local /uploads/..., or safe data:image/*).
 */
export function normalizeSafeProductImageUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^\/uploads\/[a-zA-Z0-9_./-]+$/.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return normalizeSafeHttpUrl(trimmed) || '';
}

export function isValidDigitalAccessUrl(rawUrl: unknown): boolean {
  return normalizeSafeHttpUrl(rawUrl) !== null;
}

/**
 * Parses dynamic digital product categories stored in app_settings,
 * falling back to DEFAULT_DIGITAL_PRODUCT_CATEGORIES when empty or invalid.
 */
export function parseDigitalProductCategories(raw: unknown): string[] {
  let list: string[] = [];

  if (Array.isArray(raw)) {
    list = raw.map((item) => String(item || '').trim()).filter(Boolean);
  } else if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          list = parsed.map((item) => String(item || '').trim()).filter(Boolean);
        }
      } catch {
        list = [];
      }
    }
    if (list.length === 0) {
      list = trimmed
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(item);
    }
  }

  return deduped.length > 0 ? deduped : [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES];
}

/**
 * Converts a Naira listing price into Redeem Hub GGG credits using the live platform rate.
 */
export function calculateRedeemCreditsCost(
  priceNaira: number,
  nairaPerCredit: number = DEFAULT_NAIRA_PER_GGG
): number {
  const numericPrice = Number(priceNaira);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    return 0;
  }
  const safeRate =
    Number.isFinite(Number(nairaPerCredit)) && Number(nairaPerCredit) > 0
      ? Number(nairaPerCredit)
      : DEFAULT_NAIRA_PER_GGG;

  return Math.max(1, Math.ceil(numericPrice / safeRate));
}

export function formatNaira(amount: number | string | null | undefined): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 'Free';
  return `₦${num.toLocaleString('en-NG')}`;
}

export function formatCreditsCost(credits: number | null | undefined): string {
  const num = Number(credits);
  if (!Number.isFinite(num) || num <= 0) return 'Free';
  return `${num.toLocaleString('en-NG')} Credits`;
}

export function sanitizePdfFilename(rawName: string | undefined | null): string {
  const base = String(rawName || 'ggd_playbook')
    .replace(/\.pdf$/i, '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return base || 'ggd_playbook';
}

export function normalizeProductStatus(
  status: unknown,
  isActive?: unknown
): DigitalProductStatus {
  if (status === 'published' || status === 'draft' || status === 'archived') {
    return status;
  }
  if (typeof isActive === 'boolean') {
    return isActive ? 'published' : 'draft';
  }
  return 'published';
}

/**
 * Strips private digital access URLs from public catalog payloads
 * so only verified buyers can receive the resource link.
 */
export function sanitizePublicDigitalProduct(
  product: DigitalProductRecord
): Omit<DigitalProductRecord, 'digital_access_url'> {
  const { digital_access_url: _omitUrl, ...publicSafe } = product;
  return {
    ...publicSafe,
    is_active: Boolean(product.is_active),
    is_digital: Boolean(product.is_digital),
  };
}

/**
 * Formats an entitled order for its authenticated owner with a validated URL.
 */
export function sanitizeOrderForBuyer(order: DigitalOrderRecord): {
  orderId: string;
  productId: string;
  productSource?: 'business_listing' | 'admin';
  productTitle: string;
  coverImageUrl?: string;
  category?: string;
  amount: number;
  creditCost: number;
  paymentMethod: DigitalOrderRecord['paymentMethod'];
  paymentReference: string;
  purchasedAt: string;
  completedAt: string;
  status: DigitalOrderRecord['status'];
  accessUrl: string;
  fileName?: string | null;
  accessInstructions?: string;
} {
  const safeUrl = normalizeSafeDigitalAccessTarget(order.accessUrl || order.digitalAccessUrl) || '';
  return {
    orderId: order.orderId,
    productId: order.productId,
    productSource: order.productSource,
    productTitle: order.productTitle,
    coverImageUrl: order.coverImageUrl,
    category: order.category,
    amount: order.amount,
    creditCost: order.creditCost,
    paymentMethod: order.paymentMethod,
    paymentReference: order.paymentReference,
    purchasedAt: order.purchasedAt,
    completedAt: order.completedAt,
    status: order.status,
    accessUrl: safeUrl,
    fileName: order.fileName || null,
    accessInstructions: order.accessInstructions,
  };
}

export function filterAndSortDigitalProducts<T extends DigitalProductRecord>(
  products: T[],
  filters: DigitalProductFilterParams = {}
): T[] {
  const q = (filters.search || '').trim().toLowerCase();
  const cat = (filters.category || 'All').trim().toLowerCase();
  const sort = filters.sort || 'featured';

  const filtered = products.filter((item) => {
    if (!item.is_active || !item.is_digital) return false;
    if (cat && cat !== 'all' && (item.category || '').trim().toLowerCase() !== cat) {
      return false;
    }
    if (q) {
      const hay = [
        item.title,
        item.description,
        item.long_description || '',
        item.category,
        item.seller_name || '',
        ...(item.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sort === 'price_asc') return (Number(a.price) || 0) - (Number(b.price) || 0);
    if (sort === 'price_desc') return (Number(b.price) || 0) - (Number(a.price) || 0);
    if (sort === 'newest') {
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    }
    const featDiff = Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured));
    if (featDiff !== 0) return featDiff;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });

  return sorted;
}
