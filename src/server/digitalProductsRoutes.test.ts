import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DigitalRouteAuthResult, registerDigitalProductsRoutes } from './digitalProductsRoutes.ts';

const TEST_TOKENS: Record<
  string,
  { ok: boolean; isAdmin: boolean; userId: string; email: string }
> = {
  'admin-token': {
    ok: true,
    isAdmin: true,
    userId: 'admin_user_1',
    email: 'admin@ggdadnetwork.com',
  },
  'seller1-token': {
    ok: true,
    isAdmin: false,
    userId: 'seller_user_1',
    email: 'seller1@example.com',
  },
  'buyer1-token': {
    ok: true,
    isAdmin: false,
    userId: 'buyer_user_1',
    email: 'buyer1@example.com',
  },
  'buyer2-token': {
    ok: true,
    isAdmin: false,
    userId: 'buyer_user_2',
    email: 'buyer2@example.com',
  },
};

describe('Digital Products Admin + Business Catalog & Redeem Hub API Tests', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let profilesCredits: Record<string, { user_id: string; credits: number; email: string }>;
  let listingsDb: any[];
  let businessProfilesDb: any[];
  let appSettingsDb: Record<string, string>;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ggd-digital-mvp-test-'));
    process.env.DIGITAL_PRODUCTS_DATA_DIR = tmpDir;

    profilesCredits = {
      buyer_user_1: { user_id: 'buyer_user_1', credits: 25000, email: 'buyer1@example.com' },
      buyer_user_2: { user_id: 'buyer_user_2', credits: 100, email: 'buyer2@example.com' },
    };

    businessProfilesDb = [
      {
        id: 'biz_1',
        user_id: 'seller_user_1',
        business_name: 'Kano Tech Studio',
        logo_url: 'https://example.com/logo.png',
        is_verified: true,
      },
    ];

    listingsDb = [
      {
        id: 'lst_digital_active',
        business_profile_id: 'biz_1',
        user_id: 'seller_user_1',
        title: 'WhatsApp Automation Toolkit',
        description: 'Automated workflow scripts and templates',
        long_description: 'Full documentation and starter templates.',
        price: 4800,
        image_url: 'https://example.com/toolkit.png',
        is_active: true,
        is_featured: true,
        listing_type: 'product',
        created_at: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 'lst_digital_draft',
        business_profile_id: 'biz_1',
        user_id: 'seller_user_1',
        title: 'Unpublished Draft Course',
        description: 'Hidden while draft',
        price: 2400,
        image_url: 'https://example.com/draft.png',
        is_active: false,
        is_featured: false,
        listing_type: 'product',
        created_at: '2026-12-02T10:00:00.000Z',
      },
      {
        id: 'lst_physical_product',
        business_profile_id: 'biz_1',
        user_id: 'seller_user_1',
        title: 'Leather Handbag',
        description: 'Physical leather handbag',
        price: 18000,
        image_url: 'https://example.com/bag.png',
        is_active: true,
        is_featured: false,
        listing_type: 'product',
        created_at: '2026-12-03T10:00:00.000Z',
      },
    ];

    appSettingsDb = {
      credit_exchange_rate: '0.48',
      digital_product_categories: JSON.stringify([
        'Business Playbooks',
        'Software',
        'Mobile Applications',
        'Templates',
        'Marketing Tools',
        'Digital Resources',
        'Learning Materials',
        'Custom SaaS Kits',
      ]),
    };

    const mockFetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const parsed = new URL(url);

      if (url.includes('/rest/v1/app_settings')) {
        const keyParam = decodeURIComponent((parsed.searchParams.get('key') || '').replace(/^eq\./, ''));
        if (keyParam && appSettingsDb[keyParam] !== undefined) {
          return new Response(JSON.stringify([{ key: keyParam, value: appSettingsDb[keyParam] }]), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }

      if (url.includes('/rest/v1/business_listings')) {
        const idEq = parsed.searchParams.get('id');
        const activeEq = parsed.searchParams.get('is_active');
        let rows = [...listingsDb];
        if (idEq?.startsWith('eq.')) {
          const targetId = decodeURIComponent(idEq.slice(3));
          rows = rows.filter((r) => r.id === targetId);
        } else if (idEq?.startsWith('in.(')) {
          const inner = decodeURIComponent(idEq.slice(4, -1));
          const ids = inner.split(',').map((s) => s.replace(/^"|"$/g, '').trim());
          rows = rows.filter((r) => ids.includes(r.id));
        }
        if (activeEq === 'eq.true') {
          rows = rows.filter((r) => r.is_active === true);
        }
        return new Response(JSON.stringify(rows), { status: 200 });
      }

      if (url.includes('/rest/v1/business_profiles')) {
        return new Response(JSON.stringify(businessProfilesDb), { status: 200 });
      }

      if (url.includes('/rest/v1/profiles')) {
        const userId = decodeURIComponent((parsed.searchParams.get('user_id') || '').replace(/^eq\./, ''));
        const prof = profilesCredits[userId];
        if (!prof) return new Response(JSON.stringify([]), { status: 200 });

        if (init?.method === 'PATCH') {
          const expectedCredits = Number((parsed.searchParams.get('credits') || '').replace(/^eq\./, ''));
          if (prof.credits !== expectedCredits) {
            return new Response(JSON.stringify([]), { status: 200 });
          }
          const body = JSON.parse(String(init.body || '{}'));
          profilesCredits[userId] = { ...prof, credits: Number(body.credits) };
          return new Response(JSON.stringify([profilesCredits[userId]]), { status: 200 });
        }

        return new Response(JSON.stringify([prof]), { status: 200 });
      }

      return new Response(JSON.stringify([]), { status: 200 });
    };

    const app = express();
    app.use(express.json({ limit: '5mb' }));

    const verifyToken = async (req: express.Request): Promise<DigitalRouteAuthResult> => {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      const found = TEST_TOKENS[token];
      if (!found) {
        return { ok: false, status: 401, error: 'Unauthorized' };
      }
      return { ...found, status: 200, token };
    };

    registerDigitalProductsRoutes(app, {
      verifyServerUserToken: verifyToken,
      verifyServerAdminToken: async (req) => {
        const res = await verifyToken(req);
        if (!res.ok) return res;
        if (!res.isAdmin) return { ok: false, status: 403, error: 'Forbidden' };
        return res;
      },
      getServerSupabaseConfig: () => ({
        url: 'https://mock-supabase.local',
        key: 'mock-anon-key',
      }),
      fetchImpl: mockFetch,
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    for (const f of ['.digital_listing_meta.json', '.digital_products_orders.json', '.digital_admin_products.json']) {
      const target = path.join(tmpDir, f);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    const filesDir = path.join(tmpDir, 'digital_files');
    if (fs.existsSync(filesDir)) {
      fs.rmSync(filesDir, { recursive: true, force: true });
    }
    profilesCredits.buyer_user_1.credits = 25000;
    profilesCredits.buyer_user_2.credits = 100;
  });

  it('loads dynamic categories from app_settings', async () => {
    const res = await fetch(`${baseUrl}/api/digital-products/categories`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.ok(json.categories.includes('Custom SaaS Kits'));
    assert.ok(json.categories.includes('Software'));
  });

  it('enforces listing ownership and safe access URLs on digital metadata', async () => {
    const anonRes = await fetch(`${baseUrl}/api/digital-products/listing-meta/lst_digital_active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDigital: true, category: 'Software', accessUrl: 'https://example.com/app' }),
    });
    assert.equal(anonRes.status, 401);

    // Buyer cannot attach digital access links to Seller 1's listing
    const nonOwnerRes = await fetch(`${baseUrl}/api/digital-products/listing-meta/lst_digital_active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer buyer1-token' },
      body: JSON.stringify({ isDigital: true, category: 'Software', accessUrl: 'https://example.com/app' }),
    });
    assert.equal(nonOwnerRes.status, 403);

    // Rejects javascript: XSS links
    const unsafeUrlRes = await fetch(`${baseUrl}/api/digital-products/listing-meta/lst_digital_active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller1-token' },
      body: JSON.stringify({ isDigital: true, category: 'Software', accessUrl: 'javascript:alert(1)' }),
    });
    assert.equal(unsafeUrlRes.status, 400);

    // Owner saves valid digital classification for active and draft listings
    const okRes = await fetch(`${baseUrl}/api/digital-products/listing-meta/lst_digital_active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller1-token' },
      body: JSON.stringify({
        isDigital: true,
        category: 'Marketing Tools',
        accessUrl: 'https://vault.example.com/whatsapp-kit',
      }),
    });
    assert.equal(okRes.status, 200);

    const draftMetaRes = await fetch(`${baseUrl}/api/digital-products/listing-meta/lst_digital_draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller1-token' },
      body: JSON.stringify({
        isDigital: true,
        category: 'Learning Materials',
        accessUrl: 'https://vault.example.com/draft-course',
      }),
    });
    assert.equal(draftMetaRes.status, 200);

    // Non-owner cannot view owner metadata directly
    const thiefMetaGet = await fetch(`${baseUrl}/api/digital-products/listing-meta/lst_digital_active`, {
      headers: { Authorization: 'Bearer buyer1-token' },
    });
    assert.equal(thiefMetaGet.status, 403);

    // Public catalog includes active digital item ONLY (excludes draft & non-digital physical listing) and strips access URL
    const catalogRes = await fetch(`${baseUrl}/api/digital-products`);
    assert.equal(catalogRes.status, 200);
    const catalogJson = await catalogRes.json();
    assert.equal(catalogJson.products.length, 1);
    assert.equal(catalogJson.products[0].id, 'lst_digital_active');
    assert.equal(catalogJson.products[0].credit_cost, 10000); // ₦4,800 / 0.48
    assert.equal(catalogJson.products[0].digital_access_url, undefined);
    assert.equal(JSON.stringify(catalogJson).includes('vault.example.com'), false);
  });

  it('redeems digital product using existing Redeem Hub credits once, blocks insufficient credits, and persists buyer access', async () => {
    await fetch(`${baseUrl}/api/digital-products/listing-meta/lst_digital_active`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller1-token' },
      body: JSON.stringify({
        isDigital: true,
        category: 'Marketing Tools',
        accessUrl: 'https://vault.example.com/whatsapp-kit',
      }),
    });

    // Insufficient credits blocked cleanly
    const poorRes = await fetch(`${baseUrl}/api/digital-products/checkout/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer buyer2-token' },
      body: JSON.stringify({ productId: 'lst_digital_active', idempotencyKey: 'poor_1' }),
    });
    assert.equal(poorRes.status, 400);
    const poorJson = await poorRes.json();
    assert.equal(poorJson.code, 'INSUFFICIENT_CREDITS');
    assert.equal(profilesCredits.buyer_user_2.credits, 100);

    // Concurrent checkout with buyer1 deducts 10,000 credits ONLY ONCE
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/digital-products/checkout/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer buyer1-token' },
        body: JSON.stringify({ productId: 'lst_digital_active', idempotencyKey: 'k_1' }),
      }),
      fetch(`${baseUrl}/api/digital-products/checkout/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer buyer1-token' },
        body: JSON.stringify({ productId: 'lst_digital_active', idempotencyKey: 'k_2' }),
      }),
    ]);

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    const j1 = await r1.json();
    const j2 = await r2.json();
    assert.equal(j1.accessUrl, 'https://vault.example.com/whatsapp-kit');
    assert.equal(j2.accessUrl, 'https://vault.example.com/whatsapp-kit');
    assert.equal(profilesCredits.buyer_user_1.credits, 15000); // 25000 - 10000 once

    // Buyer keeps persistent access across reloads in my-purchases and product detail
    const myRes = await fetch(`${baseUrl}/api/digital-products/my-purchases`, {
      headers: { Authorization: 'Bearer buyer1-token' },
    });
    assert.equal(myRes.status, 200);
    const myJson = await myRes.json();
    assert.equal(myJson.purchases.length, 1);
    assert.equal(myJson.purchases[0].accessUrl, 'https://vault.example.com/whatsapp-kit');

    const buyerDetailRes = await fetch(`${baseUrl}/api/digital-products/lst_digital_active`, {
      headers: { Authorization: 'Bearer buyer1-token' },
    });
    const buyerDetailJson = await buyerDetailRes.json();
    assert.equal(buyerDetailJson.purchasedOrder.accessUrl, 'https://vault.example.com/whatsapp-kit');

    // Buyer 2 (not purchased) does NOT get purchasedOrder or access link on detail page
    const otherDetailRes = await fetch(`${baseUrl}/api/digital-products/lst_digital_active`, {
      headers: { Authorization: 'Bearer buyer2-token' },
    });
    const otherDetailJson = await otherDetailRes.json();
    assert.equal(otherDetailJson.purchasedOrder, null);
    assert.equal(JSON.stringify(otherDetailJson).includes('vault.example.com'), false);
  });

  it('allows authorized admins to publish link & file digital products, blocks non-admins, and lets buyers purchase and download persistently', async () => {
    // Non-admin blocked from admin routes
    const forbidGet = await fetch(`${baseUrl}/api/digital-products/admin`, {
      headers: { Authorization: 'Bearer buyer1-token' },
    });
    assert.equal(forbidGet.status, 403);

    const forbidPost = await fetch(`${baseUrl}/api/digital-products/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer seller1-token' },
      body: JSON.stringify({
        title: 'Fake Admin Item',
        description: 'Should fail',
        price: 1000,
        category: 'Software',
        deliveryType: 'link',
        accessUrl: 'https://example.com/fake',
      }),
    });
    assert.equal(forbidPost.status, 403);

    // Admin uploads a real private digital PDF/text file
    const sampleText = 'GGD Official Growth Playbook 2026 - Secret Guide';
    const uploadRes = await fetch(`${baseUrl}/api/digital-products/admin/upload-file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        fileName: 'ggd-playbook.txt',
        mimeType: 'text/plain',
        fileDataBase64: `data:text/plain;base64,${Buffer.from(sampleText, 'utf8').toString('base64')}`,
      }),
    });
    assert.equal(uploadRes.status, 200);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.success, true);
    assert.ok(uploadJson.fileKey);

    // Admin publishes file-backed digital product (₦2,400 = 5,000 credits at 0.48)
    const createFileProdRes = await fetch(`${baseUrl}/api/digital-products/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        title: 'Official GGD Playbook',
        description: 'Official downloadable growth playbook',
        category: 'Business Playbooks',
        price: 2400,
        image_url: 'https://example.com/playbook-cover.png',
        deliveryType: 'file',
        fileKey: uploadJson.fileKey,
        fileName: uploadJson.fileName,
        fileMime: uploadJson.fileMime,
        fileSize: uploadJson.fileSize,
        isActive: true,
        isFeatured: true,
      }),
    });
    assert.equal(createFileProdRes.status, 201);
    const createdFileProd = (await createFileProdRes.json()).product;

    // Admin also saves a Draft link-backed product (should NOT appear in public store yet)
    const draftRes = await fetch(`${baseUrl}/api/digital-products/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        title: 'Draft Admin Software',
        description: 'Not live yet',
        category: 'Software',
        price: 960,
        deliveryType: 'link',
        accessUrl: 'https://secret.example.com/admin-software',
        isActive: false,
      }),
    });
    assert.equal(draftRes.status, 201);

    // Public catalog includes ONLY the published admin product (strips download URL before purchase)
    const catalogRes = await fetch(`${baseUrl}/api/digital-products`);
    assert.equal(catalogRes.status, 200);
    const catalogJson = await catalogRes.json();
    assert.equal(catalogJson.products.length, 1);
    assert.equal(catalogJson.products[0].id, createdFileProd.id);
    assert.equal(catalogJson.products[0].source, 'admin');
    assert.equal(catalogJson.products[0].credit_cost, 5000);
    assert.equal(catalogJson.products[0].digital_access_url, undefined);

    // Unpurchased buyer2 cannot download the protected file
    const forbiddenDownload = await fetch(`${baseUrl}/api/digital-products/download/${createdFileProd.id}`, {
      headers: { Authorization: 'Bearer buyer2-token' },
    });
    assert.equal(forbiddenDownload.status, 403);

    // Buyer1 purchases the admin-created product using Redeem Hub credits
    const buyRes = await fetch(`${baseUrl}/api/digital-products/checkout/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer buyer1-token' },
      body: JSON.stringify({ productId: createdFileProd.id, idempotencyKey: 'admin_buy_1' }),
    });
    assert.equal(buyRes.status, 200);
    const buyJson = await buyRes.json();
    assert.equal(buyJson.success, true);
    assert.equal(buyJson.accessUrl, `/api/digital-products/download/${createdFileProd.id}`);
    assert.equal(profilesCredits.buyer_user_1.credits, 20000); // 25000 - 5000

    // Buyer1 keeps permanent access in My Purchases and can download the file
    const myRes = await fetch(`${baseUrl}/api/digital-products/my-purchases`, {
      headers: { Authorization: 'Bearer buyer1-token' },
    });
    assert.equal(myRes.status, 200);
    const myJson = await myRes.json();
    assert.equal(myJson.purchases.length, 1);
    assert.equal(myJson.purchases[0].productId, createdFileProd.id);
    assert.equal(myJson.purchases[0].fileName, 'ggd-playbook.txt');

    const dlRes = await fetch(`${baseUrl}/api/digital-products/download/${createdFileProd.id}`, {
      headers: { Authorization: 'Bearer buyer1-token' },
    });
    assert.equal(dlRes.status, 200);
    const dlBody = await dlRes.text();
    assert.equal(dlBody, sampleText);
  });

  it('removes Digital Products from MarketingAppsMarketplace UI completely', () => {
    const marketplacePath = path.resolve(process.cwd(), 'src/components/MarketingAppsMarketplace.tsx');
    const code = fs.readFileSync(marketplacePath, 'utf8');
    assert.equal(code.includes('DigitalProductsStorefront'), false);
    assert.equal(code.includes('digital_products'), false);
    assert.equal(code.includes('DigitalProductCheckoutModal'), false);
  });
});
