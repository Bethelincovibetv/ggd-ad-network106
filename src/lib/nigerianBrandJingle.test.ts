import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Request } from 'express';
import {
  extractBusinessContextForJingle,
  NIGERIAN_JINGLE_STYLES,
  NIGERIAN_DIALECT_OPTIONS,
} from './nigerianBeatSynth';
import {
  buildNigerianJingleScriptPrompt,
  verifyJingleAccess,
  sanitizeField,
} from '../server/jingleRoutes';

describe('Nigerian Brand Jingle Studio Helpers', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('extracts business info, categories, and active product catalog into jingle context', () => {
    const context = extractBusinessContextForJingle({
      businessProfile: {
        business_name: 'Mama Put Express',
        category_id: 'cat-food',
        state: 'Lagos',
        description: 'Authentic smoky party jollof delivered hot across Lagos. Best trays in town.',
        whatsapp_link: 'https://wa.me/2348012345678',
        website_link: 'https://mamaput.ng',
      },
      userProfile: {
        city: 'Ikeja',
      },
      categories: [{ id: 'cat-food', name: 'Food & Catering' }],
      listings: [
        { title: 'Party Jollof Tray', price: 25000, is_active: true },
        { title: 'Asun Platter', price: 18000, is_active: true },
        { title: 'Discontinued Soup', price: 9000, is_active: false },
      ],
    });

    expect(context.businessName).toBe('Mama Put Express');
    expect(context.category).toBe('Food & Catering');
    expect(context.cityOrState).toBe('Ikeja, Lagos');
    expect(context.phoneOrWhatsapp).toBe('2348012345678');
    expect(context.website).toBe('https://mamaput.ng');
    expect(context.productsSummary).toContain('Party Jollof Tray');
    expect(context.productsSummary).toContain('Asun Platter');
    expect(context.productsSummary).not.toContain('Discontinued Soup');
    expect(context.tagline).toContain('Authentic smoky party jollof delivered hot across Lagos');
  });

  it('builds Nigerian commercial jingle prompts tuned to style, dialect, duration, and dual/single modes', () => {
    const { prompt, targetWords, speakerMode, style, dialect } = buildNigerianJingleScriptPrompt({
      businessName: 'Zobo Royale',
      category: 'Beverages',
      cityOrState: 'Abuja',
      productsSummary: 'Chilled spiced hibiscus drinks',
      promoOffer: 'Buy 2 get 1 free',
      phoneOrWhatsapp: '08090001111',
      style: 'amapiano',
      dialect: 'yoruba_blend',
      durationMode: '15s',
      speakerMode: 'dual',
    });

    expect(style).toBe('amapiano');
    expect(dialect).toBe('yoruba_blend');
    expect(speakerMode).toBe('dual');
    expect(targetWords).toBe(40);
    expect(prompt).toContain('Zobo Royale');
    expect(prompt).toContain('Buy 2 get 1 free');
    expect(prompt).toContain('MC Hype:');
    expect(prompt).toContain('Brand Voice:');
    expect(prompt).toContain('Amapiano log-drum');
    expect(prompt).toContain('Yoruba phrases');
  });

  it('sanitizes line breaks and caps field length safely', () => {
    expect(sanitizeField('  Hello\n\tWorld  ', 10)).toBe('Hello Worl');
  });

  it('includes Nigerian genres and dialect options without duplicates', () => {
    expect(NIGERIAN_JINGLE_STYLES.length).toBeGreaterThanOrEqual(5);
    expect(NIGERIAN_DIALECT_OPTIONS.map((d) => d.id)).toEqual([
      'pidgin_hype',
      'radio_english',
      'yoruba_blend',
      'igbo_blend',
      'hausa_blend',
    ]);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const req = { headers: {} } as unknown as Request;
    const res = await verifyJingleAccess(req, {
      getServerSupabaseConfig: () => ({ url: 'https://example.supabase.co', key: 'anon-key' }),
      refreshServerFeatureToggles: async () => ({ brand_jingle_studio: true }),
      isServerFeatureEnabled: (k, t) => Boolean(t[k]),
    });

    expect(res.allowed).toBe(false);
    expect(res.status).toBe(401);
  });

  it('blocks regular users when brand_jingle_studio is off, allows when on, and always allows admins', async () => {
    const mockFetchForEmail = (email: string, roles: unknown[] = []) => {
      globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
        const u = String(url);
        if (u.includes('/auth/v1/user')) {
          return new Response(JSON.stringify({ id: 'user-1', email }), { status: 200 });
        }
        if (u.includes('/rest/v1/user_roles')) {
          return new Response(JSON.stringify(roles), { status: 200 });
        }
        return new Response('[]', { status: 200 });
      }) as typeof fetch;
    };

    const req = { headers: { authorization: 'Bearer valid-jwt-token' } } as unknown as Request;

    // Regular user while toggle OFF -> 403
    mockFetchForEmail('merchant@example.com', []);
    const blocked = await verifyJingleAccess(req, {
      getServerSupabaseConfig: () => ({ url: 'https://example.supabase.co', key: 'anon-key' }),
      refreshServerFeatureToggles: async () => ({ brand_jingle_studio: false }),
      isServerFeatureEnabled: (k, t) => Boolean(t[k]),
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.status).toBe(403);

    // Regular user while toggle ON -> 200
    const allowedUser = await verifyJingleAccess(req, {
      getServerSupabaseConfig: () => ({ url: 'https://example.supabase.co', key: 'anon-key' }),
      refreshServerFeatureToggles: async () => ({ brand_jingle_studio: true }),
      isServerFeatureEnabled: (k, t) => Boolean(t[k]),
    });
    expect(allowedUser.allowed).toBe(true);
    expect(allowedUser.status).toBe(200);
    expect(allowedUser.isAdmin).toBe(false);

    // Admin user while toggle OFF -> 200
    mockFetchForEmail('merchant@example.com', [{ role: 'admin' }]);
    const allowedAdmin = await verifyJingleAccess(req, {
      getServerSupabaseConfig: () => ({ url: 'https://example.supabase.co', key: 'anon-key' }),
      refreshServerFeatureToggles: async () => ({ brand_jingle_studio: false }),
      isServerFeatureEnabled: (k, t) => Boolean(t[k]),
    });
    expect(allowedAdmin.allowed).toBe(true);
    expect(allowedAdmin.status).toBe(200);
    expect(allowedAdmin.isAdmin).toBe(true);
  });
});
