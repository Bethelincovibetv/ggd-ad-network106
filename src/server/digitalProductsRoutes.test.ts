import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  registerDigitalProductsRoutes,
  resetDigitalProductsCacheForTests,
} from './digitalProductsRoutes.ts';
import { buildPlaybookPdfBytes } from '../lib/pdfGenerator.ts';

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

describe('Digital Products Store API Security & End-to-End Flow', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let walletBalances: Record<string, { balance: number; total_spent: number }>;
  const processedPaystackRefs = new Set<string>();
  const originalFetch = globalThis.fetch;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ggd-digital-test-'));
    process.env.DIGITAL_PRODUCTS_DATA_DIR = tmpDir;
    process.env.DIGITAL_PRODUCTS_SIGNING_SECRET = 'test-signing-secret-xyz';

    walletBalances = {
      buyer_user_1: { balance: 20000, total_spent: 0 },
      buyer_user_2: { balance: 500, total_spent: 0 },
    };

    // Mock external Supabase REST & Paystack API calls safely while letting local HTTP test server calls pass through
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost')) {
        return originalFetch(input as any, init);
      }

      if (url.includes('/rest/v1/task_wallets')) {
        const parsed = new URL(url);
        const eqParam = parsed.searchParams.get('user_id') || '';
        const userId = decodeURIComponent(eqParam.replace(/^eq\./, ''));
        const wallet = walletBalances[userId] || { balance: 0, total_spent: 0 };

        if (init?.method === 'PATCH') {
          const balFilter = parsed.searchParams.get('balance') || '';
          const expectedBal = Number(balFilter.replace(/^eq\./, ''));
          if (wallet.balance !== expectedBal) {
            return new Response(JSON.stringify([]), { status: 200 });
          }
          const body = JSON.parse(String(init.body || '{}'));
          walletBalances[userId] = {
            balance: Number(body.balance),
            total_spent: Number(body.total_spent),
          };
          return new Response(JSON.stringify([walletBalances[userId]]), { status: 200 });
        }

        return new Response(JSON.stringify([wallet]), { status: 200 });
      }

      if (url.includes('api.paystack.co/transaction/verify/')) {
        const ref = decodeURIComponent(url.split('/verify/')[1] || '');
        if (ref === 'ps_ref_valid_7500') {
          return new Response(
            JSON.stringify({
              status: true,
              data: {
                status: 'success',
                amount: 7500 * 100,
                customer: { email: 'buyer1@example.com' },
              },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ status: false, data: { status: 'failed' } }),
          { status: 200 }
        );
      }

      if (url.includes('drive.google.com/uc')) {
        const pdf = buildPlaybookPdfBytes({
          title: 'Drive Proxied PDF',
          content: 'Proxied from private Drive source.',
        });
        return new Response(Buffer.from(pdf), {
          status: 200,
          headers: { 'content-type': 'application/pdf' },
        });
      }

      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const app = express();
    app.use(express.json({ limit: '50mb' }));

    registerDigitalProductsRoutes(app, {
      verifyServerUserToken: async (req) => {
        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
        const found = TEST_TOKENS[token];
        if (!found) return { ok: false, status: 401, error: 'Unauthorized' };
        return { ...found, token, status: 200 };
      },
      verifyServerAdminToken: async (req) => {
        const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
        const found = TEST_TOKENS[token];
        if (!found) return { ok: false, isAdmin: false, status: 401, error: 'Unauthorized' };
        if (!found.isAdmin) return { ok: true, isAdmin: false, status: 403, error: 'Admin required' };
        return { ...found, token, status: 200 };
      },
      getServerSupabaseConfig: () => ({
        url: 'https://mock-supabase.local',
        key: 'mock-anon-key',
      }),
      getPaystackSecretKey: async () => 'sk_test_mock_secret',
      processedPaystackRefs,
    });

    server = app.listen(0);
    const addr = server.address() as any;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(() => {
    globalThis.fetch = originalFetch;
    server?.close();
    delete process.env.DIGITAL_PRODUCTS_DATA_DIR;
    delete process.env.DIGITAL_PRODUCTS_SIGNING_SECRET;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  beforeEach(() => {
    resetDigitalProductsCacheForTests();
    processedPaystackRefs.clear();
    walletBalances.buyer_user_1 = { balance: 20000, total_spent: 0 };
    walletBalances.buyer_user_2 = { balance: 500, total_spent: 0 };
    for (const entry of fs.readdirSync(tmpDir)) {
      fs.rmSync(path.join(tmpDir, entry), { recursive: true, force: true });
    }
  });

  it('rejects non-admin access to admin catalog, sales, PDF uploads, and product creation/status routes', async () => {
    const buyerHeaders = { Authorization: 'Bearer buyer1-token', 'Content-Type': 'application/json' };

    const adminCatalogRes = await fetch(`${baseUrl}/api/admin/digital-products`, { headers: buyerHeaders });
    assert.equal(adminCatalogRes.status, 403);

    const salesRes = await fetch(`${baseUrl}/api/admin/digital-products/sales`, { headers: buyerHeaders });
    assert.equal(salesRes.status, 403);

    const allFlagRes = await fetch(`${baseUrl}/api/digital-products?all=true`, { headers: buyerHeaders });
    assert.equal(allFlagRes.status, 403);

    const createRes = await fetch(`${baseUrl}/api/digital-products`, {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ title: 'Unauthorized', price: 1000 }),
    });
    assert.equal(createRes.status, 403);

    const uploadRes = await fetch(`${baseUrl}/api/admin/digital-products/upload-pdf`, {
      method: 'POST',
      headers: buyerHeaders,
      body: JSON.stringify({ fileName: 'test.pdf', pdfBase64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64') }),
    });
    assert.equal(uploadRes.status, 403);
  });

  it('validates %PDF- magic header on admin PDF upload and prevents Drive/file URL leaks to public storefront', async () => {
    const adminHeaders = { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' };

    // Reject spoofed non-PDF file
    const badUpload = await fetch(`${baseUrl}/api/admin/digital-products/upload-pdf`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        fileName: 'malicious.pdf',
        pdfBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      }),
    });
    assert.equal(badUpload.status, 400);

    // Accept real PDF
    const validPdfBytes = buildPlaybookPdfBytes({
      title: 'Private PDF Playbook',
      content: 'Exclusive content',
    });
    const goodUpload = await fetch(`${baseUrl}/api/admin/digital-products/upload-pdf`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        fileName: 'valid-playbook.pdf',
        pdfBase64: Buffer.from(validPdfBytes).toString('base64'),
      }),
    });
    assert.equal(goodUpload.status, 200);
    const uploadedData = await goodUpload.json();
    assert.match(uploadedData.file_ref, /^private:\/\//);

    // Create published Drive-backed product + draft PDF-backed product
    const driveCreate = await fetch(`${baseUrl}/api/digital-products`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dp_drive_secret',
        title: 'Secret Drive Playbook',
        description: 'Confidential playbook',
        price: 7500,
        storage_type: 'google_drive',
        digital_access_url: 'https://drive.google.com/file/d/1SecretDriveFileIdXYZ1234567/view',
        status: 'published',
      }),
    });
    assert.equal(driveCreate.status, 200);

    const draftCreate = await fetch(`${baseUrl}/api/digital-products`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dp_draft_only',
        title: 'Unfinished Draft Playbook',
        description: 'Should remain hidden from storefront',
        price: 4500,
        storage_type: 'uploaded_pdf',
        digital_access_url: uploadedData.file_ref,
        status: 'draft',
      }),
    });
    assert.equal(draftCreate.status, 200);

    // Public catalog lists published items only and strips all Drive links / private refs
    const publicListRes = await fetch(`${baseUrl}/api/digital-products`);
    assert.equal(publicListRes.status, 200);
    const publicListJson = await publicListRes.json();
    const ids = publicListJson.products.map((p: any) => p.id);
    assert.ok(ids.includes('dp_drive_secret'));
    assert.ok(!ids.includes('dp_draft_only'));
    assert.ok(!JSON.stringify(publicListJson).includes('1SecretDriveFileIdXYZ1234567'));
    assert.ok(!JSON.stringify(publicListJson).includes('drive.google.com'));

    // Direct detail route returns 404 for draft to non-admin
    const draftDetailRes = await fetch(`${baseUrl}/api/digital-products/dp_draft_only`, {
      headers: { Authorization: 'Bearer buyer1-token' },
    });
    assert.equal(draftDetailRes.status, 404);
  });

  it('enforces wallet balance, idempotent deduplication, owner-only PDF streaming, and buyer entitlement across PDF updates', async () => {
    const adminHeaders = { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' };
    const buyer1Headers = { Authorization: 'Bearer buyer1-token', 'Content-Type': 'application/json' };
    const buyer2Headers = { Authorization: 'Bearer buyer2-token', 'Content-Type': 'application/json' };

    // Upload v1 PDF
    const v1Pdf = buildPlaybookPdfBytes({ title: 'Playbook V1', content: 'Version 1 text' });
    const up1 = await fetch(`${baseUrl}/api/admin/digital-products/upload-pdf`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ fileName: 'playbook-v1.pdf', pdfBase64: Buffer.from(v1Pdf).toString('base64') }),
    });
    const up1Json = await up1.json();

    // Publish product priced at ₦6,000
    await fetch(`${baseUrl}/api/digital-products`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dp_scale_v1',
        title: 'Scale Playbook',
        description: 'Official scale guide',
        price: 6000,
        storage_type: 'uploaded_pdf',
        digital_access_url: up1Json.file_ref,
        file_name: up1Json.file_name,
        status: 'published',
      }),
    });

    // Buyer 2 has ₦500 -> rejected with INSUFFICIENT_BALANCE & zero deduction
    const poorRes = await fetch(`${baseUrl}/api/digital-products/checkout/wallet`, {
      method: 'POST',
      headers: buyer2Headers,
      body: JSON.stringify({ productId: 'dp_scale_v1', idempotencyKey: 'k_poor' }),
    });
    assert.equal(poorRes.status, 400);
    const poorJson = await poorRes.json();
    assert.equal(poorJson.code, 'INSUFFICIENT_BALANCE');
    assert.equal(poorJson.walletFundUrl, '/?tab=wallet');
    assert.equal(walletBalances.buyer_user_2.balance, 500);

    // Buyer 1 (₦20,000) submits concurrent duplicate idempotent requests -> deducts ONLY ONCE
    const [buyA, buyB] = await Promise.all([
      fetch(`${baseUrl}/api/digital-products/checkout/wallet`, {
        method: 'POST',
        headers: buyer1Headers,
        body: JSON.stringify({ productId: 'dp_scale_v1', idempotencyKey: 'k_same_attempt' }),
      }),
      fetch(`${baseUrl}/api/digital-products/checkout/wallet`, {
        method: 'POST',
        headers: buyer1Headers,
        body: JSON.stringify({ productId: 'dp_scale_v1', idempotencyKey: 'k_same_attempt' }),
      }),
    ]);

    assert.equal(buyA.status, 200);
    assert.equal(buyB.status, 200);
    const buyAJson = await buyA.json();
    assert.equal(walletBalances.buyer_user_1.balance, 14000);

    const accessUrl = buyAJson.accessUrl as string;
    const orderId = buyAJson.order.orderId as string;

    // Unauthenticated without token cannot access PDF
    const anonAccess = await fetch(`${baseUrl}/api/digital-products/files/${orderId}/access`);
    assert.equal(anonAccess.status, 401);

    // Buyer 2 cannot access Buyer 1's PDF even with valid session
    const thiefAccess = await fetch(`${baseUrl}/api/digital-products/files/${orderId}/access`, {
      headers: { Authorization: 'Bearer buyer2-token' },
    });
    assert.ok([403, 404].includes(thiefAccess.status));

    // Buyer 1 can download PDF with signed accessUrl
    const validDownload = await fetch(`${baseUrl}${accessUrl}`);
    assert.equal(validDownload.status, 200);
    assert.ok((validDownload.headers.get('content-type') || '').includes('application/pdf'));
    const downloadedBuf = Buffer.from(await validDownload.arrayBuffer());
    assert.ok(downloadedBuf.toString('latin1').startsWith('%PDF-'));

    // Admin replaces PDF with v2
    const v2Pdf = buildPlaybookPdfBytes({ title: 'Playbook V2', content: 'Version 2 updated text' });
    const up2 = await fetch(`${baseUrl}/api/admin/digital-products/upload-pdf`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ fileName: 'playbook-v2.pdf', pdfBase64: Buffer.from(v2Pdf).toString('base64') }),
    });
    const up2Json = await up2.json();

    const patchRes = await fetch(`${baseUrl}/api/digital-products/dp_scale_v1`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        digital_access_url: up2Json.file_ref,
        file_name: up2Json.file_name,
      }),
    });
    const patchJson = await patchRes.json();
    assert.equal(patchJson.product.file_version, 2);

    // Buyer 1 STILL retains access cleanly after v2 replacement and Admin archives rather than breaking buyer access
    const afterUpdateAccess = await fetch(`${baseUrl}${accessUrl}`);
    assert.equal(afterUpdateAccess.status, 200);

    const deleteRes = await fetch(`${baseUrl}/api/digital-products/dp_scale_v1`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    const deleteJson = await deleteRes.json();
    assert.equal(deleteJson.archived, true);

    // Buyer 1 still keeps access after product archival
    const afterArchiveAccess = await fetch(`${baseUrl}${accessUrl}`);
    assert.equal(afterArchiveAccess.status, 200);
  });

  it('verifies Paystack purchase and proxies Google Drive PDFs without exposing raw Drive URLs', async () => {
    const adminHeaders = { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' };
    const buyer1Headers = { Authorization: 'Bearer buyer1-token', 'Content-Type': 'application/json' };

    await fetch(`${baseUrl}/api/digital-products`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dp_ps_drive',
        title: 'Drive Paystack Playbook',
        description: 'Paystack only Drive PDF',
        price: 7500,
        payment_methods: 'paystack_only',
        storage_type: 'google_drive',
        digital_access_url: 'https://drive.google.com/file/d/1DriveSecretIdForProxyTest999/view',
        status: 'published',
      }),
    });

    // Reject wallet checkout when paystack_only is set
    const walletBlocked = await fetch(`${baseUrl}/api/digital-products/checkout/wallet`, {
      method: 'POST',
      headers: buyer1Headers,
      body: JSON.stringify({ productId: 'dp_ps_drive' }),
    });
    assert.equal(walletBlocked.status, 400);

    // Verify valid Paystack purchase
    const verifyRes = await fetch(`${baseUrl}/api/digital-products/checkout/paystack/verify`, {
      method: 'POST',
      headers: buyer1Headers,
      body: JSON.stringify({ productId: 'dp_ps_drive', reference: 'ps_ref_valid_7500' }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = await verifyRes.json();
    assert.ok(verifyJson.accessUrl.includes('/api/digital-products/files/'));
    assert.ok(!JSON.stringify(verifyJson).includes('1DriveSecretIdForProxyTest999'));

    // Stream proxied Google Drive PDF
    const streamRes = await fetch(`${baseUrl}${verifyJson.accessUrl}`);
    assert.equal(streamRes.status, 200);
    assert.ok((streamRes.headers.get('content-type') || '').includes('application/pdf'));
    const streamedText = Buffer.from(await streamRes.arrayBuffer()).toString('latin1');
    assert.ok(streamedText.startsWith('%PDF-'));
  });
});
