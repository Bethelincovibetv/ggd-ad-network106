import {
  Share2,
  Youtube,
  Globe,
  FileText,
  Smartphone,
  Layers,
  Image as ImageIcon,
  Timer,
  ThumbsUp,
  MessageSquare,
  UserPlus,
  Video,
  Megaphone,
  Sparkles,
  Tag,
  Link2,
  type LucideIcon,
} from 'lucide-react';

export interface DailyTaskCategoryRecord {
  key: string;
  label: string;
  short_label: string;
  description: string;
  icon_name: string;
  color_theme: string;
  display_order: number;
  is_enabled: boolean;
  is_system: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface DailyTaskTypeRecord {
  key: string;
  label: string;
  hint: string;
  category_key: string;
  icon_name: string;
  url_label: string;
  is_youtube: boolean;
  is_timed: boolean;
  is_enabled: boolean;
  show_in_creator: boolean;
  display_order: number;
  is_system: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CategoryThemeStyle {
  key: string;
  label: string;
  badgeClassName: string;
  chipActiveClassName: string;
}

export const CATEGORY_THEME_STYLES: Record<string, CategoryThemeStyle> = {
  orange: {
    key: 'orange',
    label: 'Orange Amber',
    badgeClassName: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-orange-500 to-amber-600 text-white border-transparent',
  },
  red: {
    key: 'red',
    label: 'Crimson Red',
    badgeClassName: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-red-500 to-rose-600 text-white border-transparent',
  },
  blue: {
    key: 'blue',
    label: 'Ocean Blue',
    badgeClassName: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-blue-500 to-indigo-600 text-white border-transparent',
  },
  purple: {
    key: 'purple',
    label: 'Violet Purple',
    badgeClassName: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-purple-500 to-pink-600 text-white border-transparent',
  },
  emerald: {
    key: 'emerald',
    label: 'Emerald Green',
    badgeClassName: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-transparent',
  },
  amber: {
    key: 'amber',
    label: 'Gold Amber',
    badgeClassName: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-amber-500 to-orange-600 text-white border-transparent',
  },
  indigo: {
    key: 'indigo',
    label: 'Indigo',
    badgeClassName: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white border-transparent',
  },
  pink: {
    key: 'pink',
    label: 'Rose Pink',
    badgeClassName: 'bg-pink-500/15 text-pink-600 dark:text-pink-400 border-pink-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-pink-500 to-rose-600 text-white border-transparent',
  },
};

export const TASK_ICON_OPTIONS: Array<{ name: string; label: string; icon: LucideIcon }> = [
  { name: 'Share2', label: 'Share', icon: Share2 },
  { name: 'Image', label: 'Flyer / Image', icon: ImageIcon },
  { name: 'Youtube', label: 'YouTube', icon: Youtube },
  { name: 'Video', label: 'Video', icon: Video },
  { name: 'Timer', label: 'Watch Timer', icon: Timer },
  { name: 'ThumbsUp', label: 'Likes', icon: ThumbsUp },
  { name: 'MessageSquare', label: 'Comments', icon: MessageSquare },
  { name: 'UserPlus', label: 'Subscribers', icon: UserPlus },
  { name: 'Globe', label: 'Website', icon: Globe },
  { name: 'FileText', label: 'Copy / Text', icon: FileText },
  { name: 'Smartphone', label: 'App / Mobile', icon: Smartphone },
  { name: 'Megaphone', label: 'Megaphone', icon: Megaphone },
  { name: 'Sparkles', label: 'Featured', icon: Sparkles },
  { name: 'Tag', label: 'Tag / Offer', icon: Tag },
  { name: 'Link2', label: 'Link', icon: Link2 },
  { name: 'Layers', label: 'Category', icon: Layers },
];

export function resolveDailyTaskIcon(iconName?: string | null): LucideIcon {
  const found = TASK_ICON_OPTIONS.find((item) => item.name === iconName);
  return found ? found.icon : Layers;
}

export function resolveCategoryThemeStyle(colorTheme?: string | null): CategoryThemeStyle {
  if (colorTheme && CATEGORY_THEME_STYLES[colorTheme]) {
    return CATEGORY_THEME_STYLES[colorTheme];
  }
  return CATEGORY_THEME_STYLES.orange;
}

export const DEFAULT_DAILY_TASK_CATEGORIES: DailyTaskCategoryRecord[] = [
  {
    key: 'social_promo',
    label: 'Social & Flyer',
    short_label: 'Social',
    description: 'Share flyers, links & promos on WhatsApp, Facebook & X',
    icon_name: 'Share2',
    color_theme: 'orange',
    display_order: 1,
    is_enabled: true,
    is_system: true,
  },
  {
    key: 'youtube_video',
    label: 'Video & YouTube',
    short_label: 'Video',
    description: 'Watch videos, subscribe, like & comment on YouTube',
    icon_name: 'Youtube',
    color_theme: 'red',
    display_order: 2,
    is_enabled: true,
    is_system: true,
  },
  {
    key: 'website_visit',
    label: 'Website Visits',
    short_label: 'Websites',
    description: 'Visit landing pages, stores & partner websites',
    icon_name: 'Globe',
    color_theme: 'blue',
    display_order: 3,
    is_enabled: true,
    is_system: true,
  },
  {
    key: 'content_copy',
    label: 'Copy & Content',
    short_label: 'Content',
    description: 'Copy marketing captions, pitches & announcements',
    icon_name: 'FileText',
    color_theme: 'purple',
    display_order: 4,
    is_enabled: true,
    is_system: true,
  },
  {
    key: 'app_promo',
    label: 'App & Sign-up',
    short_label: 'Apps',
    description: 'Try mobile apps, register & complete user sign-ups',
    icon_name: 'Smartphone',
    color_theme: 'emerald',
    display_order: 5,
    is_enabled: true,
    is_system: true,
  },
];

export const DEFAULT_DAILY_TASK_TYPES: DailyTaskTypeRecord[] = [
  {
    key: 'flyer_link',
    label: 'Main Flyer & Link',
    hint: 'Users share your promotional flyer and link',
    category_key: 'social_promo',
    icon_name: 'Image',
    url_label: 'Destination link to share',
    is_youtube: false,
    is_timed: false,
    is_enabled: true,
    show_in_creator: true,
    display_order: 1,
    is_system: true,
  },
  {
    key: 'description',
    label: 'Description & Copy',
    hint: 'Users copy & broadcast your text caption/copy',
    category_key: 'content_copy',
    icon_name: 'FileText',
    url_label: 'Optional link to include',
    is_youtube: false,
    is_timed: false,
    is_enabled: true,
    show_in_creator: true,
    display_order: 2,
    is_system: true,
  },
  {
    key: 'share',
    label: 'Full Promo Package',
    hint: 'Users share flyer, description and link',
    category_key: 'social_promo',
    icon_name: 'Share2',
    url_label: 'Link to share',
    is_youtube: false,
    is_timed: false,
    is_enabled: true,
    show_in_creator: true,
    display_order: 3,
    is_system: true,
  },
  {
    key: 'youtube_views',
    label: 'YouTube Views',
    hint: 'Users watch your video in the feed',
    category_key: 'youtube_video',
    icon_name: 'Youtube',
    url_label: 'YouTube video URL',
    is_youtube: true,
    is_timed: true,
    is_enabled: true,
    show_in_creator: true,
    display_order: 4,
    is_system: true,
  },
  {
    key: 'youtube_watch',
    label: 'YouTube Watch Time',
    hint: 'Users watch for a set duration',
    category_key: 'youtube_video',
    icon_name: 'Timer',
    url_label: 'YouTube video URL',
    is_youtube: true,
    is_timed: true,
    is_enabled: true,
    show_in_creator: true,
    display_order: 5,
    is_system: true,
  },
  {
    key: 'youtube_likes',
    label: 'YouTube Likes',
    hint: 'Users watch then like your video',
    category_key: 'youtube_video',
    icon_name: 'ThumbsUp',
    url_label: 'YouTube video URL',
    is_youtube: true,
    is_timed: true,
    is_enabled: true,
    show_in_creator: true,
    display_order: 6,
    is_system: true,
  },
  {
    key: 'youtube_comments',
    label: 'YouTube Comments',
    hint: 'Users watch then comment',
    category_key: 'youtube_video',
    icon_name: 'MessageSquare',
    url_label: 'YouTube video URL',
    is_youtube: true,
    is_timed: true,
    is_enabled: true,
    show_in_creator: true,
    display_order: 7,
    is_system: true,
  },
  {
    key: 'youtube_subscribe',
    label: 'YouTube Subscribers',
    hint: 'Users watch then subscribe',
    category_key: 'youtube_video',
    icon_name: 'UserPlus',
    url_label: 'YouTube channel / video URL',
    is_youtube: true,
    is_timed: true,
    is_enabled: true,
    show_in_creator: true,
    display_order: 8,
    is_system: true,
  },
  {
    key: 'website_visit',
    label: 'Website Visits',
    hint: 'Users visit your website or landing page',
    category_key: 'website_visit',
    icon_name: 'Globe',
    url_label: 'Website URL',
    is_youtube: false,
    is_timed: false,
    is_enabled: true,
    show_in_creator: true,
    display_order: 9,
    is_system: true,
  },
  {
    key: 'app_promo',
    label: 'App & Sign-up Promo',
    hint: 'Users install your app or sign up via link',
    category_key: 'app_promo',
    icon_name: 'Smartphone',
    url_label: 'App store or sign-up URL',
    is_youtube: false,
    is_timed: false,
    is_enabled: true,
    show_in_creator: true,
    display_order: 10,
    is_system: true,
  },
  {
    key: 'youtube',
    label: 'YouTube Video (Legacy)',
    hint: 'Legacy YouTube video watch task',
    category_key: 'youtube_video',
    icon_name: 'Youtube',
    url_label: 'YouTube video URL',
    is_youtube: true,
    is_timed: true,
    is_enabled: true,
    show_in_creator: false,
    display_order: 90,
    is_system: true,
  },
  {
    key: 'video',
    label: 'Video Watch (Legacy)',
    hint: 'Legacy video watch task',
    category_key: 'youtube_video',
    icon_name: 'Video',
    url_label: 'Video URL',
    is_youtube: true,
    is_timed: true,
    is_enabled: true,
    show_in_creator: false,
    display_order: 91,
    is_system: true,
  },
  {
    key: 'social',
    label: 'Social Share (Legacy)',
    hint: 'Legacy social share task',
    category_key: 'social_promo',
    icon_name: 'Share2',
    url_label: 'Link to share',
    is_youtube: false,
    is_timed: false,
    is_enabled: true,
    show_in_creator: false,
    display_order: 92,
    is_system: true,
  },
];

const LEGACY_TYPE_ALIASES: Record<string, string> = {
  social_media: 'social_promo',
  social_share: 'social_promo',
  whatsapp: 'social_promo',
  facebook: 'social_promo',
  instagram: 'social_promo',
  twitter: 'social_promo',
  website: 'website_visit',
  link_visit: 'website_visit',
  traffic: 'website_visit',
  copy: 'content_copy',
  content: 'content_copy',
  content_engagement: 'content_copy',
  app_download: 'app_promo',
  signup: 'app_promo',
  survey: 'app_promo',
};

export function normalizeConfigLabel(raw: string): string {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

export function slugifyConfigKey(raw: string, prefix = 'item'): string {
  const cleaned = normalizeConfigLabel(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
  if (cleaned.length >= 2) return cleaned;
  return `${prefix}_custom`;
}

export function sortCategoriesByDisplayOrder<T extends { display_order: number; label: string }>(
  categories: T[],
): T[] {
  return [...categories].sort((a, b) => {
    const orderDiff = (a.display_order ?? 100) - (b.display_order ?? 100);
    if (orderDiff !== 0) return orderDiff;
    return a.label.localeCompare(b.label);
  });
}

export function sortTaskTypesByDisplayOrder<T extends { display_order: number; label: string }>(
  types: T[],
): T[] {
  return [...types].sort((a, b) => {
    const orderDiff = (a.display_order ?? 100) - (b.display_order ?? 100);
    if (orderDiff !== 0) return orderDiff;
    return a.label.localeCompare(b.label);
  });
}

export function validateCategoryInput(
  existingCategories: DailyTaskCategoryRecord[],
  input: { key?: string | null; label: string; short_label?: string | null },
): { ok: true; key: string; label: string; short_label: string } | { ok: false; error: string } {
  const label = normalizeConfigLabel(input.label);
  if (label.length < 2 || label.length > 60) {
    return { ok: false, error: 'Category name must be between 2 and 60 characters.' };
  }

  const rawShort = normalizeConfigLabel(input.short_label || label);
  const short_label = (rawShort || label).slice(0, 30);

  const key = input.key ? input.key.trim().toLowerCase() : slugifyConfigKey(label, 'cat');
  if (!/^[a-z0-9_]{2,50}$/.test(key)) {
    return {
      ok: false,
      error: 'Category key must be 2–50 lowercase letters, numbers, or underscores.',
    };
  }

  const duplicateLabel = existingCategories.find(
    (c) => normalizeConfigLabel(c.label).toLowerCase() === label.toLowerCase() && c.key !== key,
  );
  if (duplicateLabel) {
    return {
      ok: false,
      error: `Category "${duplicateLabel.label}" already exists. Duplicate categories are not allowed.`,
    };
  }

  if (!input.key) {
    const duplicateKey = existingCategories.find((c) => c.key === key);
    if (duplicateKey) {
      return {
        ok: false,
        error: `A category with key "${key}" already exists (${duplicateKey.label}).`,
      };
    }
  }

  return { ok: true, key, label, short_label };
}

export function validateTaskTypeInput(
  existingTypes: DailyTaskTypeRecord[],
  existingCategories: DailyTaskCategoryRecord[],
  input: { key?: string | null; label: string; category_key: string },
): { ok: true; key: string; label: string; category_key: string } | { ok: false; error: string } {
  const label = normalizeConfigLabel(input.label);
  if (label.length < 2 || label.length > 80) {
    return { ok: false, error: 'Task type name must be between 2 and 80 characters.' };
  }

  const key = input.key ? input.key.trim().toLowerCase() : slugifyConfigKey(label, 'type');
  if (!/^[a-z0-9_]{2,50}$/.test(key)) {
    return {
      ok: false,
      error: 'Task type key must be 2–50 lowercase letters, numbers, or underscores.',
    };
  }

  if (!existingCategories.some((c) => c.key === input.category_key)) {
    return { ok: false, error: 'Please choose an existing category for this task type.' };
  }

  const duplicateLabel = existingTypes.find(
    (t) => normalizeConfigLabel(t.label).toLowerCase() === label.toLowerCase() && t.key !== key,
  );
  if (duplicateLabel) {
    return {
      ok: false,
      error: `Task type "${duplicateLabel.label}" already exists.`,
    };
  }

  if (!input.key && existingTypes.some((t) => t.key === key)) {
    return { ok: false, error: `Task type key "${key}" already exists.` };
  }

  return { ok: true, key, label, category_key: input.category_key };
}

export function isTaskTypeEnabledForCreation(
  taskTypeKey: string | null | undefined,
  types: DailyTaskTypeRecord[],
  categories: DailyTaskCategoryRecord[],
): {
  allowed: boolean;
  reason?: string;
  typeRecord?: DailyTaskTypeRecord;
  categoryRecord?: DailyTaskCategoryRecord;
} {
  const normalized = String(taskTypeKey || '').trim().toLowerCase();
  if (!normalized) {
    return { allowed: false, reason: 'Please select a Daily Task type.' };
  }

  const typeRecord = types.find((t) => t.key === normalized);
  if (!typeRecord) {
    return {
      allowed: false,
      reason: `Task type "${normalized}" is not configured or unavailable.`,
    };
  }

  const categoryRecord = categories.find((c) => c.key === typeRecord.category_key);
  if (!categoryRecord) {
    return {
      allowed: false,
      reason: `Category for "${typeRecord.label}" was not found.`,
      typeRecord,
    };
  }

  if (!categoryRecord.is_enabled) {
    return {
      allowed: false,
      reason: `Category "${categoryRecord.label}" is currently disabled by administrator.`,
      typeRecord,
      categoryRecord,
    };
  }

  if (!typeRecord.is_enabled) {
    return {
      allowed: false,
      reason: `Task type "${typeRecord.label}" is currently disabled by administrator.`,
      typeRecord,
      categoryRecord,
    };
  }

  return { allowed: true, typeRecord, categoryRecord };
}

export function getCreationAvailableTaskTypes(
  types: DailyTaskTypeRecord[],
  categories: DailyTaskCategoryRecord[],
  options: { includeHiddenCreatorTypes?: boolean } = {},
): DailyTaskTypeRecord[] {
  const catEnabledMap = new Map(categories.map((c) => [c.key, c.is_enabled]));
  return sortTaskTypesByDisplayOrder(
    types.filter((t) => {
      if (!t.is_enabled) return false;
      if (!options.includeHiddenCreatorTypes && !t.show_in_creator) return false;
      return catEnabledMap.get(t.category_key) === true;
    }),
  );
}

export function getDiscoveryCategories(
  categories: DailyTaskCategoryRecord[],
  types: DailyTaskTypeRecord[],
  categoryTaskCounts?: Record<string, number>,
): DailyTaskCategoryRecord[] {
  return sortCategoriesByDisplayOrder(
    categories.filter((cat) => {
      if (!cat.is_enabled) return false;
      const hasEnabledType = types.some(
        (t) => t.category_key === cat.key && t.is_enabled && t.show_in_creator !== false,
      );
      if (hasEnabledType) return true;
      // Keep visible only if existing tasks in the current view belong to this category
      return (categoryTaskCounts?.[cat.key] || 0) > 0;
    }),
  );
}

export function reorderCategoryList(
  categories: DailyTaskCategoryRecord[],
  key: string,
  direction: 'up' | 'down',
): DailyTaskCategoryRecord[] {
  const ordered = sortCategoriesByDisplayOrder(categories);
  const idx = ordered.findIndex((c) => c.key === key);
  if (idx === -1) return ordered;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ordered.length) return ordered;

  const copy = [...ordered];
  const temp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = temp;

  return copy.map((item, index) => ({
    ...item,
    display_order: index + 1,
  }));
}

export function resolveCategoryKeyForTask(
  taskOrType: any,
  types: DailyTaskTypeRecord[] = DEFAULT_DAILY_TASK_TYPES,
  categories: DailyTaskCategoryRecord[] = DEFAULT_DAILY_TASK_CATEGORIES,
): string {
  const categoryKeys = new Set(categories.map((c) => c.key));
  const fallbackKey = categories[0]?.key || 'social_promo';

  if (!taskOrType) return fallbackKey;

  if (typeof taskOrType === 'string') {
    const norm = taskOrType.trim().toLowerCase();
    const typeRec = types.find((t) => t.key === norm);
    if (typeRec && categoryKeys.has(typeRec.category_key)) {
      return typeRec.category_key;
    }
    if (norm.startsWith('youtube') && categoryKeys.has('youtube_video')) {
      return 'youtube_video';
    }
    const aliasCat = LEGACY_TYPE_ALIASES[norm];
    if (aliasCat && categoryKeys.has(aliasCat)) return aliasCat;
    return categoryKeys.has(norm) ? norm : fallbackKey;
  }

  const rawType = typeof taskOrType.task_type === 'string' ? taskOrType.task_type.trim().toLowerCase() : '';
  const shareUrl = typeof taskOrType.share_url === 'string' ? taskOrType.share_url.trim().toLowerCase() : '';
  const isYtUrl = shareUrl.includes('youtube.com/') || shareUrl.includes('youtu.be/');

  if (rawType) {
    const typeRec = types.find((t) => t.key === rawType);
    if (typeRec && categoryKeys.has(typeRec.category_key)) {
      if (typeRec.category_key === 'social_promo' && isYtUrl && categoryKeys.has('youtube_video')) {
        return 'youtube_video';
      }
      return typeRec.category_key;
    }
    if (rawType.startsWith('youtube') && categoryKeys.has('youtube_video')) {
      return 'youtube_video';
    }
    const aliasCat = LEGACY_TYPE_ALIASES[rawType];
    if (aliasCat && categoryKeys.has(aliasCat)) {
      if (aliasCat === 'social_promo' && isYtUrl && categoryKeys.has('youtube_video')) {
        return 'youtube_video';
      }
      return aliasCat;
    }
  }

  if (isYtUrl && categoryKeys.has('youtube_video')) {
    return 'youtube_video';
  }

  return fallbackKey;
}

export function computeTaskCountsByTypeAndCategory(
  tasks: Array<{ task_type?: string | null; is_active?: boolean | null; share_url?: string | null }>,
  types: DailyTaskTypeRecord[] = DEFAULT_DAILY_TASK_TYPES,
  categories: DailyTaskCategoryRecord[] = DEFAULT_DAILY_TASK_CATEGORIES,
): {
  byType: Record<string, { total: number; active: number; paused: number }>;
  byCategory: Record<
    string,
    { total: number; active: number; paused: number; typeCount: number; enabledTypeCount: number }
  >;
} {
  const byType: Record<string, { total: number; active: number; paused: number }> = {};
  const byCategory: Record<
    string,
    { total: number; active: number; paused: number; typeCount: number; enabledTypeCount: number }
  > = {};

  for (const t of types) {
    byType[t.key] = { total: 0, active: 0, paused: 0 };
  }
  for (const c of categories) {
    const catTypes = types.filter((t) => t.category_key === c.key);
    byCategory[c.key] = {
      total: 0,
      active: 0,
      paused: 0,
      typeCount: catTypes.length,
      enabledTypeCount: catTypes.filter((t) => t.is_enabled).length,
    };
  }

  for (const task of tasks) {
    const rawType = String(task.task_type || 'share').trim().toLowerCase() || 'share';
    const isActive = task.is_active !== false;

    if (!byType[rawType]) {
      byType[rawType] = { total: 0, active: 0, paused: 0 };
    }
    byType[rawType].total += 1;
    if (isActive) byType[rawType].active += 1;
    else byType[rawType].paused += 1;

    const catKey = resolveCategoryKeyForTask(task, types, categories);
    if (!byCategory[catKey]) {
      byCategory[catKey] = { total: 0, active: 0, paused: 0, typeCount: 0, enabledTypeCount: 0 };
    }
    byCategory[catKey].total += 1;
    if (isActive) byCategory[catKey].active += 1;
    else byCategory[catKey].paused += 1;
  }

  return { byType, byCategory };
}

export function canUserMutateDailyTaskConfig(roles: Array<{ role?: string | null } | string> | null | undefined): boolean {
  if (!Array.isArray(roles)) return false;
  return roles.some((entry) => {
    if (typeof entry === 'string') return entry === 'admin';
    return entry?.role === 'admin';
  });
}
