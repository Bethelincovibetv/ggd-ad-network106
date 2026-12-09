import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import {
  AdminDigitalProductRecord,
  DEFAULT_DIGITAL_PRODUCT_CATEGORIES,
  DigitalListingMetaRecord,
  DigitalOrderRecord,
  DigitalProductRecord,
  normalizeSafeHttpUrl,
  parseDigitalProductCategories,
} from '@/lib/digitalProducts';
import { DEFAULT_RATES } from '@/utils/conversionRates';
import { supabase } from '@/integrations/supabase/client';
import { fileToBase64 } from '@/services/imageUploadService';

export interface PublicDigitalCatalogResponse {
  success: boolean;
  products: DigitalProductRecord[];
  categories: string[];
  creditExchangeRate: number;
  error?: string;
}

export interface PurchasedDigitalProductItem {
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
  purchasedAt: string;
  completedAt: string;
  status: 'completed';
  accessUrl: string;
  fileName?: string | null;
  accessInstructions?: string;
}

export async function getDigitalProductCategories(): Promise<string[]> {
  try {
    const res = await fetch('/api/digital-products/categories');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.categories) && json.categories.length > 0) {
        return parseDigitalProductCategories(json.categories);
      }
    }
  } catch {}

  try {
    const { data } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'digital_product_categories')
      .maybeSingle();
    if (data?.value) {
      return parseDigitalProductCategories(data.value);
    }
  } catch {}

  return [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES];
}

export async function fetchDigitalProductsCatalog(): Promise<PublicDigitalCatalogResponse> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/digital-products', { headers });
    const json = await res.json();
    if (!res.ok) {
      return {
        success: false,
        products: [],
        categories: [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES],
        creditExchangeRate: DEFAULT_RATES.nairaPerGgg,
        error: json?.error || 'Failed to load digital products',
      };
    }

    return {
      success: true,
      products: json.products || [],
      categories: parseDigitalProductCategories(json.categories),
      creditExchangeRate: Number(json.creditExchangeRate) || DEFAULT_RATES.nairaPerGgg,
    };
  } catch (err: any) {
    return {
      success: false,
      products: [],
      categories: [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES],
      creditExchangeRate: DEFAULT_RATES.nairaPerGgg,
      error: err?.message || 'Failed to load digital products',
    };
  }
}

export async function fetchDigitalProductDetail(id: string): Promise<{
  success: boolean;
  product?: DigitalProductRecord;
  creditExchangeRate: number;
  purchasedOrder?: Partial<PurchasedDigitalProductItem> | null;
  error?: string;
}> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`/api/digital-products/${encodeURIComponent(id)}`, { headers });
    const json = await res.json();
    if (!res.ok) {
      return {
        success: false,
        creditExchangeRate: DEFAULT_RATES.nairaPerGgg,
        error: json?.error || 'Product not found',
      };
    }
    return {
      success: true,
      product: json.product,
      creditExchangeRate: Number(json.creditExchangeRate) || DEFAULT_RATES.nairaPerGgg,
      purchasedOrder: json.purchasedOrder || null,
    };
  } catch (err: any) {
    return {
      success: false,
      creditExchangeRate: DEFAULT_RATES.nairaPerGgg,
      error: err?.message || 'Network error loading product',
    };
  }
}

export async function fetchListingDigitalMeta(listingId: string): Promise<{
  success: boolean;
  meta: DigitalListingMetaRecord | null;
  error?: string;
}> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`/api/digital-products/listing-meta/${encodeURIComponent(listingId)}`, {
      headers,
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, meta: null, error: json?.error };
    }
    return { success: true, meta: json.meta || null };
  } catch (err: any) {
    return { success: false, meta: null, error: err?.message };
  }
}

export async function saveListingDigitalMeta(
  listingId: string,
  payload: {
    isDigital: boolean;
    category?: string;
    accessUrl?: string;
    accessInstructions?: string;
  }
): Promise<{
  success: boolean;
  meta?: DigitalListingMetaRecord | null;
  error?: string;
}> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/digital-products/listing-meta/${encodeURIComponent(listingId)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json?.error || 'Failed to save digital product details' };
    }
    return { success: true, meta: json.meta || null };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save digital product details' };
  }
}

export async function deleteListingDigitalMeta(listingId: string): Promise<void> {
  try {
    const headers = await getSupabaseAuthHeaders();
    await fetch(`/api/digital-products/listing-meta/${encodeURIComponent(listingId)}`, {
      method: 'DELETE',
      headers,
    });
  } catch {}
}

