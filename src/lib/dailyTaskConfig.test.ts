import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DAILY_TASK_CATEGORIES,
  DEFAULT_DAILY_TASK_TYPES,
  canUserMutateDailyTaskConfig,
  computeTaskCountsByTypeAndCategory,
  getCreationAvailableTaskTypes,
  getDiscoveryCategories,
  isTaskTypeEnabledForCreation,
  reorderCategoryList,
  validateCategoryInput,
  validateTaskTypeInput,
  type DailyTaskCategoryRecord,
  type DailyTaskTypeRecord,
} from '@/lib/dailyTaskConfig';
import {
  computeTaskCategoryCounts,
  filterTasksByCategory,
  getTaskCategoryMeta,
  isTaskAvailableForDiscovery,
  resolveTaskCategory,
} from '@/lib/taskCategories';

describe('dailyTaskConfig — Admin Daily Task Type & Category Management', () => {
  it('removes disabled task types from user creation, blocks manipulated submission, and restores when re-enabled', () => {
    const categories = structuredClone(DEFAULT_DAILY_TASK_CATEGORIES);
    const types = structuredClone(DEFAULT_DAILY_TASK_TYPES).map((t) =>
      t.key === 'website_visit' ? { ...t, is_enabled: false } : t,
    );

    const available = getCreationAvailableTaskTypes(types, categories);
    expect(available.some((t) => t.key === 'website_visit')).toBe(false);
    expect(available.some((t) => t.key === 'flyer_link')).toBe(true);

    // Manipulated direct creation attempt with disabled type is rejected
    const blocked = isTaskTypeEnabledForCreation('website_visit', types, categories);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toMatch(/disabled/i);

    // Unknown/fabricated task_type is also rejected
    const unknown = isTaskTypeEnabledForCreation('bogus_injected_type', types, categories);
    expect(unknown.allowed).toBe(false);

    // Re-enabling restores availability automatically
    const reenabled = types.map((t) =>
      t.key === 'website_visit' ? { ...t, is_enabled: true } : t,
    );
    expect(getCreationAvailableTaskTypes(reenabled, categories).some((t) => t.key === 'website_visit')).toBe(true);
    expect(isTaskTypeEnabledForCreation('website_visit', reenabled, categories).allowed).toBe(true);
  });

  it('disabling a category blocks all its task types in creation and removes it from discovery filters while preserving existing tasks', () => {
    const categories = structuredClone(DEFAULT_DAILY_TASK_CATEGORIES).map((c) =>
      c.key === 'youtube_video' ? { ...c, is_enabled: false } : c,
    );
    const types = structuredClone(DEFAULT_DAILY_TASK_TYPES);

    // All YouTube task types removed from creation even if individually enabled
    const available = getCreationAvailableTaskTypes(types, categories);
    expect(available.some((t) => t.category_key === 'youtube_video')).toBe(false);
    expect(isTaskTypeEnabledForCreation('youtube_views', types, categories).allowed).toBe(false);
    expect(isTaskTypeEnabledForCreation('youtube_views', types, categories).reason).toMatch(/category/i);

    // Removed from discovery filters
    const discoveryCats = getDiscoveryCategories(categories, types, { youtube_video: 4 });
    expect(discoveryCats.some((c) => c.key === 'youtube_video')).toBe(false);

    // Existing tasks in disabled type/category remain completely intact for counts & performer discovery
    const existingTask = {
      id: 'existing-yt-1',
      task_type: 'youtube_views',
      is_active: true,
      funded: true,
      creator_id: 'creator-1',
      max_completions: 20,
      completions_count: 5,
      target_state_scope: 'all',
      target_states: [],
    };
    expect(
      isTaskAvailableForDiscovery(existingTask, {
        userId: 'performer-1',
        userProfileState: 'Lagos',
      }),
    ).toBe(true);

    const counts = computeTaskCountsByTypeAndCategory([existingTask], types, categories);
    expect(counts.byType.youtube_views).toEqual({ total: 1, active: 1, paused: 0 });
    expect(counts.byCategory.youtube_video.total).toBe(1);
  });

  it('hides an enabled category from discovery filters when all its types are disabled and 0 tasks exist, but retains it if existing tasks remain', () => {
    const categories = structuredClone(DEFAULT_DAILY_TASK_CATEGORIES);
    const types = structuredClone(DEFAULT_DAILY_TASK_TYPES).map((t) =>
      t.key === 'website_visit' ? { ...t, is_enabled: false } : t,
    );

    const noTasks = getDiscoveryCategories(categories, types, { website_visit: 0 });
    expect(noTasks.some((c) => c.key === 'website_visit')).toBe(false);

    const withExistingTasks = getDiscoveryCategories(categories, types, { website_visit: 2 });
    expect(withExistingTasks.some((c) => c.key === 'website_visit')).toBe(true);
  });

  it('supports adding, renaming (preserving relationships), reordering, and blocking duplicate categories', () => {
    let categories: DailyTaskCategoryRecord[] = structuredClone(DEFAULT_DAILY_TASK_CATEGORIES);
    let types: DailyTaskTypeRecord[] = structuredClone(DEFAULT_DAILY_TASK_TYPES);

    // Duplicate prevention (case-insensitive & whitespace-normalized)
    const dupCheck = validateCategoryInput(categories, { label: '  social  &  flyer ' });
    expect(dupCheck.ok).toBe(false);
    if (!dupCheck.ok) {
      expect(dupCheck.error).toMatch(/already exists/i);
    }

    // Add a new category cleanly
    const validNew = validateCategoryInput(categories, { label: 'Telegram & Communities' });
    expect(validNew.ok).toBe(true);
    if (validNew.ok) {
      categories = [
        ...categories,
        {
          key: validNew.key,
          label: validNew.label,
          short_label: validNew.short_label,
          description: 'Telegram channels and community invites',
          icon_name: 'MessageSquare',
          color_theme: 'indigo',
          display_order: 6,
          is_enabled: true,
          is_system: false,
        },
      ];
    }

    // Add a new task type under the newly created category
    const newTypeCheck = validateTaskTypeInput(types, categories, {
      label: 'Telegram Channel Join',
      category_key: 'telegram_communities',
    });
    expect(newTypeCheck.ok).toBe(true);
    if (newTypeCheck.ok) {
      types = [
        ...types,
        {
          key: newTypeCheck.key,
          label: newTypeCheck.label,
          hint: 'Join Telegram community',
          category_key: newTypeCheck.category_key,
          icon_name: 'Send',
          url_label: 'Telegram invite link',
          is_youtube: false,
          is_timed: false,
          is_enabled: true,
          show_in_creator: true,
          display_order: 11,
          is_system: false,
        },
      ];
    }

    // Rename existing category 'social_promo' -> 'WhatsApp & Social Promo'
    const renameCheck = validateCategoryInput(categories, {
      key: 'social_promo',
      label: 'WhatsApp & Social Promo',
      short_label: 'WhatsApp',
    });
    expect(renameCheck.ok).toBe(true);
    if (renameCheck.ok) {
      categories = categories.map((c) =>
        c.key === 'social_promo'
          ? { ...c, label: renameCheck.label, short_label: renameCheck.short_label }
          : c,
      );
    }

    // Existing tasks still resolve to 'social_promo' and show the renamed label
    const tasks = [
      { id: 't-1', task_type: 'flyer_link', is_active: true },
      { id: 't-2', task_type: 'share', is_active: false },
      { id: 't-3', task_type: 'telegram_channel_join', is_active: true },
    ];
    expect(resolveTaskCategory(tasks[0], types, categories)).toBe('social_promo');
    expect(getTaskCategoryMeta(tasks[0], categories, types).label).toBe('WhatsApp & Social Promo');
    expect(resolveTaskCategory(tasks[2], types, categories)).toBe('telegram_communities');

    const catCounts = computeTaskCategoryCounts(tasks, categories, types);
    expect(catCounts.social_promo).toBe(2);
    expect(catCounts.telegram_communities).toBe(1);
    expect(filterTasksByCategory(tasks, 'telegram_communities', types, categories).map((t) => t.id)).toEqual(['t-3']);

    // Reordering categories changes display_order deterministically
    const reordered = reorderCategoryList(categories, 'telegram_communities', 'up');
    const orderedKeys = getDiscoveryCategories(reordered, types).map((c) => c.key);
    expect(orderedKeys.indexOf('telegram_communities')).toBe(4);
    expect(orderedKeys.indexOf('app_promo')).toBe(5);
  });

  it('authorizes only admin role for mutating task type/category configuration', () => {
    expect(canUserMutateDailyTaskConfig([{ role: 'admin' }])).toBe(true);
    expect(canUserMutateDailyTaskConfig(['admin'])).toBe(true);
    expect(canUserMutateDailyTaskConfig([{ role: 'user' }])).toBe(false);
    expect(canUserMutateDailyTaskConfig([{ role: 'moderator' }])).toBe(false);
    expect(canUserMutateDailyTaskConfig([])).toBe(false);
    expect(canUserMutateDailyTaskConfig(null)).toBe(false);
  });

  it('enforces backend RLS, trigger validation, uniqueness, and Syndicate isolation in SQL migration', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261210000000_admin_daily_task_types_categories.sql',
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    // RLS enabled and restricted to admin role for writes
    expect(sql).toContain('ALTER TABLE public.daily_task_categories ENABLE ROW LEVEL SECURITY;');
    expect(sql).toContain('ALTER TABLE public.daily_task_types ENABLE ROW LEVEL SECURITY;');
    expect(sql).toMatch(/has_role\(auth\.uid\(\),\s*'admin'::public\.app_role\)/);

    // Unique case-insensitive label index prevents duplicate categories
    expect(sql).toContain('idx_daily_task_categories_unique_label_ci');

    // Backend BEFORE INSERT OR UPDATE OF task_type trigger enforces availability
    expect(sql).toContain('CREATE TRIGGER tasks_validate_type_availability_trigger');
    expect(sql).toContain('BEFORE INSERT OR UPDATE OF task_type ON public.tasks');
    expect(sql).toContain('IF TG_OP = \'UPDATE\'');

    // REVOKE PUBLIC/anon on security definer RPCs and trigger function
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.validate_daily_task_type_availability() FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.admin_upsert_daily_task_category');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.admin_reorder_daily_task_categories');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.admin_upsert_daily_task_type');

    // Strictly isolated from Syndicate Tasks
    expect(sql.toLowerCase()).not.toContain('syndicate_');
  });
});
