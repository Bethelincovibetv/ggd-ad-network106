import { supabase } from '@/integrations/supabase/client';
import { callRpc } from '@/lib/supabaseRpc';

export type ActorIdentityType = 'business' | 'individual';

export interface PublicTaskActor {
  userId: string;
  creatorType: ActorIdentityType;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  businessSlug: string | null;
  businessCategory: string | null;
  state: string | null;
  profileHref: string;
  identityLabel: string;
}

export type DateRangePreset = 'today' | '7d' | '30d' | 'all' | 'custom';

export interface FunnelMetrics {
  views: number;
  acceptances: number;
  submissions: number;
  approved: number;
  viewToAcceptPct: number;
  acceptToSubmitPct: number;
  submitToApprovePct: number;
  overallCompletionPct: number;
}

export interface ClickBreakdown {
  totalClicks: number;
  uniqueClicks: number;
  repeatClicks: number;
  ctrPct: number | null;
}

export interface AnalyticsInsight {
  id: string;
  tone: 'positive' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface CreatorAnalyticsOverview {
  total_tasks: number;
  active_tasks: number;
  paused_or_closed_tasks: number;
  total_views: number;
  total_acceptances: number;
  in_progress_count: number;
  total_submissions: number;
  approved_completions: number;
  rejected_submissions: number;
  pending_review: number;
  total_credits_funded: number;
  total_credits_spent: number;
  link_clicks_total: number;
  link_clicks_unique: number;
  previous_period?: {
    views: number;
    acceptances: number;
    submissions: number;
    approved: number;
    link_clicks: number;
  };
}

export interface CreatorAnalyticsTimePoint {
  date: string;
  views: number;
  acceptances: number;
  submissions: number;
  approved: number;
  link_clicks: number;
}

export interface CreatorAnalyticsTaskRow {
  task_id: string;
  title: string;
  task_type: string;
  is_active: boolean;
  created_at: string;
  reward_credits: number;
  max_completions: number | null;
  completions_count: number;
  remaining_spots: number | null;
  target_state_scope: string | null;
  target_states: string[];
  share_url: string | null;
  views: number;
  acceptances: number;
  in_progress_count: number;
  submissions: number;
  approved: number;
  rejected: number;
  pending_review: number;
  credits_funded: number;
  credits_spent: number;
  has_trackable_link: boolean;
  short_link_id: string | null;
  short_link_slug: string | null;
  short_link_target_url: string | null;
  link_clicks_total: number;
  link_clicks_unique: number;
  link_clicks_repeat: number;
}

export interface CreatorAnalyticsShortLinkRow {
  link_id: string;
  task_id: string;
  slug: string;
  target_url: string | null;
  title: string | null;
  source_type: 'short_link' | 'task_share_link';
  clicks_total: number;
  clicks_unique: number;
  clicks_repeat: number;
}

export interface CreatorAnalyticsPerformerRow {
  task_id: string;
  task_title: string;
  task_reward: number;
  task_type: string;
  user_id: string;
  status: 'in_progress' | 'submitted' | 'approved' | 'rejected';
  accepted_at: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  expires_at: string | null;
  auto_approved: boolean;
  submission_id: string | null;
  proof_url: string | null;
  proof_text: string | null;
  rejection_reason: string | null;
  platform_used: string | null;
  activity_at: string;
  performer_type: ActorIdentityType;
  performer_name: string;
  performer_avatar: string | null;
  performer_verified: boolean;
  performer_business_slug: string | null;
  performer_state: string | null;
}

export interface CreatorTaskAnalyticsPayload {
  overview: CreatorAnalyticsOverview;
  timeseries: CreatorAnalyticsTimePoint[];
  tasks: CreatorAnalyticsTaskRow[];
  short_links: CreatorAnalyticsShortLinkRow[];
  performers: CreatorAnalyticsPerformerRow[];
}

const BOT_UA_REGEX =
  /(bot|crawler|spider|slurp|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|slackbot|telegrambot|discordbot|pinterest|redditbot|embedly|applebot|googlebot|bingbot|duckduckbot|yandexbot|vkshare|w3c_validator|skypeuripreview|iframely|headlesschrome|phantomjs|curl|wget|python-requests|go-http-client)/i;

const VISITOR_TOKEN_STORAGE_KEY = 'ggd_visitor_token_v1';
const VIEWED_TASK_SESSION_KEY = 'ggd_viewed_tasks_session_v1';

const roundOneDecimal = (num: number): number => Math.round(num * 10) / 10;

export function isLikelyBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  return BOT_UA_REGEX.test(userAgent);
}