export async function redeemDigitalProduct(
  productId: string,
  idempotencyKey?: string
): Promise<{
  success: boolean;
  alreadyOwned?: boolean;
  code?: string;
  order?: DigitalOrderRecord;
  remainingCredits?: number;
  creditCost?: number;
  requiredCredits?: number;
  currentCredits?: number;
  shortfall?: number;
  accessUrl?: string;
  message?: string;
  error?: string;
}> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/digital-products/checkout/redeem', {
      method: 'POST',
      headers,
      body: JSON.stringify({ productId, idempotencyKey }),
    });
    const json = await res.json();
    return {
      ...json,
      success: Boolean(res.ok && json?.success),
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Digital redemption failed',
    };
  }
}

export async function fetchMyPurchasedDigitalProducts(): Promise<{
  success: boolean;
  purchases: PurchasedDigitalProductItem[];
  error?: string;
}> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/digital-products/my-purchases', { headers });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, purchases: [], error: json?.error || 'Could not load purchases' };
    }
    return { success: true, purchases: json.purchases || [] };
  } catch (err: any) {
    return { success: false, purchases: [], error: err?.message || 'Network error loading purchases' };
  }
}

/**
 * Opens an external access URL or performs an authenticated file download
 * for file-backed admin digital products.
 */
export async function openDigitalProductResource(
  accessUrl: string,
  fallbackFileName?: string | null
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = String(accessUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'No resource link available for this purchase.' };
  }

  if (trimmed.startsWith('/api/digital-products/download/')) {
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch(trimmed, { headers });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        return { ok: false, error: errJson?.error || 'Unable to download digital file.' };
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const nameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const fileName = nameMatch?.[1] || fallbackFileName || 'ggd_digital_product';

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Download failed' };
    }
  }

  const safeHttp = normalizeSafeHttpUrl(trimmed);
  if (!safeHttp) {
    return { ok: false, error: 'Invalid resource URL.' };
  }

  window.open(safeHttp, '_blank', 'noopener,noreferrer');
  return { ok: true };
}

// ----------------------------------------------------
// ADMIN DIGITAL PRODUCTS MANAGEMENT API HELPERS
// ----------------------------------------------------

export interface AdminDigitalProductPayload {
  title: string;
  description: string;
  long_description?: string;
  category: string;
  price: number;
  image_url?: string;
  deliveryType: 'link' | 'file';
  accessUrl?: string;
  fileKey?: string | null;
  fileName?: string | null;
  fileMime?: string | null;
  fileSize?: number | null;
  accessInstructions?: string;
  isActive: boolean;
  isFeatured: boolean;
}

export async function fetchAdminDigitalProducts(): Promise<{
  success: boolean;
  products: AdminDigitalProductRecord[];
  categories: string[];
  creditExchangeRate: number;
  error?: string;
}> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/digital-products/admin', { headers });
    const json = await res.json();
    if (!res.ok) {
      return {
        success: false,
        products: [],
        categories: [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES],
        creditExchangeRate: DEFAULT_RATES.nairaPerGgg,
        error: json?.error || 'Failed to load admin digital products',
      };
    }
    return {
      success: true,
      products: json.products || [],
      categories: parseDigitalProductCategories(json.categories),
      creditExchangeRate: Number(json.creditExchangeRate) || DEFAULT_RATES.nairaPerGgg,
    };
  } catch (err: any) {
    return {
      success: false,
      products: [],
      categories: [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES],
      creditExchangeRate: DEFAULT_RATES.nairaPerGgg,
      error: err?.message || 'Network error loading admin digital products',
    };
  }
}

export async function uploadAdminDigitalFile(file: File): Promise<{
  success: boolean;
  fileKey?: string;
  fileName?: string;
  fileMime?: string;
  fileSize?: number;
  error?: string;
}> {
  try {
    if (file.size > 25 * 1024 * 1024) {
      return { success: false, error: 'File size exceeds 25MB limit.' };
    }
    const base64 = await fileToBase64(file);
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/digital-products/admin/upload-file', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileDataBase64: base64,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || 'Failed to upload digital file' };
    }
    return {
      success: true,
      fileKey: json.fileKey,
      fileName: json.fileName,
      fileMime: json.fileMime,
      fileSize: json.fileSize,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'File upload failed' };
  }
}

export async function createAdminDigitalProduct(
  payload: AdminDigitalProductPayload
): Promise<{ success: boolean; product?: AdminDigitalProductRecord; error?: string }> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/digital-products/admin', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || 'Could not create digital product' };
    }
    return { success: true, product: json.product };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error creating product' };
  }
}

export async function updateAdminDigitalProduct(
  id: string,
  payload: Partial<AdminDigitalProductPayload>
): Promise<{ success: boolean; product?: AdminDigitalProductRecord; error?: string }> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/digital-products/admin/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || 'Could not update digital product' };
    }
    return { success: true, product: json.product };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error updating product' };
  }
}

export async function deleteAdminDigitalProduct(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`/api/digital-products/admin/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
      return { success: false, error: json?.error || 'Could not delete digital product' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error deleting product' };
  }
}
