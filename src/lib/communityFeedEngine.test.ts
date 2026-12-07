import { describe, it, expect } from 'vitest';
import {
  buildFilteredCommunityFeed,
  buildMixedCommunityFeed,
  paginateFeedEntries,
} from '@/lib/communityFeedEngine';

const makeItems = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, idx) => ({
    id: `${prefix}-${idx + 1}`,
    title: `${prefix} item ${idx + 1}`,
    created_at: new Date(Date.UTC(2026, 5, 20, 12, 0 - idx)).toISOString(),
  }));

describe('communityFeedEngine', () => {
  it('mixes posts, tasks, listings, and ads naturally without giant consecutive blocks or adjacent ads', () => {
    const posts = makeItems('post', 14);
    const tasks = makeItems('task', 5);
    const listings = makeItems('listing', 3);
    const ads = makeItems('ad', 4);

    const feed = buildMixedCommunityFeed({ posts, tasks, listings, ads, seed: 42 });

    expect(feed).toHaveLength(14 + 5 + 3 + 4);

    // Every item must be unique by kind + id
    const keys = new Set(feed.map((e) => `${e.kind}:${e.data.id}`));
    expect(keys.size).toBe(feed.length);

    // No consecutive ads while non-ad items existed
    for (let i = 1; i < feed.length; i++) {
      if (feed[i].kind === 'ad' && feed[i - 1].kind === 'ad') {
        throw new Error(`Found adjacent ads at indices ${i - 1} and ${i}`);
      }
    }

    // Ensure tasks are distributed (not all 5 tasks in one consecutive block)
    let maxTaskRun = 0;
    let currentTaskRun = 0;
    let maxPostRun = 0;
    let currentPostRun = 0;
    for (const item of feed) {
      if (item.kind === 'task') {
        currentTaskRun += 1;
        maxTaskRun = Math.max(maxTaskRun, currentTaskRun);
      } else {
        currentTaskRun = 0;
      }
      if (item.kind === 'post') {
        currentPostRun += 1;
        maxPostRun = Math.max(maxPostRun, currentPostRun);
      } else {
        currentPostRun = 0;
      }
    }

    expect(maxTaskRun).toBeLessThan(tasks.length);
    expect(maxPostRun).toBeLessThan(posts.length);

    // Freshness preserved within each bucket
    const postOrder = feed.filter((e) => e.kind === 'post').map((e) => e.data.id);
    expect(postOrder).toEqual(posts.map((p) => p.id));

    const taskOrder = feed.filter((e) => e.kind === 'task').map((e) => e.data.id);
    expect(taskOrder).toEqual(tasks.map((t) => t.id));
  });

  it('deduplicates repeated IDs within the same bucket', () => {
    const posts = [
      { id: 'p1', created_at: '2026-06-20T10:00:00Z' },
      { id: 'p1', created_at: '2026-06-20T10:00:00Z' },
      { id: 'p2', created_at: '2026-06-20T09:00:00Z' },
    ];
    const feed = buildMixedCommunityFeed({ posts, tasks: [], listings: [], ads: [], seed: 10 });
    expect(feed.map((e) => e.data.id)).toEqual(['p1', 'p2']);
  });

  it('strictly isolates single-type filters with zero cross-type leakage', () => {
    const posts = [
      { id: 'p1', content: 'Regular community update', post_type: 'standard', created_at: '2026-06-20T10:00:00Z' },
      { id: 'p2', content: 'Blog article', post_type: 'blog', created_at: '2026-06-20T09:00:00Z' },
    ];
    const tasks = makeItems('task', 3);
    const listings = [
      { id: 'l1', listing_type: 'product', created_at: '2026-06-20T08:00:00Z' },
      { id: 'l2', listing_type: 'service', created_at: '2026-06-20T07:00:00Z' },
    ];
    const ads = makeItems('ad', 2);

    const onlyPosts = buildFilteredCommunityFeed({ posts, tasks, listings, ads, filter: 'posts' });
    expect(onlyPosts).toHaveLength(2);
    expect(onlyPosts.every((e) => e.kind === 'post')).toBe(true);

    const onlyTasks = buildFilteredCommunityFeed({ posts, tasks, listings, ads, filter: 'tasks' });
    expect(onlyTasks).toHaveLength(3);
    expect(onlyTasks.every((e) => e.kind === 'task')).toBe(true);

    const onlyAds = buildFilteredCommunityFeed({ posts, tasks, listings, ads, filter: 'ads' });
    expect(onlyAds).toHaveLength(2);
    expect(onlyAds.every((e) => e.kind === 'ad')).toBe(true);

    const onlyBlogs = buildFilteredCommunityFeed({
      posts,
      tasks,
      listings,
      ads,
      filter: 'blogs',
      isBlogPost: (p) => p.post_type === 'blog',
    });
    expect(onlyBlogs.map((e) => e.data.id)).toEqual(['p2']);

    const onlyProducts = buildFilteredCommunityFeed({ posts, tasks, listings, ads, filter: 'products' });
    expect(onlyProducts.map((e) => e.data.id)).toEqual(['l1']);
  });

  it('paginates incrementally without duplicates or missing items across pages', () => {
    const mixed = buildMixedCommunityFeed({
      posts: makeItems('post', 10),
      tasks: makeItems('task', 4),
      listings: makeItems('listing', 2),
      ads: makeItems('ad', 3),
      seed: 99,
    });

    const page1 = paginateFeedEntries(mixed, 8);
    expect(page1.visible).toHaveLength(8);
    expect(page1.hasMore).toBe(true);
    expect(page1.remainingCount).toBe(11);

    const page2 = paginateFeedEntries(mixed, 16);
    expect(page2.visible).toHaveLength(16);
    expect(page2.hasMore).toBe(true);
    expect(page2.remainingCount).toBe(3);

    const page3 = paginateFeedEntries(mixed, 24);
    expect(page3.visible).toHaveLength(19);
    expect(page3.hasMore).toBe(false);
    expect(page3.remainingCount).toBe(0);

    // Page 1 prefix equals start of Page 3
    expect(page3.visible.slice(0, 8)).toEqual(page1.visible);
  });

  it('places admin-pinned posts at the very top of mixed and filtered feeds sorted by pinned_at desc without duplication', () => {
    const posts = [
      { id: 'newest-normal', content: 'Fresh post', created_at: '2026-06-25T12:00:00Z', is_pinned: false },
      {
        id: 'old-pinned-first',
        content: 'Important announcement',
        created_at: '2026-06-01T08:00:00Z',
        is_pinned: true,
        pinned_at: '2026-06-24T09:00:00Z',
      },
      {
        id: 'older-pinned-newer-pin',
        content: 'Second pinned blog',
        post_type: 'blog',
        created_at: '2026-05-15T08:00:00Z',
        is_pinned: true,
        pinned_at: '2026-06-26T10:00:00Z',
      },
      { id: 'second-normal', content: 'Regular post', created_at: '2026-06-24T12:00:00Z', is_pinned: false },
    ];
    const tasks = makeItems('task', 3);
    const listings = makeItems('listing', 2);
    const ads = makeItems('ad', 2);

    const mixed = buildMixedCommunityFeed({ posts, tasks, listings, ads, seed: 7 });
    // First two entries must strictly be the pinned posts ordered by pinned_at DESC
    expect(mixed[0].kind).toBe('post');
    expect(mixed[0].data.id).toBe('older-pinned-newer-pin');
    expect(mixed[1].kind).toBe('post');
    expect(mixed[1].data.id).toBe('old-pinned-first');

    // Pinned posts must not appear again later in the mixed stream
    const postIdsInMixed = mixed.filter((e) => e.kind === 'post').map((e) => e.data.id);
    expect(postIdsInMixed).toEqual([
      'older-pinned-newer-pin',
      'old-pinned-first',
      'newest-normal',
      'second-normal',
    ]);

    const onlyPosts = buildFilteredCommunityFeed({ posts, tasks, listings, ads, filter: 'posts' });
    expect(onlyPosts.map((e) => e.data.id)).toEqual([
      'older-pinned-newer-pin',
      'old-pinned-first',
      'newest-normal',
      'second-normal',
    ]);
  });
});
