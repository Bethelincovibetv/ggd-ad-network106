import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { supabase } from '@/integrations/supabase/client';
import { callRpc } from './supabaseRpc';
import {
  acceptTaskInDatabase,
  buildPublicProfileHref,
  computeClickBreakdown,
  computeFunnelMetrics,
  extractShortSlugFromUrl,
  fetchPublicTaskActors,
  generateDataDrivenInsights,
  isLikelyBotUserAgent,
  isPreviewNavigation,
  isSafeHttpUrl,
  normalizeWebsiteUrl,
  recordTaskViewSafe,
  resolveDateRangeBounds,
  resolvePublicTaskActor,
  shouldDebounceClick,
  type CreatorAnalyticsOverview,
  type CreatorAnalyticsTaskRow,
} from './taskAnalytics';

describe('Task Creator & Performer Identity (Zero-PII)', () => {
  it('resolves an Individual Creator with Individual Creator label and /user/:id link', () => {
    const actor = resolvePublicTaskActor({
      user_id: 'user-123',
      display_name: 'Adaeze Okafor',
      avatar_url: 'https://cdn.example.com/ada.jpg',
      is_verified: false,
      state: 'Lagos',
    });

    expect(actor.creatorType).toBe('individual');
    expect(actor.identityLabel).toBe('Individual Creator');
    expect(actor.displayName).toBe('Adaeze Okafor');
    expect(actor.isVerified).toBe(false);
    expect(actor.profileHref).toBe('/user/user-123');
    expect(Object.keys(actor)).not.toContain('email');
    expect(Object.keys(actor)).not.toContain('referral_code');
  });

  it('shows Verified Business badge ONLY when is_verified === true', () => {
    const verifiedBiz = resolvePublicTaskActor({
      user_id: 'biz-1',
      creator_type: 'business',
      business_name: 'Kano Foods Ltd',
      logo_url: 'https://cdn.example.com/logo.png',
      business_slug: 'kano-foods',
      is_verified: true,
    });

    expect(verifiedBiz.creatorType).toBe('business');
    expect(verifiedBiz.identityLabel).toBe('Verified Business');
    expect(verifiedBiz.isVerified).toBe(true);
    expect(verifiedBiz.profileHref).toBe('/b/kano-foods');

    const unverifiedBiz = resolvePublicTaskActor({
      user_id: 'biz-2',
      creator_type: 'business',
      business_name: 'New Venture Hub',
      business_slug: 'new-venture',
      is_verified: false,
    });

    expect(unverifiedBiz.creatorType).toBe('business');
    expect(unverifiedBiz.identityLabel).toBe('Business Profile');
    expect(unverifiedBiz.isVerified).toBe(false);
  });

  it('falls back to /user/:id when business has no business_slug and avoids raw email fallback', () => {
    const fallbackActor = resolvePublicTaskActor({
      user_id: 'u-99',
      display_name: null,
      business_name: null,
    });

    expect(fallbackActor.displayName).toBe('GGD Member');
    expect(fallbackActor.profileHref).toBe('/user/u-99');
    expect(buildPublicProfileHref('u 1/2', 'sluggy')).toBe('/b/sluggy');
  });
});

describe('Funnel & Click Tracking Analytics Math', () => {
  it('calculates exact funnel conversion percentages and handles zero denominators safely', () => {
    const zeroFunnel = computeFunnelMetrics({
      views: 0,
      acceptances: 0,
      submissions: 0,
      approved: 0,
    });
    expect(zeroFunnel.viewToAcceptPct).toBe(0);
    expect(zeroFunnel.acceptToSubmitPct).toBe(0);
    expect(zeroFunnel.submitToApprovePct).toBe(0);
    expect(zeroFunnel.overallCompletionPct).toBe(0);

    const activeFunnel = computeFunnelMetrics({
      views: 200,
      acceptances: 80,
      submissions: 50,
      approved: 40,
    });
    expect(activeFunnel.viewToAcceptPct).toBe(40);
    expect(activeFunnel.acceptToSubmitPct).toBe(62.5);
    expect(activeFunnel.submitToApprovePct).toBe(80);
    expect(activeFunnel.overallCompletionPct).toBe(20);
  });

  it('computes total, unique, repeat clicks and CTR without mixing completions', () => {
    const noViews = computeClickBreakdown({
      totalClicks: 15,
      uniqueClicks: 9,
      views: 0,
    });
    expect(noViews.totalClicks).toBe(15);
    expect(noViews.uniqueClicks).toBe(9);
    expect(noViews.repeatClicks).toBe(6);
    expect(noViews.ctrPct).toBeNull();

    const withViews = computeClickBreakdown({
      totalClicks: 25,
      uniqueClicks: 18,
      views: 100,
    });
    expect(withViews.repeatClicks).toBe(7);
    expect(withViews.ctrPct).toBe(25);
  });
});

