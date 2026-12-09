/**
 * Authoritative Digital Products & Direct Purchases Client Service
 * Connects to /api/digital-products* and /api/admin/digital-products* endpoints.
 * Keeps PDF / Google Drive references private on the backend until purchase entitlement is verified.
 */

import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import {
  DigitalOrderRecord,
  DigitalProductRecord,
  DigitalProductStatus,
  DigitalSalesSummary,
} from '@/lib/digitalProducts';

export type DigitalProduct = DigitalProductRecord;
export type DigitalProductOrder = DigitalOrderRecord;
export type { DigitalProductStatus, DigitalSalesSummary };

export async function fetchDigitalProducts(includeAllAdmin = false): Promise<DigitalProduct[]> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const url = includeAllAdmin ? '/api/admin/digital-products' : '/api/digital-products';
    const res = await fetch(url, { headers });
    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.products)) {
        return data.products;
      }
    }
  } catch (err) {
    console.warn('Could not fetch digital products:', err);
  }
  return [];
}

export async function fetchAdminDigitalCatalogAndSales(): Promise<{
  products: DigitalProduct[];
  salesSummary: DigitalSalesSummary | null;
  orders: DigitalProductOrder[];
}> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const [catRes, salesRes] = await Promise.all([
      fetch('/api/admin/digital-products', { headers }),
      fetch('/api/admin/digital-products/sales', { headers }),
    ]);

    let products: DigitalProduct[] = [];
    let salesSummary: DigitalSalesSummary | null = null;
    let orders: DigitalProductOrder[] = [];

    if (catRes.ok) {
      const catData = await catRes.json();
      if (catData.success && Array.isArray(catData.products)) {
        products = catData.products;
        salesSummary = catData.salesSummary || null;
      }
    }
    if (salesRes.ok) {
      const salesData = await salesRes.json();
      if (salesData.success) {
        if (salesData.summary) salesSummary = salesData.summary;
        if (Array.isArray(salesData.orders)) orders = salesData.orders;
      }
    }
    return { products, salesSummary, orders };
  } catch (err) {
    console.warn('Could not fetch admin digital catalog:', err);
    return { products: [], salesSummary: null, orders: [] };
  }
}

export async function fetchDigitalProductById(id: string): Promise<{
  product: DigitalProduct | null;
  purchasedOrder: DigitalProductOrder | null;
}> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`/api/digital-products/${encodeURIComponent(id)}`, { headers });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.product) {
        return {
          product: data.product,
          purchasedOrder: data.purchasedOrder || null,
        };
      }
    }
  } catch (err) {
    console.warn(`Could not fetch digital product ${id}:`, err);
  }
  return { product: null, purchasedOrder: null };
}

export async function uploadPrivateDigitalPdf(
  fileName: string,
  pdfBytesOrFile: File | Uint8Array
): Promise<{
  success: boolean;
  storage_type?: 'uploaded_pdf';
  file_ref?: string;
  file_name?: string;
  file_size_bytes?: number;
  error?: string;
}> {
  try {
    let bytes: Uint8Array;
    if (pdfBytesOrFile instanceof Uint8Array) {
      bytes = pdfBytesOrFile;
    } else {
      const buf = await pdfBytesOrFile.arrayBuffer();
      bytes = new Uint8Array(buf);
    }

    // Encode Uint8Array safely to base64
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const pdfBase64 = btoa(binary);

    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/digital-products/upload-pdf', {
      method: 'POST',
      headers,
      body: JSON.stringify({ fileName, pdfBase64 }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return {
        success: true,
        storage_type: 'uploaded_pdf',
        file_ref: data.file_ref,
        file_name: data.file_name,
        file_size_bytes: data.file_size_bytes,
      };
    }
    return { success: false, error: data.error || 'Failed to upload PDF' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'PDF upload network error' };
  }
}

export async function saveDigitalProduct(
  productData: Partial<DigitalProduct>,
  _adminEmail?: string,
  _userId?: string
): Promise<{ success: boolean; product?: DigitalProduct; error?: string }> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/digital-products', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...productData }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return { success: true, product: data.product };
    }
    return { success: false, error: data.error || 'Failed to save digital product' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error saving product' };
  }
}

export async function updateDigitalProductStatus(
  id: string,
  status: DigitalProductStatus
): Promise<{ success: boolean; product?: DigitalProduct; error?: string }> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/admin/digital-products/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return { success: true, product: data.product };
    }
    return { success: false, error: data.error || 'Failed to update product status' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Status update failed' };
  }
}

export async function deleteDigitalProduct(
  id: string,
  _adminEmail?: string,
  _userId?: string
): Promise<{ success: boolean; archived?: boolean; message?: string; error?: string }> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/digital-products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return { success: true, archived: Boolean(data.archived), message: data.message };
    }
    return { success: false, error: data.error || 'Failed to delete digital product' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error deleting product' };
  }
}

export async function purchaseDigitalProductWithWallet(
  productId: string,
  userId: string,
  userEmail?: string,
  idempotencyKey?: string
): Promise<{
  success: boolean;
  replayed?: boolean;
  alreadyOwned?: boolean;
  order?: DigitalProductOrder;
  accessUrl?: string;
  downloadUrl?: string;
  accessInstructions?: string;
  newWalletBalance?: number;
  error?: string;
  code?: string;
  requiredBalance?: number;
  currentBalance?: number;
  shortfall?: number;
  walletFundUrl?: string;
}> {
  try {
    const idem = idempotencyKey || `wallet_${productId}_${Date.now()}`;
    const headers = await getSupabaseAuthHeaders({
      'Content-Type': 'application/json',
      'Idempotency-Key': idem,
    });
    const res = await fetch('/api/digital-products/checkout/wallet', {
      method: 'POST',
      headers,
      body: JSON.stringify({ productId, userId, userEmail, idempotencyKey: idem }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return {
        success: true,
        replayed: Boolean(data.replayed),
        alreadyOwned: Boolean(data.alreadyOwned),
        order: data.order,
        accessUrl: data.accessUrl || data.order?.accessUrl,
        downloadUrl: data.downloadUrl || data.order?.downloadUrl,
        accessInstructions: data.accessInstructions,
        newWalletBalance: data.newWalletBalance,
      };
    }
    return {
      success: false,
      code: data.code,
      error: data.error || 'Wallet payment was not successful',
      requiredBalance: data.requiredBalance,
      currentBalance: data.currentBalance,
      shortfall: data.shortfall,
      walletFundUrl: data.walletFundUrl,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error during purchase' };
  }
}

export async function verifyPaystackDigitalPurchase(
  reference: string,
  productId: string,
  userId: string,
  userEmail?: string
): Promise<{
  success: boolean;
  order?: DigitalProductOrder;
  accessUrl?: string;
  downloadUrl?: string;
  accessInstructions?: string;
  error?: string;
}> {
  try {
    const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/digital-products/checkout/paystack/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({ reference, productId, userId, userEmail }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return {
        success: true,
        order: data.order,
        accessUrl: data.accessUrl || data.order?.accessUrl,
        downloadUrl: data.downloadUrl || data.order?.downloadUrl,
        accessInstructions: data.accessInstructions,
      };
    }
    return { success: false, error: data.error || 'Payment verification failed' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error verifying Paystack payment' };
  }
}

export async function fetchMyPurchasedDigitalProducts(userId: string): Promise<DigitalProductOrder[]> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`/api/digital-products/my-purchases?userId=${encodeURIComponent(userId)}`, { headers });
    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.purchases)) {
        return data.purchases;
      }
    }
  } catch (err) {
    console.warn('Could not fetch user purchases:', err);
  }
  return [];
}
