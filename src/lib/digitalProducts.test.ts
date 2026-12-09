import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DIGITAL_PRODUCT_CATEGORIES,
  calculateRedeemCreditsCost,
  filterAndSortDigitalProducts,
  formatCreditsCost,
  formatNaira,
  isValidDigitalAccessUrl,
  normalizeProductStatus,
  normalizeSafeHttpUrl,
  parseDigitalProductCategories,
  sanitizeOrderForBuyer,
  sanitizePdfFilename,
  sanitizePublicDigitalProduct,
  type DigitalOrderRecord,
  type DigitalProductRecord,
} from './digitalProducts';
import { buildPlaybookPdfBytes } from './pdfGenerator';

const makeProduct = (overrides: Partial<DigitalProductRecord> = {}): DigitalProductRecord => ({
  id: 'lst_test_1',
  title: 'Test Business Playbook',
  description: 'A detailed growth playbook.',
  category: 'Business Playbooks',
  tags: ['growth', 'nigeria'],
  price: 4800,
  credit_cost: 10000,
  image_url: 'https://example.com/cover.jpg',
  digital_access_url: 'https://vault.example.com/private-secret-link',
  is_active: true,
  is_featured: false,
  is_digital: true,
  seller_name: 'Kano Growth Studio',
  created_at: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

describe('Digital Products Domain Helpers', () => {
  it('validates safe HTTP/HTTPS access URLs and rejects unsafe schemes', () => {
    expect(normalizeSafeHttpUrl('https://notion.so/ggd/playbook')).toBe('https://notion.so/ggd/playbook');
    expect(normalizeSafeHttpUrl('  http://example.com/toolkit  ')).toBe('http://example.com/toolkit');
    expect(isValidDigitalAccessUrl('javascript:alert(1)')).toBe(false);
    expect(isValidDigitalAccessUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isValidDigitalAccessUrl('not-a-valid-url')).toBe(false);
    expect(isValidDigitalAccessUrl('')).toBe(false);
  });

  it('parses dynamic categories from JSON or CSV and falls back to the 7 defaults', () => {
    expect(DEFAULT_DIGITAL_PRODUCT_CATEGORIES).toEqual([
      'Business Playbooks',
      'Software',
      'Mobile Applications',
      'Templates',
      'Marketing Tools',
      'Digital Resources',
      'Learning Materials',
    ]);

    expect(parseDigitalProductCategories(JSON.stringify(['Software', 'Templates', 'software', 'Design Kits']))).toEqual([
      'Software',
      'Templates',
      'Design Kits',
    ]);
    expect(parseDigitalProductCategories('Templates, Learning Materials')).toEqual([
      'Templates',
      'Learning Materials',
    ]);
    expect(parseDigitalProductCategories('')).toEqual([...DEFAULT_DIGITAL_PRODUCT_CATEGORIES]);
    expect(parseDigitalProductCategories('invalid json [')).toEqual(['invalid json [']);
  });

  it('converts Naira prices to Redeem Hub credits accurately', () => {
    expect(calculateRedeemCreditsCost(0, 0.48)).toBe(0);
    expect(calculateRedeemCreditsCost(-500, 0.48)).toBe(0);
    expect(calculateRedeemCreditsCost(480, 0.48)).toBe(1000);
    expect(calculateRedeemCreditsCost(500, 0.48)).toBe(1042);
    expect(formatNaira(4800)).toBe('₦4,800');
    expect(formatNaira(0)).toBe('Free');
    expect(formatCreditsCost(1000)).toBe('1,000 Credits');
  });

  it('strips private digital_access_url from public catalog payloads', () => {
    const prod = makeProduct({
      digital_access_url: 'https://secret.example.com/token-access-999',
    });

    const sanitized = sanitizePublicDigitalProduct(prod);
    expect((sanitized as any).digital_access_url).toBeUndefined();
    expect(JSON.stringify(sanitized)).not.toContain('secret.example.com');
    expect(sanitized.is_digital).toBe(true);
    expect(sanitized.is_active).toBe(true);
  });

  it('serializes safe accessUrl only on buyer order records', () => {
    const order: DigitalOrderRecord = {
      orderId: 'ord_1',
      productId: 'lst_1',
      productTitle: 'Software License',
      amount: 4800,
      creditCost: 10000,
      paymentMethod: 'redeem_credits',
      paymentReference: 'REDEEM-ord_1',
      userId: 'buyer_1',
      purchasedAt: '2026-12-01T10:00:00.000Z',
      completedAt: '2026-12-01T10:00:00.000Z',
      digitalAccessUrl: 'https://downloads.example.com/access',
      status: 'completed',
    };

    const buyerSafe = sanitizeOrderForBuyer(order);
    expect(buyerSafe.accessUrl).toBe('https://downloads.example.com/access');
    expect((buyerSafe as any).digitalAccessUrl).toBeUndefined();
  });

  it('filters inactive or non-digital listings and sorts correctly', () => {
    const items = [
      makeProduct({ id: 'pub_low', title: 'Templates Pack', price: 2500, category: 'Templates', created_at: '2026-12-01T00:00:00Z' }),
      makeProduct({ id: 'pub_high', title: 'SaaS App', price: 15000, category: 'Software', created_at: '2026-12-02T00:00:00Z', is_featured: true }),
      makeProduct({ id: 'draft_item', title: 'Draft Playbook', price: 1000, is_active: false }),
      makeProduct({ id: 'physical_item', title: 'Physical Shoe', price: 1000, is_digital: false }),
    ];

    const filtered = filterAndSortDigitalProducts(items, { sort: 'price_asc' });
    expect(filtered.map((p) => p.id)).toEqual(['pub_low', 'pub_high']);

    const byCat = filterAndSortDigitalProducts(items, { category: 'Software' });
    expect(byCat.map((p) => p.id)).toEqual(['pub_high']);
  });

  it('normalizes status & filenames and generates real PDF bytes for local EbookExport', () => {
    expect(normalizeProductStatus('draft')).toBe('draft');
    expect(normalizeProductStatus(undefined, false)).toBe('draft');
    expect(sanitizePdfFilename('Growth Playbook!@#')).toBe('Growth_Playbook');
    const bytes = buildPlaybookPdfBytes({ title: 'GGD Playbook', content: 'Chapter 1\nBuild fast.' });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  });
});