describe('Date Range Presets & Data-Driven Insights', () => {
  it('resolves today, 7d, 30d, all, and custom date presets accurately', () => {
    const fixedNow = new Date('2026-06-15T14:30:00.000Z');
    const today = resolveDateRangeBounds('today', undefined, undefined, fixedNow);
    expect(today.fromIso).toBe('2026-06-15T00:00:00.000Z');
    expect(today.toIso).toBe('2026-06-15T23:59:59.999Z');

    const last7 = resolveDateRangeBounds('7d', undefined, undefined, fixedNow);
    expect(last7.fromIso).toBe('2026-06-09T00:00:00.000Z');

    const all = resolveDateRangeBounds('all', undefined, undefined, fixedNow);
    expect(all.fromIso).toBeNull();

    const custom = resolveDateRangeBounds('custom', '2026-06-01', '2026-06-10', fixedNow);
    expect(custom.fromIso).toBe('2026-06-01T00:00:00.000Z');
    expect(custom.toIso).toBe('2026-06-10T23:59:59.999Z');

    // Inverted custom dates recover cleanly instead of throwing or returning empty window
    const inverted = resolveDateRangeBounds('custom', '2026-06-12', '2026-06-05', fixedNow);
    expect(new Date(inverted.fromIso!).getTime()).toBeLessThan(new Date(inverted.toIso).getTime());
  });

  it('produces zero insights for empty metrics and real insights only when supported by data', () => {
    const empty: CreatorAnalyticsOverview = {
      total_tasks: 0,
      active_tasks: 0,
      paused_or_closed_tasks: 0,
      total_views: 0,
      total_acceptances: 0,
      in_progress_count: 0,
      total_submissions: 0,
      approved_completions: 0,
      rejected_submissions: 0,
      pending_review: 0,
      total_credits_funded: 0,
      total_credits_spent: 0,
      link_clicks_total: 0,
      link_clicks_unique: 0,
    };
    expect(generateDataDrivenInsights(empty, [])).toEqual([]);

    const realOverview: CreatorAnalyticsOverview = {
      ...empty,
      total_tasks: 1,
      active_tasks: 1,
      total_views: 100,
      total_acceptances: 12,
      total_submissions: 4,
      approved_completions: 4,
      pending_review: 2,
      link_clicks_total: 42,
      link_clicks_unique: 30,
    };
    const taskRow: CreatorAnalyticsTaskRow = {
      task_id: 't-1',
      title: 'Shop Lagos Launch',
      task_type: 'flyer_link',
      is_active: true,
      created_at: '2026-06-01T00:00:00Z',
      reward_credits: 10,
      max_completions: 20,
      completions_count: 4,
      remaining_spots: 16,
      target_state_scope: 'single',
      target_states: ['Lagos'],
      share_url: 'https://ggd.app/r/shoplay',
      views: 100,
      acceptances: 12,
      in_progress_count: 8,
      submissions: 4,
      approved: 4,
      rejected: 0,
      pending_review: 2,
      credits_funded: 200,
      credits_spent: 40,
      has_trackable_link: true,
      short_link_id: 'sl-1',
      short_link_slug: 'shoplay',
      short_link_target_url: 'https://shoplagos.example.com',
      link_clicks_total: 42,
      link_clicks_unique: 30,
      link_clicks_repeat: 12,
    };

    const insights = generateDataDrivenInsights(realOverview, [taskRow]);
    const ids = insights.map((i) => i.id);
    expect(ids).toContain('pending-review');
    expect(ids).toContain('low-accept-rate');
    expect(ids).toContain('low-submit-rate');
    expect(ids).toContain('high-approval-quality');
    expect(ids).toContain('strong-link-traffic');
  });
});

