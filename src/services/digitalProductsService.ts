import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import {
  DEFAULT_DIGITAL_PRODUCT_CATEGORIES,
  DigitalListingMetaRecord,
  DigitalOrderRecord,
  DigitalProductRecord,
  parseDigitalProductCategories,
} from '@/lib/digitalProducts';
import { DEFAULT_RATES } from '@/utils/conversionRates';
import { supabase } from '@/integrations/supabase/client';

export interface PublicDigitalCatalogResponse {
  success: boolean;
  products: DigitalProductRecord[];
  categories: string[];
  creditExchangeRate: number;
  error?: string;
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
  purchasedOrder?: ReturnType<typeof Object> & Partial<DigitalOrderRecord> | null;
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
  purchases: Array<{
    orderId: string;
    productId: string;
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
    accessInstructions?: string;
  }>;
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
