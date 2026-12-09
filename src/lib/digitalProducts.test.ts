import { describe, it, expect } from 'vitest';
import {
  calculateDigitalSalesSummary,
  extractGoogleDriveFileId,
  filterAndSortDigitalProducts,
  formatNaira,
  normalizeProductStatus,
  resolveEntitledFileForOrder,
  sanitizeOrderForBuyer,
  sanitizePdfFilename,
  sanitizePublicDigitalProduct,
  type DigitalOrderRecord,
  type DigitalProductRecord,
} from './digitalProducts';
import { buildPlaybookPdfBytes } from './pdfGenerator';

const makeProduct = (overrides: Partial<DigitalProductRecord> = {}): DigitalProductRecord => ({
  id: 'dp_test_1',
  title: 'Test Business Playbook',
  description: 'A detailed growth playbook.',
  whats_included: ['Checklist', 'Templates'],
  category: 'Business Playbooks',
  tags: ['growth', 'nigeria'],
  price: 7500,
  image_url: 'https://example.com/cover.jpg',
  storage_type: 'uploaded_pdf',
  digital_access_url: 'private://secret-file-v1.pdf',
  file_name: 'secret-file-v1.pdf',
  file_size_bytes: 1024,
  file_version: 1,
  file_history: [
    {
      version: 1,
      storage_type: 'uploaded_pdf',
      file_ref: 'private://secret-file-v1.pdf',
      file_name: 'secret-file-v1.pdf',
      file_size_bytes: 1024,
      updated_at: '2026-12-01T00:00:00.000Z',
    },
  ],
  payment_methods: 'both',
  status: 'published',
  is_active: true,
  is_featured: false,
  is_digital: true,
  sort_order: 1,
  created_at: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

describe('Digital Products Domain Helpers', () => {
  it('normalizes draft, published, unpublished, and archived statuses cleanly', () => {
    expect(normalizeProductStatus('draft')).toBe('draft');
    expect(normalizeProductStatus('PUBLISHED')).toBe('published');
    expect(normalizeProductStatus('unpublished')).toBe('unpublished');
    expect(normalizeProductStatus('archived')).toBe('archived');
    expect(normalizeProductStatus(undefined, false)).toBe('unpublished');
    expect(normalizeProductStatus(undefined, true)).toBe('published');
  });

  it('extracts Google Drive file IDs from URLs and bare IDs safely', () => {
    expect(
      extractGoogleDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view?usp=sharing')
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz123456');
    expect(
      extractGoogleDriveFileId('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456')
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz123456');
    expect(extractGoogleDriveFileId('1AbCdEfGhIjKlMnOpQrStUvWxYz123456')).toBe(
      '1AbCdEfGhIjKlMnOpQrStUvWxYz123456'
    );
    expect(extractGoogleDriveFileId('not a url')).toBeNull();
  });

  it('strips private file URLs, Google Drive links, and file_history from public product payloads', () => {
    const prod = makeProduct({
      storage_type: 'google_drive',
      digital_access_url: 'https://drive.google.com/file/d/1SecretDriveFileId9876543210/view',
    });

    const sanitized = sanitizePublicDigitalProduct(prod);
    expect(sanitized.digital_access_url).toBeUndefined();
    expect(sanitized.file_history).toBeUndefined();
    expect(sanitized.has_file).toBe(true);
    expect(JSON.stringify(sanitized)).not.toContain('1SecretDriveFileId9876543210');
    expect(JSON.stringify(sanitized)).not.toContain('drive.google.com');
  });

  it('strips internal entitledFileRef when serializing orders for buyers', () => {
    const order: DigitalOrderRecord = {
      orderId: 'ord_1',
      productId: 'dp_1',
      productTitle: 'Playbook',
      amount: 5000,
      paymentMethod: 'wallet',
      userId: 'user_1',
      userEmail: 'buyer@example.com',
      purchasedAt: '2026-12-01T10:00:00.000Z',
      entitledFileVersion: 1,
      entitledStorageType: 'google_drive',
      entitledFileRef: 'https://drive.google.com/file/d/1PrivateDriveId0000000000/view',
      status: 'completed',
      accessUrl: '/api/digital-products/files/ord_1/access?token=abc',
    };

    const buyerSafe = sanitizeOrderForBuyer(order);
    expect(buyerSafe.entitledFileRef).toBeUndefined();
    expect(JSON.stringify(buyerSafe)).not.toContain('1PrivateDriveId0000000000');
  });

  it('filters out draft, unpublished, and archived products on the storefront and sorts accurately', () => {
    const items = [
      makeProduct({ id: 'pub_low', title: 'Starter', price: 2500, status: 'published', category: 'Sales & Closing', created_at: '2026-12-01T00:00:00Z' }),
      makeProduct({ id: 'pub_high', title: 'Mastery', price: 15000, status: 'published', category: 'Business Playbooks', created_at: '2026-12-02T00:00:00Z', is_featured: true }),
      makeProduct({ id: 'draft_item', title: 'Draft Playbook', price: 1000, status: 'draft', is_active: false }),
      makeProduct({ id: 'unpub_item', title: 'Unpublished Playbook', price: 1000, status: 'unpublished', is_active: false }),
      makeProduct({ id: 'arch_item', title: 'Archived Playbook', price: 1000, status: 'archived', is_active: false }),
    ];

    const published = filterAndSortDigitalProducts(items, { publishedOnly: true, sort: 'price_asc' });
    expect(published.map((p) => p.id)).toEqual(['pub_low', 'pub_high']);

    const byPriceDesc = filterAndSortDigitalProducts(items, { publishedOnly: true, sort: 'price_desc' });
    expect(byPriceDesc.map((p) => p.id)).toEqual(['pub_high', 'pub_low']);

    const byCategory = filterAndSortDigitalProducts(items, {
      publishedOnly: true,
      category: 'Sales & Closing',
    });
    expect(byCategory.map((p) => p.id)).toEqual(['pub_low']);

    const bySearch = filterAndSortDigitalProducts(items, {
      publishedOnly: true,
      search: 'mastery',
    });
    expect(bySearch.map((p) => p.id)).toEqual(['pub_high']);
  });

  it('computes revenue and sales counts from strictly completed orders only', () => {
    const products = [
      makeProduct({ id: 'p1', status: 'published' }),
      makeProduct({ id: 'p2', status: 'draft' }),
    ];
    const orders: DigitalOrderRecord[] = [
      {
        orderId: 'o1', productId: 'p1', productTitle: 'Playbook A', amount: 5000,
        paymentMethod: 'wallet', userId: 'u1', userEmail: 'a@b.com',
        purchasedAt: '2026-12-01T00:00:00Z', entitledFileVersion: 1,
        entitledStorageType: 'uploaded_pdf', status: 'completed',
      },
      {
        orderId: 'o2', productId: 'p1', productTitle: 'Playbook A', amount: 5000,
        paymentMethod: 'paystack', userId: 'u2', userEmail: 'b@b.com',
        purchasedAt: '2026-12-01T01:00:00Z', entitledFileVersion: 1,
        entitledStorageType: 'uploaded_pdf', status: 'completed',
      },
      {
        orderId: 'o3', productId: 'p1', productTitle: 'Playbook A', amount: 5000,
        paymentMethod: 'paystack', userId: 'u3', userEmail: 'c@b.com',
        purchasedAt: '2026-12-01T02:00:00Z', entitledFileVersion: 1,
        entitledStorageType: 'uploaded_pdf', status: 'failed',
      },
      {
        orderId: 'o4', productId: 'p2', productTitle: 'Playbook B', amount: 12000,
        paymentMethod: 'wallet', userId: 'u4', userEmail: 'd@b.com',
        purchasedAt: '2026-12-01T03:00:00Z', entitledFileVersion: 1,
        entitledStorageType: 'uploaded_pdf', status: 'pending',
      },
      {
        orderId: 'o5', productId: 'p1', productTitle: 'Playbook A', amount: 5000,
        paymentMethod: 'wallet', userId: 'u5', userEmail: 'e@b.com',
        purchasedAt: '2026-12-01T04:00:00Z', entitledFileVersion: 1,
        entitledStorageType: 'uploaded_pdf', status: 'refunded',
      },
    ];

    const summary = calculateDigitalSalesSummary(products, orders);
    expect(summary.totalPublishedProducts).toBe(1);
    expect(summary.totalCatalogProducts).toBe(2);
    expect(summary.confirmedOrdersCount).toBe(2);
    expect(summary.totalConfirmedRevenueNaira).toBe(10000);
    expect(summary.walletOrdersCount).toBe(1);
    expect(summary.paystackOrdersCount).toBe(1);
    expect(summary.bestSellingPlaybooks[0]).toEqual({
      productId: 'p1',
      productTitle: 'Playbook A',
      salesCount: 2,
      revenueNaira: 10000,
    });
  });

  it('preserves buyer entitlement to original file revision after admin replaces product PDF', () => {
    const updatedProduct = makeProduct({
      id: 'dp_1',
      file_version: 2,
      digital_access_url: 'private://updated-v2.pdf',
      file_name: 'updated-v2.pdf',
      file_history: [
        {
          version: 1,
          storage_type: 'uploaded_pdf',
          file_ref: 'private://original-v1.pdf',
          file_name: 'original-v1.pdf',
          file_size_bytes: 2048,
          updated_at: '2026-12-01T00:00:00Z',
        },
        {
          version: 2,
          storage_type: 'uploaded_pdf',
          file_ref: 'private://updated-v2.pdf',
          file_name: 'updated-v2.pdf',
          file_size_bytes: 4096,
          updated_at: '2026-12-02T00:00:00Z',
        },
      ],
    });

    const olderOrderWithSnapshot: DigitalOrderRecord = {
      orderId: 'ord_old',
      productId: 'dp_1',
      productTitle: 'Test Playbook',
      amount: 7500,
      paymentMethod: 'wallet',
      userId: 'buyer_1',
      userEmail: 'buyer@example.com',
      purchasedAt: '2026-12-01T00:00:00Z',
      entitledFileVersion: 1,
      entitledStorageType: 'uploaded_pdf',
      entitledFileRef: 'private://original-v1.pdf',
      entitledFileName: 'original-v1.pdf',
      status: 'completed',
    };

    const resolved = resolveEntitledFileForOrder(olderOrderWithSnapshot, updatedProduct);
    expect(resolved?.fileRef).toBe('private://original-v1.pdf');
    expect(resolved?.version).toBe(1);

    const pendingOrder: DigitalOrderRecord = { ...olderOrderWithSnapshot, status: 'pending' };
    expect(resolveEntitledFileForOrder(pendingOrder, updatedProduct)).toBeNull();
  });

  it('formats Naira and sanitizes filenames cleanly', () => {
    expect(formatNaira(7500)).toBe('₦7,500');
    expect(sanitizePdfFilename('My Playbook / Guide.pdf')).toBe('My-Playbook-Guide');
  });

  it('generates valid multi-page binary %PDF-1.4 files for AI playbooks', () => {
    const longChapter = Array.from({ length: 70 }, (_, i) => `Paragraph line ${i + 1}: Nigerian SME WhatsApp funnel execution notes and ad copy strategy.`).join('\n');
    const bytes = buildPlaybookPdfBytes({
      title: 'Naija Ad Scaling Playbook',
      authorName: 'GGD Official',
      category: 'Business Playbooks',
      description: 'Actionable paid traffic guide.',
      content: `# Chapter 1\n\n${longChapter}`,
    });

    const ascii = Buffer.from(bytes).toString('latin1');
    expect(ascii.startsWith('%PDF-1.4')).toBe(true);
    expect(ascii.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(ascii).toContain('/Type /Catalog');
    expect(ascii).toContain('/Count 2'); // Confirms multi-page pagination
    expect(ascii).toContain('Naija Ad Scaling Playbook');
  });
});