describe('Link Security, Bot Filtering, & Deduplication', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('detects crawler bots and preview opens reliably', () => {
    expect(isLikelyBotUserAgent('WhatsApp/2.23.20.0 A')).toBe(true);
    expect(isLikelyBotUserAgent('facebookexternalhit/1.1')).toBe(true);
    expect(isLikelyBotUserAgent('Mozilla/5.0 (Linux; Android 14) Chrome/125.0')).toBe(false);
    expect(isPreviewNavigation('?preview=1')).toBe(true);
    expect(isPreviewNavigation('?ref=feed')).toBe(false);
  });

  it('rejects unsafe non-HTTP URLs (XSS guard) and extracts /r/:slug cleanly', () => {
    expect(isSafeHttpUrl('https://example.com/deal')).toBe(true);
    expect(isSafeHttpUrl('http://example.com')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(normalizeWebsiteUrl('mybrand.ng/promo')).toBe('https://mybrand.ng/promo');
    expect(normalizeWebsiteUrl('javascript:evil()')).toBeNull();
    expect(extractShortSlugFromUrl('https://ggd.app/r/promo-99')).toBe('promo-99');
    expect(extractShortSlugFromUrl('/r/abc_123')).toBe('abc_123');
    expect(extractShortSlugFromUrl('https://google.com')).toBeNull();
  });

  it('debounces rapid duplicate clicks within the cooldown window', () => {
    expect(shouldDebounceClick('promo1', 'short', 8000, 10_000)).toBe(false);
    expect(shouldDebounceClick('promo1', 'short', 8000, 13_000)).toBe(true);
    expect(shouldDebounceClick('promo1', 'short', 8000, 19_000)).toBe(false);
  });
});

describe('Database Migration Contract Verification', () => {
  it('enforces real analytics tables, link isolation, creator self-exclusion, and zero PII in SQL migration', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261209000000_daily_tasks_identity_analytics_tracking.sql',
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.task_views');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.task_acceptances');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS task_id uuid REFERENCES public.tasks(id)');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS visitor_token text');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS is_bot boolean');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.record_task_view');
    expect(sql).toContain('v_task.creator_id = v_uid');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.accept_credit_task');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.record_short_link_click');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_daily_task_creators_public');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_creator_task_analytics');

    // Ensure get_daily_task_creators_public never exposes private PII columns
    const creatorFnStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.get_daily_task_creators_public');
    const creatorFnEnd = sql.indexOf('CREATE OR REPLACE FUNCTION public.get_creator_task_analytics');
    const creatorFnBody = sql.slice(creatorFnStart, creatorFnEnd);
    expect(creatorFnBody).not.toMatch(/\bemail\b/i);
    expect(creatorFnBody).not.toMatch(/\baccount_number\b/i);
    expect(creatorFnBody).not.toMatch(/\breferral_code\b/i);
  });
});

describe('Postgrest Thenable RPC Safety', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('handles Postgrest thenables lacking .catch without throwing in callRpc, recordTaskViewSafe, and acceptTaskInDatabase', async () => {
    const thenableOnly = {
      then: (onFulfilled: (v: { data: null; error: null }) => unknown) =>
        Promise.resolve({ data: null, error: null }).then(onFulfilled),
    };
    const spy = vi.spyOn(supabase, 'rpc').mockReturnValue(thenableOnly as any);

    const resPromise = callRpc('record_task_view', { p_task_id: 'task-1' });
    expect(typeof resPromise.catch).toBe('function');
    await expect(resPromise).resolves.toEqual({ data: null, error: null });

    await expect(recordTaskViewSafe('task-1')).resolves.toBeUndefined();
    await expect(acceptTaskInDatabase('task-1', 'whatsapp')).resolves.toBeUndefined();

    spy.mockRestore();
  });

  it('excludes deleted or inactive users absent from both profiles and business_profiles in fetchPublicTaskActors', async () => {
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: null,
      error: { message: 'rpc missing' },
    } as any);

    const fromSpy = vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                {
                  user_id: 'active-user-1',
                  display_name: 'Chidi Obi',
                  business_name: null,
                  avatar_url: null,
                  business_logo_url: null,
                  business_slug: null,
                  business_category: null,
                  is_verified: false,
                  state: 'Lagos',
                },
              ],
              error: null,
            }),
          }),
        } as any;
      }
      if (table === 'business_profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [],
              error: null,
            }),
          }),
        } as any;
      }
      return {} as any;
    });

    const actors = await fetchPublicTaskActors(['active-user-1', 'deleted-user-999']);
    expect(actors['active-user-1']).toBeDefined();
    expect(actors['active-user-1'].displayName).toBe('Chidi Obi');
    expect(actors['deleted-user-999']).toBeUndefined();

    rpcSpy.mockRestore();
    fromSpy.mockRestore();
  });
});
