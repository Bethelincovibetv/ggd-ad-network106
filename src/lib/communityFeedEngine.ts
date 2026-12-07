export type FeedContentKind = 'post' | 'task' | 'listing' | 'ad';

export type FeedFilterMode =
  | 'all'
  | 'posts'
  | 'tasks'
  | 'ads'
  | 'blogs'
  | 'featured'
  | 'products'
  | 'sponsored'
  | 'promotions';

export interface FeedEntry<T = any> {
  kind: FeedContentKind;
  created_at: string;
  data: T;
  isBlog?: boolean;
}

export interface BuildMixedFeedInput {
  posts: any[];
  tasks: any[];
  listings: any[];
  ads: any[];
  /** Seed controlling varied cluster cadence; deterministic for a given session/refresh. */
  seed?: number;
}

function createdAtMs(item: { created_at?: string | null }): number {
  const t = item?.created_at ? new Date(item.created_at).getTime() : 0;
  return Number.isFinite(t) ? t : 0;
}

function isPinnedData(data: any): boolean {
  return Boolean(data?.is_pinned);
}

function pinnedAtMs(data: any): number {
  const raw = data?.pinned_at || data?.created_at;
  const t = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(t) ? t : 0;
}

function dedupeAndSortNewest<T extends { id?: string; created_at?: string; is_pinned?: boolean | null; pinned_at?: string | null }>(
  items: T[],
  kind: FeedContentKind,
  isBlogFn?: (item: T) => boolean,
): FeedEntry<T>[] {
  const seen = new Set<string>();
  const out: FeedEntry<T>[] = [];
  for (const item of items) {
    if (!item || item.id == null) continue;
    const key = `${kind}:${String(item.id)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      kind,
      created_at: item.created_at || new Date(0).toISOString(),
      data: item,
      isBlog: isBlogFn ? isBlogFn(item) : false,
    });
  }
  out.sort((a, b) => {
    const aPinned = isPinnedData(a.data);
    const bPinned = isPinnedData(b.data);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    if (aPinned && bPinned) {
      const pinDiff = pinnedAtMs(b.data) - pinnedAtMs(a.data);
      if (pinDiff !== 0) return pinDiff;
    }
    const diff = createdAtMs(b) - createdAtMs(a);
    if (diff !== 0) return diff;
    return String(a.data?.id || '').localeCompare(String(b.data?.id || ''));
  });
  return out;
}

/** Deterministic fast PRNG (Mulberry32) so feed variation is organic yet stable across renders/paging. */
function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1337;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a naturally mixed "All" feed across posts, tasks, ads, and featured listings.
 *
 * Guarantees:
 * - Admin-pinned posts ALWAYS stay pinned to the very top of the feed (ordered by pinned_at DESC).
 * - Zero duplicate `(kind, id)` entries.
 * - Preserves freshness within each bucket (newest items surface early).
 * - Avoids continuous blocks of all posts, all tasks, or all ads while multiple types remain.
 * - Uses varied, non-monotonous cadence (e.g. 1-3 posts between tasks/ads/listings) and never
 *   places two ads back-to-back while non-ad items remain.
 */
export function buildMixedCommunityFeed({
  posts,
  tasks,
  listings,
  ads,
  seed = 2026,
}: BuildMixedFeedInput): FeedEntry[] {
  const sortedPosts = dedupeAndSortNewest(posts, 'post');
  const pinnedPostEntries = sortedPosts.filter((entry) => isPinnedData(entry.data));
  const postQueue = sortedPosts.filter((entry) => !isPinnedData(entry.data));
  const taskQueue = dedupeAndSortNewest(tasks, 'task');
  const listingQueue = dedupeAndSortNewest(listings, 'listing');
  const adQueue = dedupeAndSortNewest(ads, 'ad');

  const queues: Record<FeedContentKind, FeedEntry[]> = {
    post: postQueue,
    task: taskQueue,
    listing: listingQueue,
    ad: adQueue,
  };
  const indices: Record<FeedContentKind, number> = {
    post: 0,
    task: 0,
    listing: 0,
    ad: 0,
  };

  const remaining = (k: FeedContentKind) => queues[k].length - indices[k];
  const hasAny = () =>
    remaining('post') + remaining('task') + remaining('listing') + remaining('ad') > 0;

  const rng = createSeededRng(seed);
  const result: FeedEntry[] = [...pinnedPostEntries];

  const nextPostBurstTarget = () => {
    const r = rng();
    if (r < 0.32) return 1;
    if (r < 0.78) return 2;
    return 3;
  };

  let postBurstTarget = nextPostBurstTarget();
  let consecutiveSame = 0;
  let lastKind: FeedContentKind | null = null;
  let itemsSinceAd = 2; // Allow an ad early, never adjacent
  let itemsSinceTask = 1;

  const pushKind = (k: FeedContentKind) => {
    const entry = queues[k][indices[k]];
    indices[k] += 1;
    result.push(entry);
    if (lastKind === k) {
      consecutiveSame += 1;
    } else {
      lastKind = k;
      consecutiveSame = 1;
    }
    if (k === 'ad') itemsSinceAd = 0;
    else itemsSinceAd += 1;

    if (k === 'task') itemsSinceTask = 0;
    else itemsSinceTask += 1;
  };

  while (hasAny()) {
    const remPost = remaining('post');
    const remTask = remaining('task');
    const remListing = remaining('listing');
    const remAd = remaining('ad');
    const remNonPost = remTask + remListing + remAd;

    // Only one bucket has items left — drain chronologically.
    const activeKinds = (['post', 'task', 'listing', 'ad'] as FeedContentKind[]).filter(
      (k) => remaining(k) > 0,
    );
    if (activeKinds.length === 1) {
      pushKind(activeKinds[0]);
      continue;
    }

    // Decide whether to emit a post or weave in a task / ad / listing.
    const nonPostRatio = remNonPost / Math.max(1, remPost + remNonPost);
    // Keep post burst smaller if there are many tasks/ads/listings so nothing bunches at the tail.
    const effectivePostBurst =
      nonPostRatio > 0.55 ? 1 : nonPostRatio > 0.35 ? Math.min(2, postBurstTarget) : postBurstTarget;

    const shouldEmitPost =
      remPost > 0 &&
      (lastKind !== 'post' || consecutiveSame < effectivePostBurst) &&
      // If we haven't shown any task/ad in the first 3 slots and one exists, weave it in naturally.
      !(result.length >= 2 && itemsSinceTask >= 3 && itemsSinceAd >= 3 && remNonPost > 0);

    if (shouldEmitPost) {
      pushKind('post');
      continue;
    }

    // Choose among remaining non-post types (task, ad, listing), avoiding consecutive ads or monotonous repetition.
    const nonPostCandidates: { kind: FeedContentKind; weight: number }[] = [];

    if (remTask > 0 && !(lastKind === 'task' && consecutiveSame >= 1 && remAd + remListing + remPost > 0)) {
      const freshnessBonus = 1 + Math.min(0.6, remTask / 10);
      const spacingBonus = itemsSinceTask >= 2 ? 1.35 : 0.9;
      nonPostCandidates.push({
        kind: 'task',
        weight: freshnessBonus * spacingBonus * (0.85 + rng() * 0.45),
      });
    }

    if (remAd > 0 && lastKind !== 'ad' && itemsSinceAd >= 2) {
      const adSpacingBonus = itemsSinceAd >= 4 ? 1.3 : 0.85;
      nonPostCandidates.push({
        kind: 'ad',
        weight: adSpacingBonus * (0.75 + rng() * 0.4),
      });
    }

    if (remListing > 0 && !(lastKind === 'listing' && consecutiveSame >= 1)) {
      nonPostCandidates.push({
        kind: 'listing',
        weight: 0.85 * (0.75 + rng() * 0.45),
      });
    }

    if (nonPostCandidates.length > 0) {
      nonPostCandidates.sort((a, b) => b.weight - a.weight);
      pushKind(nonPostCandidates[0].kind);
      postBurstTarget = nextPostBurstTarget();
      continue;
    }

    // Fallback if non-post cooldowns blocked (e.g., only posts and ads remain and last was ad):
    if (remPost > 0) {
      pushKind('post');
      continue;
    }

    // Only tasks / ads / listings remain without posts.
    if (remTask > 0 && (lastKind !== 'task' || remAd + remListing === 0)) {
      pushKind('task');
    } else if (remListing > 0 && (lastKind !== 'listing' || remAd + remTask === 0)) {
      pushKind('listing');
    } else if (remAd > 0) {
      pushKind('ad');
    } else if (remTask > 0) {
      pushKind('task');
    } else {
      pushKind('listing');
    }
  }

  return result;
}

export interface FilterCommunityFeedOptions {
  posts: any[];
  tasks: any[];
  listings: any[];
  ads: any[];
  filter: FeedFilterMode;
  seed?: number;
  isBlogPost?: (post: any) => boolean;
}

/**
 * Produces the feed stream for the selected filter tab.
 * Single-type filters strictly return ONLY matching items (zero leakage).
 */
export function buildFilteredCommunityFeed({
  posts,
  tasks,
  listings,
  ads,
  filter,
  seed = 2026,
  isBlogPost,
}: FilterCommunityFeedOptions): FeedEntry[] {
  switch (filter) {
    case 'posts':
      return dedupeAndSortNewest(posts, 'post', isBlogPost);

    case 'blogs': {
      const blogPosts = isBlogPost ? posts.filter(isBlogPost) : posts;
      return dedupeAndSortNewest(blogPosts, 'post', isBlogPost);
    }

    case 'tasks':
      return dedupeAndSortNewest(tasks, 'task');

    case 'ads':
    case 'sponsored':
      return dedupeAndSortNewest(ads, 'ad');

    case 'featured':
      return dedupeAndSortNewest(listings, 'listing');

    case 'products':
      return dedupeAndSortNewest(
        listings.filter((l) => (l?.listing_type || 'product') === 'product'),
        'listing',
      );

    case 'promotions':
      return buildMixedCommunityFeed({
        posts: [],
        tasks,
        listings,
        ads: [],
        seed,
      });

    case 'all':
    default:
      return buildMixedCommunityFeed({
        posts,
        tasks,
        listings,
        ads,
        seed,
      });
  }
}

/**
 * Computes a stable, deduplicated page slice for incremental loading / infinite scroll.
 */
export function paginateFeedEntries<T extends { kind: FeedContentKind; data: { id?: string } }>(
  entries: T[],
  visibleLimit: number,
): { visible: T[]; hasMore: boolean; remainingCount: number } {
  const safeLimit = Math.max(0, Math.floor(visibleLimit));
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of entries) {
    const key = `${item.kind}:${String(item.data?.id || '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  const visible = unique.slice(0, safeLimit);
  const remainingCount = Math.max(0, unique.length - visible.length);
  return {
    visible,
    hasMore: remainingCount > 0,
    remainingCount,
  };
}
