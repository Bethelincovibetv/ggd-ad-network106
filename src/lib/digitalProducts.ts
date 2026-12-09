/**
 * Shared pure TypeScript domain helpers for GGD Marketplace Digital Products Store.
 * Dependency-free so both Express backend, React frontend, and Vitest tests share identical rules.
 */

export type DigitalProductStatus = 'draft' | 'published' | 'unpublished' | 'archived';
export type DigitalProductStorageType = 'uploaded_pdf' | 'google_drive' | 'private_url';
export type DigitalProductPaymentMethods = 'wallet_only' | 'paystack_only' | 'both';
export type DigitalOrderStatus = 'pending' | 'completed' | 'failed' | 'refunded';

export interface DigitalProductFileRevision {
  version: number;
  storage_type: DigitalProductStorageType;
  file_ref: string;
  file_name: string;
  file_size_bytes: number;
  updated_at: string;
}

export interface DigitalProductRecord {
  id: string;
  title: string;
  description: string;
  long_description?: string;
  whats_included: string[];
  category: string;
  tags: string[];
  price: number;
  image_url: string;
  storage_type: DigitalProductStorageType;
  /** NEVER sent to unauthenticated or unpurchased public callers */
  digital_access_url?: string;
  file_name?: string;
  file_size_bytes?: number;
  file_version: number;
  file_history?: DigitalProductFileRevision[];
  access_instructions?: string;
  payment_methods: DigitalProductPaymentMethods;
  status: DigitalProductStatus;
  is_active: boolean;
  is_featured: boolean;
  is_digital: boolean;
  sort_order: number;
  has_file?: boolean;
  is_purchased?: boolean;
  purchased_order_id?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface DigitalOrderRecord {
  orderId: string;
  id?: string;
  productId: string;
  productTitle: string;
  coverImageUrl?: string;
  amount: number;
  paymentMethod: 'wallet' | 'paystack';
  paystackReference?: string;
  paymentReference?: string;
  idempotencyKey?: string;
  userId: string;
  userEmail: string;
  purchasedAt: string;
  completedAt?: string;
  entitledFileVersion: number;
  entitledStorageType: DigitalProductStorageType;
  /** Server-internal reference ONLY — stripped on public/client order payloads */
  entitledFileRef?: string;
  entitledFileName?: string;
  accessInstructions?: string;
  status: DigitalOrderStatus;
  /** Signed or authorized backend access endpoints (no raw external storage/Drive URL) */
  accessUrl?: string;
  downloadUrl?: string;
}

export type DigitalStoreSort = 'newest' | 'price_asc' | 'price_desc';

export const DIGITAL_PRODUCT_CATEGORIES = [
  'Business Playbooks',
  'Sales & Closing',
  'Ad Copy & Scripts',
  'E-Commerce & Sourcing',
  'AI & Automation',
  'WhatsApp Growth',
  'Templates & Guides',
] as const;

export const DIGITAL_PRODUCT_STATUS_META: Record<
  DigitalProductStatus,
  { label: string; toneClass: string }
> = {
  published: { label: 'Published', toneClass: 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-800' },
  draft: { label: 'Draft', toneClass: 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800' },
  unpublished: { label: 'Unpublished', toneClass: 'text-slate-700 bg-slate-100 border-slate-300 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700' },
  archived: { label: 'Archived', toneClass: 'text-zinc-600 bg-zinc-100 border-zinc-300 dark:text-zinc-400 dark:bg-zinc-900 dark:border-zinc-700' },
};

export function normalizeProductStatus(
  rawStatus?: unknown,
  legacyIsActive?: unknown
): DigitalProductStatus {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'draft' || s === 'published' || s === 'unpublished' || s === 'archived') {
    return s;
  }
  if (legacyIsActive === false) return 'unpublished';
  return 'published';
}

export function normalizeStorageType(
  rawType?: unknown,
  rawRef?: string
): DigitalProductStorageType {
  const t = String(rawType || '').trim().toLowerCase();
  if (t === 'uploaded_pdf' || t === 'google_drive' || t === 'private_url') {
    return t;
  }
  const ref = String(rawRef || '').trim().toLowerCase();
  if (ref.includes('drive.google.com') || ref.includes('docs.google.com')) {
    return 'google_drive';
  }
  if (ref.startsWith('private://') || ref.endsWith('.pdf')) {
    return 'uploaded_pdf';
  }
  return 'private_url';
}

/**
 * Extracts Google Drive file ID from common Drive share/view/open URLs or raw file IDs.
 */
export function extractGoogleDriveFileId(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  // Bare Google Drive ID (typically 25-60 alphanumeric/-/_ characters without spaces/slashes)
  if (/^[a-zA-Z0-9_-]{20,80}$/.test(trimmed)) {
    return trimmed;
  }

  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{15,80})/,
    /\/folders\/([a-zA-Z0-9_-]{15,80})/,
    /[?&]id=([a-zA-Z0-9_-]{15,80})/,
    /\/d\/([a-zA-Z0-9_-]{15,80})/,
  ];
  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

/**
 * Strips all private/raw file URLs or Google Drive links before sending product payloads to public/unpurchased callers.
 */
export function sanitizePublicDigitalProduct(
  product: DigitalProductRecord,
  options?: { isPurchased?: boolean; purchasedOrderId?: string }
): DigitalProductRecord {
  const { digital_access_url: _dropUrl, file_history: _dropHistory, ...rest } = product;
  const status = normalizeProductStatus(product.status, product.is_active);
  return {
    ...rest,
    status,
    is_active: status === 'published',
    is_digital: true,
    whats_included: Array.isArray(product.whats_included) ? product.whats_included : [],
    tags: Array.isArray(product.tags) ? product.tags : [],
    category: product.category || 'Business Playbooks',
    file_version: Number(product.file_version) || 1,
    has_file: Boolean(product.digital_access_url && product.digital_access_url.trim().length > 0),
    is_purchased: Boolean(options?.isPurchased),
    purchased_order_id: options?.purchasedOrderId,
  };
}

export function sanitizeOrderForBuyer(order: DigitalOrderRecord): DigitalOrderRecord {
  const { entitledFileRef: _dropRef, ...rest } = order;
  return rest;
}

export function formatNaira(amount: number): string {
  const num = Number(amount);
  const safe = Number.isFinite(num) && num >= 0 ? num : 0;
  return `₦${safe.toLocaleString('en-NG')}`;
}

export function filterAndSortDigitalProducts(
  products: DigitalProductRecord[],
  options: {
    search?: string;
    category?: string;
    sort?: DigitalStoreSort;
    publishedOnly?: boolean;
  }
): DigitalProductRecord[] {
  const search = (options.search || '').trim().toLowerCase();
  const category = (options.category || 'all').trim();
  const sort = options.sort || 'newest';
  const publishedOnly = options.publishedOnly !== false;

  const filtered = products.filter((p) => {
    const status = normalizeProductStatus(p.status, p.is_active);
    if (publishedOnly && status !== 'published') return false;

    if (category && category !== 'all' && (p.category || '').toLowerCase() !== category.toLowerCase()) {
      return false;
    }

    if (search) {
      const haystack = [
        p.title,
        p.description,
        p.long_description || '',
        p.category || '',
        ...(Array.isArray(p.tags) ? p.tags : []),
        ...(Array.isArray(p.whats_included) ? p.whats_included : []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  if (sort === 'price_asc') {
    sorted.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
  } else if (sort === 'price_desc') {
    sorted.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
  } else {
    sorted.sort((a, b) => {
      if (Boolean(a.is_featured) !== Boolean(b.is_featured)) {
        return a.is_featured ? -1 : 1;
      }
      const timeA = Date.parse(a.created_at || '') || 0;
      const timeB = Date.parse(b.created_at || '') || 0;
      return timeB - timeA;
    });
  }
  return sorted;
}

export interface DigitalSalesSummary {
  totalPublishedProducts: number;
  totalCatalogProducts: number;
  confirmedOrdersCount: number;
  totalConfirmedRevenueNaira: number;
  walletOrdersCount: number;
  paystackOrdersCount: number;
  bestSellingPlaybooks: Array<{
    productId: string;
    productTitle: string;
    salesCount: number;
    revenueNaira: number;
  }>;
  productSalesMap: Record<string, { salesCount: number; revenueNaira: number }>;
}

/**
 * Computes store sales metrics using strictly CONFIRMED (`completed`) orders only.
 * Failed, pending, and refunded purchases are excluded from revenue & sales counts.
 */
export function calculateDigitalSalesSummary(
  products: DigitalProductRecord[],
  orders: DigitalOrderRecord[]
): DigitalSalesSummary {
  const confirmedOrders = orders.filter((o) => o.status === 'completed');

  const productSalesMap: Record<string, { productTitle: string; salesCount: number; revenueNaira: number }> = {};
  let totalRevenue = 0;
  let walletCount = 0;
  let paystackCount = 0;

  for (const order of confirmedOrders) {
    const amt = Number(order.amount) || 0;
    totalRevenue += amt;
    if (order.paymentMethod === 'wallet') walletCount += 1;
    else if (order.paymentMethod === 'paystack') paystackCount += 1;

    if (!productSalesMap[order.productId]) {
      productSalesMap[order.productId] = {
        productTitle: order.productTitle || 'Digital Playbook',
        salesCount: 0,
        revenueNaira: 0,
      };
    }
    productSalesMap[order.productId].salesCount += 1;
    productSalesMap[order.productId].revenueNaira += amt;
  }

  const bestSellingPlaybooks = Object.entries(productSalesMap)
    .map(([productId, stats]) => ({
      productId,
      productTitle: stats.productTitle,
      salesCount: stats.salesCount,
      revenueNaira: stats.revenueNaira,
    }))
    .sort((a, b) => b.salesCount - a.salesCount || b.revenueNaira - a.revenueNaira);

  const simpleMap: Record<string, { salesCount: number; revenueNaira: number }> = {};
  for (const [k, v] of Object.entries(productSalesMap)) {
    simpleMap[k] = { salesCount: v.salesCount, revenueNaira: v.revenueNaira };
  }

  return {
    totalPublishedProducts: products.filter(
      (p) => normalizeProductStatus(p.status, p.is_active) === 'published'
    ).length,
    totalCatalogProducts: products.length,
    confirmedOrdersCount: confirmedOrders.length,
    totalConfirmedRevenueNaira: totalRevenue,
    walletOrdersCount: walletCount,
    paystackOrdersCount: paystackCount,
    bestSellingPlaybooks,
    productSalesMap: simpleMap,
  };
}

/**
 * Resolves the authoritative file reference for a verified buyer.
 * Preserves continuity when an admin replaces the PDF: uses the buyer's snapshotted
 * `entitledFileRef` or matching historical `file_version` revision first, then current active file.
 */
export function resolveEntitledFileForOrder(
  order: DigitalOrderRecord,
  product?: DigitalProductRecord | null
): {
  storageType: DigitalProductStorageType;
  fileRef: string;
  fileName: string;
  version: number;
} | null {
  if (order.status !== 'completed') return null;

  if (order.entitledFileRef && order.entitledFileRef.trim()) {
    return {
      storageType: normalizeStorageType(order.entitledStorageType, order.entitledFileRef),
      fileRef: order.entitledFileRef.trim(),
      fileName: order.entitledFileName || `${sanitizePdfFilename(order.productTitle)}.pdf`,
      version: Number(order.entitledFileVersion) || 1,
    };
  }

  if (product) {
    const targetVersion = Number(order.entitledFileVersion) || 1;
    const matchedRev = (product.file_history || []).find((rev) => rev.version === targetVersion);
    if (matchedRev && matchedRev.file_ref) {
      return {
        storageType: normalizeStorageType(matchedRev.storage_type, matchedRev.file_ref),
        fileRef: matchedRev.file_ref,
        fileName: matchedRev.file_name || `${sanitizePdfFilename(product.title)}.pdf`,
        version: matchedRev.version,
      };
    }

    if (product.digital_access_url) {
      return {
        storageType: normalizeStorageType(product.storage_type, product.digital_access_url),
        fileRef: product.digital_access_url,
        fileName: product.file_name || `${sanitizePdfFilename(product.title)}.pdf`,
        version: Number(product.file_version) || 1,
      };
    }
  }

  return null;
}

export function sanitizePdfFilename(name: string): string {
  const cleaned = String(name || 'ggd-playbook')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'ggd-playbook';
}
