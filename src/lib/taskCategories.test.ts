import { describe, it, expect } from 'vitest';
import {
  TASK_CATEGORIES,
  computeTaskCategoryCounts,
  filterTasksByCategory,
  isTaskAvailableForDiscovery,
  resolveTaskCategory,
} from '@/lib/taskCategories';

describe('taskCategories', () => {
  it('maps every Daily Task goal and task_type to a canonical discovery category', () => {
    expect(resolveTaskCategory({ task_type: 'flyer_link' })).toBe('social_promo');
    expect(resolveTaskCategory({ task_type: 'share' })).toBe('social_promo');
    expect(resolveTaskCategory({ task_type: 'social' })).toBe('social_promo');

    expect(resolveTaskCategory({ task_type: 'youtube' })).toBe('youtube_video');
    expect(resolveTaskCategory({ task_type: 'youtube_views' })).toBe('youtube_video');
    expect(resolveTaskCategory({ task_type: 'youtube_watch' })).toBe('youtube_video');
    expect(resolveTaskCategory({ task_type: 'youtube_likes' })).toBe('youtube_video');
    expect(resolveTaskCategory({ task_type: 'youtube_comments' })).toBe('youtube_video');
    expect(resolveTaskCategory({ task_type: 'youtube_subscribe' })).toBe('youtube_video');
    // Share task pointing at YouTube URL resolves to youtube_video cleanly
    expect(resolveTaskCategory({ task_type: 'share', share_url: 'https://youtu.be/dQw4w9WgXcQ' })).toBe('youtube_video');

    expect(resolveTaskCategory({ task_type: 'website_visit' })).toBe('website_visit');
    expect(resolveTaskCategory({ task_type: 'description' })).toBe('content_copy');
    expect(resolveTaskCategory({ task_type: 'app_promo' })).toBe('app_promo');
  });

  it('computes accurate category counts and resets cleanly to All Tasks', () => {
    const sampleTasks = [
      { id: 't1', task_type: 'flyer_link' },
      { id: 't2', task_type: 'share' },
      { id: 't3', task_type: 'youtube_subscribe' },
      { id: 't4', task_type: 'website_visit' },
      { id: 't5', task_type: 'description' },
      { id: 't6', task_type: 'app_promo' },
    ];

    const counts = computeTaskCategoryCounts(sampleTasks);
    expect(counts.all).toBe(6);
    expect(counts.social_promo).toBe(2);
    expect(counts.youtube_video).toBe(1);
    expect(counts.website_visit).toBe(1);
    expect(counts.content_copy).toBe(1);
    expect(counts.app_promo).toBe(1);

    const sumConcrete = TASK_CATEGORIES.reduce((acc, c) => acc + counts[c.key], 0);
    expect(sumConcrete).toBe(counts.all);

    expect(filterTasksByCategory(sampleTasks, 'social_promo').map((t) => t.id)).toEqual(['t1', 't2']);
    expect(filterTasksByCategory(sampleTasks, 'youtube_video').map((t) => t.id)).toEqual(['t3']);
    expect(filterTasksByCategory(sampleTasks, 'website_visit').map((t) => t.id)).toEqual(['t4']);
    expect(filterTasksByCategory(sampleTasks, 'content_copy').map((t) => t.id)).toEqual(['t5']);
    expect(filterTasksByCategory(sampleTasks, 'app_promo').map((t) => t.id)).toEqual(['t6']);
    expect(filterTasksByCategory(sampleTasks, 'all').map((t) => t.id)).toEqual(['t1', 't2', 't3', 't4', 't5', 't6']);
  });

  it('strictly preserves Nigerian state targeting and eligibility checks during category discovery', () => {
    const now = Date.UTC(2026, 5, 20, 12, 0, 0);
    const pool = [
      {
        id: 'lagos-social',
        task_type: 'flyer_link',
        is_active: true,
        funded: true,
        creator_id: 'creator-1',
        max_completions: 10,
        completions_count: 2,
        target_state_scope: 'specific',
        target_states: ['Lagos'],
      },
      {
        id: 'abuja-social',
        task_type: 'share',
        is_active: true,
        funded: true,
        creator_id: 'creator-2',
        max_completions: 10,
        completions_count: 1,
        target_state_scope: 'specific',
        target_states: ['FCT - Abuja'],
      },
      {
        id: 'all-states-yt',
        task_type: 'youtube_views',
        is_active: true,
        funded: true,
        creator_id: 'creator-3',
        max_completions: 10,
        completions_count: 5,
        target_state_scope: 'all',
        target_states: [],
      },
      {
        id: 'filled-web',
        task_type: 'website_visit',
        is_active: true,
        funded: true,
        creator_id: 'creator-4',
        max_completions: 5,
        completions_count: 5,
        target_state_scope: 'all',
        target_states: [],
      },
      {
        id: 'expired-copy',
        task_type: 'description',
        is_active: true,
        funded: true,
        creator_id: 'creator-5',
        expires_at: new Date(now - 60_000).toISOString(),
        target_state_scope: 'all',
        target_states: [],
      },
      {
        id: 'unfunded-app',
        task_type: 'app_promo',
        is_active: true,
        funded: false,
        creator_id: 'creator-6',
        target_state_scope: 'all',
        target_states: [],
      },
      {
        id: 'inactive-app',
        task_type: 'app_promo',
        is_active: false,
        funded: true,
        creator_id: 'creator-7',
        target_state_scope: 'all',
        target_states: [],
      },
      {
        id: 'own-task',
        task_type: 'website_visit',
        is_active: true,
        funded: true,
        creator_id: 'user-lagos',
        target_state_scope: 'all',
        target_states: [],
      },
    ];

    const eligibleForLagosUser = pool.filter((t) =>
      isTaskAvailableForDiscovery(t, {
        userId: 'user-lagos',
        userProfileState: 'Lagos',
        nowMs: now,
      }),
    );

    expect(eligibleForLagosUser.map((t) => t.id)).toEqual(['lagos-social', 'all-states-yt']);

    const lagosCounts = computeTaskCategoryCounts(eligibleForLagosUser);
    expect(lagosCounts.all).toBe(2);
    expect(lagosCounts.social_promo).toBe(1);
    expect(lagosCounts.youtube_video).toBe(1);
    expect(lagosCounts.website_visit).toBe(0);
    expect(lagosCounts.content_copy).toBe(0);
    expect(lagosCounts.app_promo).toBe(0);

    // An Abuja user sees Abuja + All States (including tasks created by other users), never Lagos
    const eligibleForAbujaUser = pool.filter((t) =>
      isTaskAvailableForDiscovery(t, {
        userId: 'user-abuja',
        userProfileState: 'FCT',
        nowMs: now,
      }),
    );
    expect(eligibleForAbujaUser.map((t) => t.id)).toEqual(['abuja-social', 'all-states-yt', 'own-task']);
  });
});