export function isSafeHttpUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeWebsiteUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  return isSafeHttpUrl(candidate) ? candidate.slice(0, 2000) : null;
}

export function extractShortSlugFromUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.startsWith('/')
      ? new URL(trimmed, 'https://ggd.local')
      : new URL(trimmed);
    const match = parsed.pathname.match(/^\/r\/([a-zA-Z0-9_-]{2,64})\/?$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function isPreviewNavigation(search?: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  const flag = (params.get('preview') || '').toLowerCase();
  return flag === '1' || flag === 'true';
}

export function getOrCreateVisitorToken(): string {
  if (typeof window === 'undefined') return 'server-anonymous';
  try {
    const existing = window.localStorage.getItem(VISITOR_TOKEN_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_TOKEN_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `v_${Date.now().toString(36)}`;
  }
}

export function shouldDebounceClick(
  slug: string,
  kind: 'short' | 'share',
  windowMs = 8000,
  nowMs = Date.now(),
): boolean {
  if (typeof window === 'undefined' || !slug) return false;
  const key = `ggd_click_debounce_${kind}_${slug}`;
  try {
    const prevRaw = window.sessionStorage.getItem(key);
    const prevMs = prevRaw ? Number(prevRaw) : 0;
    if (Number.isFinite(prevMs) && prevMs > 0 && nowMs - prevMs < windowMs) {
      return true;
    }
    window.sessionStorage.setItem(key, String(nowMs));
    return false;
  } catch {
    return false;
  }
}

export function buildPublicProfileHref(userId: string, businessSlug?: string | null): string {
  const cleanSlug = typeof businessSlug === 'string' ? businessSlug.trim() : '';
  if (cleanSlug) return `/b/${encodeURIComponent(cleanSlug)}`;
  return `/user/${encodeURIComponent(userId)}`;
}

/**
 * Resolves a public-safe creator/performer identity with zero private PII fallback (never email).
 */
export function resolvePublicTaskActor(raw: {
  user_id: string;
  creator_type?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  avatar_url?: string | null;
  business_logo_url?: string | null;
  logo_url?: string | null;
  is_verified?: boolean | null;
  business_slug?: string | null;
  business_category?: string | null;
  state?: string | null;
  has_business_profile?: boolean | null;
}): PublicTaskActor {
  const bizName = typeof raw.business_name === 'string' ? raw.business_name.trim() : '';
  const cleanDisplay = typeof raw.display_name === 'string' ? raw.display_name.trim() : '';
  const hasBusiness =
    raw.creator_type === 'business' ||
    Boolean(raw.has_business_profile) ||
    Boolean(bizName && bizName !== 'GGD Network Member');

  const creatorType: ActorIdentityType = hasBusiness ? 'business' : 'individual';
  const isVerified = Boolean(raw.is_verified === true);
  const businessSlug = typeof raw.business_slug === 'string' && raw.business_slug.trim() ? raw.business_slug.trim() : null;

  const displayName = hasBusiness
    ? bizName || cleanDisplay || 'GGD Business'
    : cleanDisplay || 'GGD Member';

  const avatarUrl = hasBusiness
    ? raw.logo_url || raw.business_logo_url || raw.avatar_url || null
    : raw.avatar_url || null;

  const identityLabel = hasBusiness
    ? isVerified
      ? 'Verified Business'
      : 'Business Profile'
    : 'Individual Creator';

  return {
    userId: raw.user_id,
    creatorType,
    displayName,
    avatarUrl: avatarUrl && avatarUrl.trim() ? avatarUrl.trim() : null,
    isVerified,
    businessSlug,
    businessCategory: raw.business_category?.trim() || null,
    state: raw.state?.trim() || null,
    profileHref: buildPublicProfileHref(raw.user_id, businessSlug),
    identityLabel,
  };
}

/**
 * Fetches safe public creator identities using the dedicated RPC, falling back cleanly
 * to non-PII public profile columns if the migration has not yet been pushed.
 */
export async function fetchPublicTaskActors(userIds: string[]): Promise<Record<string, PublicTaskActor>> {
  const uniqueIds = Array.from(new Set((userIds || []).filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const map: Record<string, PublicTaskActor> = {};
  const { data, error } = await callRpc<any[]>('get_daily_task_creators_public', {
    p_user_ids: uniqueIds,
  });

  if (!error && Array.isArray(data)) {
    data.forEach((row: any) => {
      if (!row?.user_id) return;
      map[row.user_id] = resolvePublicTaskActor({
        user_id: row.user_id,
        creator_type: row.creator_type,
        display_name: row.display_name,
        avatar_url: row.avatar_url,
        is_verified: row.is_verified,
        business_slug: row.business_slug,
        business_category: row.business_category,
        state: row.state,
      });
    });
    return map;
  }

  // Fallback to safe public columns only (NEVER select email or private fields)
  const [{ data: profilesData }, { data: bizData }] = await Promise.all([
    supabase
      .from('profiles')
      .select('user_id, display_name, business_name, avatar_url, business_logo_url, business_slug, business_category, is_verified, state')
      .in('user_id', uniqueIds),
    supabase
      .from('business_profiles')
      .select('user_id, business_name, logo_url, is_verified')
      .in('user_id', uniqueIds),
  ]);

  const bizMap = new Map<string, any>((bizData || []).map((b: any) => [b.user_id, b]));
  const profMap = new Map<string, any>((profilesData || []).map((p: any) => [p.user_id, p]));

  uniqueIds.forEach((uid) => {
    const p = profMap.get(uid);
    const b = bizMap.get(uid);

    // If the account does not exist in profiles or business_profiles, it is deleted/inactive.
    // Skip adding it so consumers can recognize deleted users.
    if (!p && !b) {
      return;
    }

    map[uid] = resolvePublicTaskActor({
      user_id: uid,
      display_name: p?.display_name || b?.business_name,
      business_name: b?.business_name || p?.business_name,
      avatar_url: p?.avatar_url,
      business_logo_url: p?.business_logo_url,
      logo_url: b?.logo_url,
      is_verified: Boolean(b?.is_verified || p?.is_verified),
      business_slug: p?.business_slug,
      business_category: p?.business_category,
      state: p?.state,
      has_business_profile: Boolean(b),
    });
  });

  return map;
}

export function resolveDateRangeBounds(
  preset: DateRangePreset,
  customFromDate?: string,
  customToDate?: string,
  now = new Date(),
): { fromIso: string | null; toIso: string; label: string } {
  const endOfToday = new Date(now);
  endOfToday.setUTCHours(23, 59, 59, 999);

  if (preset === 'today') {
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    return { fromIso: start.toISOString(), toIso: endOfToday.toISOString(), label: 'Today' };
  }

  if (preset === '7d') {
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - 6);
    start.setUTCHours(0, 0, 0, 0);
    return { fromIso: start.toISOString(), toIso: endOfToday.toISOString(), label: 'Last 7 days' };
  }

  if (preset === '30d') {
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - 29);
    start.setUTCHours(0, 0, 0, 0);
    return { fromIso: start.toISOString(), toIso: endOfToday.toISOString(), label: 'Last 30 days' };
  }

  if (preset === 'custom') {
    const parsedFrom = customFromDate ? new Date(`${customFromDate}T00:00:00.000Z`) : null;
    const parsedTo = customToDate ? new Date(`${customToDate}T23:59:59.999Z`) : endOfToday;
    const validFrom = parsedFrom && !Number.isNaN(parsedFrom.getTime()) ? parsedFrom : null;
    const validTo = parsedTo && !Number.isNaN(parsedTo.getTime()) ? parsedTo : endOfToday;
    if (validFrom && validFrom > validTo) {
      return {
        fromIso: new Date(validTo.getTime() - 24 * 3600 * 1000).toISOString(),
        toIso: validTo.toISOString(),
        label: 'Custom range',
      };
    }
    return {
      fromIso: validFrom ? validFrom.toISOString() : null,
      toIso: validTo.toISOString(),
      label: customFromDate && customToDate ? `${customFromDate} – ${customToDate}` : 'Custom range',
    };
  }

  return { fromIso: null, toIso: endOfToday.toISOString(), label: 'All time' };
}

export function computeFunnelMetrics(input: {
  views: number;
  acceptances: number;
  submissions: number;
  approved: number;
}): FunnelMetrics {
  const views = Math.max(0, Number(input.views || 0));
  const acceptances = Math.max(0, Number(input.acceptances || 0));
  const submissions = Math.max(0, Number(input.submissions || 0));
  const approved = Math.max(0, Number(input.approved || 0));

  return {
    views,
    acceptances,
    submissions,
    approved,
    viewToAcceptPct: views > 0 ? roundOneDecimal((acceptances / views) * 100) : 0,
    acceptToSubmitPct: acceptances > 0 ? roundOneDecimal((submissions / acceptances) * 100) : 0,
    submitToApprovePct: submissions > 0 ? roundOneDecimal((approved / submissions) * 100) : 0,
    overallCompletionPct: views > 0 ? roundOneDecimal((approved / views) * 100) : 0,
  };
}

export function computeClickBreakdown(input: {
  totalClicks: number;
  uniqueClicks: number;
  views: number;
}): ClickBreakdown {
  const totalClicks = Math.max(0, Number(input.totalClicks || 0));
  const uniqueClicks = Math.min(totalClicks, Math.max(0, Number(input.uniqueClicks || 0)));
  const repeatClicks = Math.max(0, totalClicks - uniqueClicks);
  const views = Math.max(0, Number(input.views || 0));

  return {
    totalClicks,
    uniqueClicks,
    repeatClicks,
    ctrPct: views > 0 ? roundOneDecimal((totalClicks / views) * 100) : null,
  };
}

export function generateDataDrivenInsights(
  overview: CreatorAnalyticsOverview,
  tasks: CreatorAnalyticsTaskRow[],
): AnalyticsInsight[] {
  const insights: AnalyticsInsight[] = [];

  if (overview.pending_review > 0) {
    insights.push({
      id: 'pending-review',
      tone: 'warning',
      title: `${overview.pending_review} proof${overview.pending_review === 1 ? '' : 's'} awaiting review`,
      detail: 'Approve valid proofs promptly to build trust with performers. Unreviewed proofs auto-approve after 48 hours.',
    });
  }

  if (overview.total_views >= 10) {
    const acceptRate = (overview.total_acceptances / overview.total_views) * 100;
    if (acceptRate < 20) {
      insights.push({
        id: 'low-accept-rate',
        tone: 'warning',
        title: `Views are high (${overview.total_views}), but acceptances are ${roundOneDecimal(acceptRate)}%`,
        detail: 'Consider clarifying the task title, adding a clean promotional flyer, or raising credits per performer.',
      });
    }
  }

  if (overview.total_acceptances >= 5) {
    const submitRate = (overview.total_submissions / overview.total_acceptances) * 100;
    if (submitRate < 40) {
      insights.push({
        id: 'low-submit-rate',
        tone: 'info',
        title: `${overview.total_acceptances} accepted vs ${overview.total_submissions} proof submissions`,
        detail: 'Some earners accepted the task without uploading proof yet. Simplify instructions so required proof is crystal clear.',
      });
    }
  }

  if (overview.total_submissions >= 3) {
    const approvalRate = (overview.approved_completions / overview.total_submissions) * 100;
    if (approvalRate >= 80) {
      insights.push({
        id: 'high-approval-quality',
        tone: 'positive',
        title: `${roundOneDecimal(approvalRate)}% submission approval rate`,
        detail: 'Earners are delivering valid proof for your tasks, keeping wasted rejection cycles low.',
      });
    }
  }

  const linkedTasks = tasks.filter((t) => t.has_trackable_link && t.link_clicks_total > 0);
  if (linkedTasks.length > 0) {
    const topLinked = [...linkedTasks].sort((a, b) => b.link_clicks_total - a.link_clicks_total)[0];
    insights.push({
      id: 'strong-link-traffic',
      tone: 'positive',
      title: `Top clicked campaign: ${topLinked.title}`,
      detail: `${topLinked.link_clicks_total.toLocaleString()} human clicks recorded (${topLinked.link_clicks_unique.toLocaleString()} unique visitors, ${topLinked.link_clicks_repeat.toLocaleString()} repeat).`,
    });
  }

  const prev = overview.previous_period;
  if (prev && prev.approved >= 3 && overview.approved_completions < prev.approved * 0.7) {
    insights.push({
      id: 'period-drop',
      tone: 'warning',
      title: 'Approved completions dipped compared to previous period',
      detail: `Approved completions moved from ${prev.approved} in the prior window to ${overview.approved_completions} in this range.`,
    });
  }

  return insights;
}

/**
 * Records a genuine view for a Daily Task once per browser session, excluding bots.
 */
export async function recordTaskViewSafe(taskId?: string | null): Promise<void> {
  if (!taskId || typeof window === 'undefined') return;
  if (isLikelyBotUserAgent(navigator.userAgent)) return;

  try {
    const raw = window.sessionStorage.getItem(VIEWED_TASK_SESSION_KEY);
    const viewed = new Set<string>(raw ? JSON.parse(raw) : []);
    if (viewed.has(taskId)) return;
    viewed.add(taskId);
    window.sessionStorage.setItem(VIEWED_TASK_SESSION_KEY, JSON.stringify(Array.from(viewed).slice(-200)));
  } catch {
    // Continue even if sessionStorage is restricted
  }

  const viewerKey = getOrCreateVisitorToken();
  try {
    await callRpc('record_task_view', {
      p_task_id: taskId,
      p_viewer_key: viewerKey,
    });
  } catch {
    // Non-blocking view telemetry
  }
}

/**
 * Persists a user's task acceptance in Postgres `task_acceptances` so creators can see
 * real Accepted / In Progress analytics in addition to localStorage fast state.
 */
export async function acceptTaskInDatabase(taskId: string, platformUsed?: string): Promise<void> {
  if (!taskId) return;
  try {
    await callRpc('accept_credit_task', {
      p_task_id: taskId,
      p_platform_used: platformUsed || null,
    });
  } catch {
    // Non-blocking acceptance persistence
  }
}

/**
 * Generates or binds a GGD Smart Link (`short_links`) for a Daily Task so website clicks
 * are attributed directly to `task_id` without mixing traffic across other tasks.
 */
export async function createOrBindTaskShortLink(params: {
  userId: string;
  taskId: string;
  rawUrl: string;
  taskTitle: string;
}): Promise<{ finalShareUrl: string; shortLinkId: string | null; slug: string | null }> {
  const { userId, taskId, rawUrl, taskTitle } = params;
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { finalShareUrl: rawUrl, shortLinkId: null, slug: null };
  }

  // Case 1: Creator chose an existing GGD Smart Link (/r/:slug)
  const existingSlug = extractShortSlugFromUrl(trimmed);
  if (existingSlug) {
    const { data: existingLink } = await supabase
      .from('short_links')
      .select('id, slug, target_url, task_id')
      .eq('slug', existingSlug)
      .eq('user_id', userId)
      .maybeSingle();

    if (existingLink) {
      if (!existingLink.task_id) {
        await supabase
          .from('short_links')
          .update({ task_id: taskId })
          .eq('id', existingLink.id)
          .eq('user_id', userId);
        return { finalShareUrl: trimmed, shortLinkId: existingLink.id, slug: existingLink.slug };
      }

      // If that smart link is already bound to a different task, create a dedicated task-scoped link
      // preserving the exact same destination URL so clicks never leak between tasks!
      if (existingLink.task_id !== taskId) {
        const newSlug = `t${Math.random().toString(36).slice(2, 8)}`;
        const { data: cloned } = await supabase
          .from('short_links')
          .insert({
            user_id: userId,
            task_id: taskId,
            slug: newSlug,
            target_url: existingLink.target_url,
            title: `${taskTitle.slice(0, 90)} (Link)`,
            link_type: 'website',
          })
          .select('id, slug')
          .maybeSingle();

        if (cloned?.slug) {
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          await supabase
            .from('tasks')
            .update({ share_url: `${origin}/r/${cloned.slug}` })
            .eq('id', taskId)
            .eq('creator_id', userId);
          return {
            finalShareUrl: `${origin}/r/${cloned.slug}`,
            shortLinkId: cloned.id,
            slug: cloned.slug,
          };
        }
      }
      return { finalShareUrl: trimmed, shortLinkId: existingLink.id, slug: existingLink.slug };
    }
  }

  // Case 2: Creator entered a plain website URL and opted into automatic Smart Link generation
  const normalizedTarget = normalizeWebsiteUrl(trimmed);
  if (!normalizedTarget) {
    return { finalShareUrl: trimmed, shortLinkId: null, slug: null };
  }

  const slug = `t${Math.random().toString(36).slice(2, 8)}`;
  const { data: created, error } = await supabase
    .from('short_links')
    .insert({
      user_id: userId,
      task_id: taskId,
      slug,
      target_url: normalizedTarget,
      title: `${taskTitle.slice(0, 90)} (Daily Task)`,
      link_type: normalizedTarget.includes('wa.me/') ? 'whatsapp' : 'website',
    })
    .select('id, slug')
    .maybeSingle();

  if (error || !created?.slug) {
    return { finalShareUrl: normalizedTarget, shortLinkId: null, slug: null };
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const trackedUrl = `${origin}/r/${created.slug}`;
  await supabase
    .from('tasks')
    .update({ share_url: trackedUrl })
    .eq('id', taskId)
    .eq('creator_id', userId);

  return {
    finalShareUrl: trackedUrl,
    shortLinkId: created.id,
    slug: created.slug,
  };
}
