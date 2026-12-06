import {
  Share2,
  Youtube,
  Globe,
  FileText,
  Smartphone,
  Layers,
  type LucideIcon,
} from 'lucide-react';
import { isYouTubeCreditTask, getTaskSpotsRemaining } from '@/lib/taskWorkflow';
import { isUserEligibleForTaskByState } from '@/lib/taskStateTargeting';
import {
  type DailyTaskCategoryRecord,
  type DailyTaskTypeRecord,
  DEFAULT_DAILY_TASK_CATEGORIES,
  DEFAULT_DAILY_TASK_TYPES,
  resolveCategoryKeyForTask,
  resolveCategoryThemeStyle,
  resolveDailyTaskIcon,
} from '@/lib/dailyTaskConfig';

export type TaskCategoryKey =
  | 'all'
  | 'social_promo'
  | 'youtube_video'
  | 'website_visit'
  | 'content_copy'
  | 'app_promo'
  | (string & {});

export type ConcreteTaskCategoryKey = Exclude<TaskCategoryKey, 'all'>;

export interface TaskCategoryDefinition {
  key: ConcreteTaskCategoryKey;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  badgeClassName: string;
  chipActiveClassName: string;
  displayOrder?: number;
  isEnabled?: boolean;
}

export const TASK_CATEGORIES: TaskCategoryDefinition[] = [
  {
    key: 'social_promo',
    label: 'Social & Flyer',
    shortLabel: 'Social',
    description: 'Share flyers, links & promos on WhatsApp, Facebook & X',
    icon: Share2,
    badgeClassName: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-orange-500 to-amber-600 text-white border-transparent',
  },
  {
    key: 'youtube_video',
    label: 'Video & YouTube',
    shortLabel: 'Video',
    description: 'Watch videos, subscribe, like & comment on YouTube',
    icon: Youtube,
    badgeClassName: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-red-500 to-rose-600 text-white border-transparent',
  },
  {
    key: 'website_visit',
    label: 'Website Visits',
    shortLabel: 'Websites',
    description: 'Visit landing pages, stores & partner websites',
    icon: Globe,
    badgeClassName: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-blue-500 to-indigo-600 text-white border-transparent',
  },
  {
    key: 'content_copy',
    label: 'Copy & Content',
    shortLabel: 'Content',
    description: 'Copy marketing captions, pitches & announcements',
    icon: FileText,
    badgeClassName: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-purple-500 to-pink-600 text-white border-transparent',
  },
  {
    key: 'app_promo',
    label: 'App & Sign-up',
    shortLabel: 'Apps',
    description: 'Try mobile apps, register & complete user sign-ups',
    icon: Smartphone,
    badgeClassName: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    chipActiveClassName: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-transparent',
  },
];

export const ALL_TASKS_CATEGORY_META = {
  key: 'all' as const,
  label: 'All Tasks',
  shortLabel: 'All',
  icon: Layers,
};

const TASK_TYPE_TO_CATEGORY: Record<string, ConcreteTaskCategoryKey> = {
  // Social & Flyer sharing
  share: 'social_promo',
  flyer_link: 'social_promo',
  social: 'social_promo',
  social_media: 'social_promo',
  social_share: 'social_promo',
  whatsapp: 'social_promo',
  facebook: 'social_promo',
  instagram: 'social_promo',
  twitter: 'social_promo',
  // Video & YouTube
  youtube: 'youtube_video',
  youtube_views: 'youtube_video',
  youtube_watch: 'youtube_video',
  youtube_likes: 'youtube_video',
  youtube_comments: 'youtube_video',
  youtube_subscribe: 'youtube_video',
  video: 'youtube_video',
  // Website visits
  website_visit: 'website_visit',
  website: 'website_visit',
  link_visit: 'website_visit',
  traffic: 'website_visit',
  // Content & Copy
  description: 'content_copy',
  copy: 'content_copy',
  content: 'content_copy',
  content_engagement: 'content_copy',
  // App & Sign-up
  app_promo: 'app_promo',
  app_download: 'app_promo',
  signup: 'app_promo',
  survey: 'app_promo',
};

export function toTaskCategoryDefinition(record: DailyTaskCategoryRecord): TaskCategoryDefinition {
  const theme = resolveCategoryThemeStyle(record.color_theme);
  return {
    key: record.key,
    label: record.label,
    shortLabel: record.short_label,
    description: record.description || '',
    icon: resolveDailyTaskIcon(record.icon_name),
    badgeClassName: theme.badgeClassName,
    chipActiveClassName: theme.chipActiveClassName,
    displayOrder: record.display_order,
    isEnabled: record.is_enabled,
  };
}

/**
 * Resolves any Daily Task record (`tasks.task_type` + YouTube URL inspection)
 * to a canonical discovery & analytics category key.
 */
export function resolveTaskCategory(
  taskOrType: any,
  types?: DailyTaskTypeRecord[],
  categories?: DailyTaskCategoryRecord[],
): ConcreteTaskCategoryKey {
  if (types && types.length > 0 && categories && categories.length > 0) {
    return resolveCategoryKeyForTask(taskOrType, types, categories);
  }

  if (!taskOrType) return 'social_promo';

  if (typeof taskOrType === 'string') {
    const norm = taskOrType.trim().toLowerCase();
    if (norm.startsWith('youtube')) return 'youtube_video';
    return TASK_TYPE_TO_CATEGORY[norm] || 'social_promo';
  }

  const rawType = typeof taskOrType.task_type === 'string' ? taskOrType.task_type.trim().toLowerCase() : '';
  if (rawType && TASK_TYPE_TO_CATEGORY[rawType]) {
    // Even if labeled share/social, an explicit YouTube URL routes to Video & YouTube
    if (TASK_TYPE_TO_CATEGORY[rawType] === 'social_promo' && isYouTubeCreditTask(taskOrType)) {
      return 'youtube_video';
    }
    return TASK_TYPE_TO_CATEGORY[rawType];
  }

  if (isYouTubeCreditTask(taskOrType)) {
    return 'youtube_video';
  }

  return 'social_promo';
}

export function getTaskCategoryMeta(
  taskOrKey: any,
  categories?: DailyTaskCategoryRecord[],
  types?: DailyTaskTypeRecord[],
): TaskCategoryDefinition {
  const dynamicDefs =
    categories && categories.length > 0
      ? categories.map(toTaskCategoryDefinition)
      : TASK_CATEGORIES;

  const key =
    typeof taskOrKey === 'string' && dynamicDefs.some((c) => c.key === taskOrKey)
      ? (taskOrKey as ConcreteTaskCategoryKey)
      : resolveTaskCategory(taskOrKey, types || DEFAULT_DAILY_TASK_TYPES, categories || DEFAULT_DAILY_TASK_CATEGORIES);

  return dynamicDefs.find((c) => c.key === key) || dynamicDefs[0] || TASK_CATEGORIES[0];
}

export function isTaskExpired(task: any, nowMs = Date.now()): boolean {
  if (!task?.expires_at) return false;
  const ts = new Date(task.expires_at).getTime();
  return Number.isFinite(ts) && ts < nowMs;
}

export interface TaskDiscoveryEligibilityContext {
  userId?: string | null;
  userProfileState?: string | null;
  completedIds?: string[];
  myProofs?: Record<string, { status?: string }>;
  acceptedTasks?: Record<string, { status?: string }>;
  nowMs?: number;
}

/**
 * Checks whether a task is genuinely open, active, unexpired, has spots left,
 * and matches the user's registered Nigerian state eligibility.
 */
export function isTaskAvailableForDiscovery(
  task: any,
  ctx: TaskDiscoveryEligibilityContext = {},
): boolean {
  if (!task || !task.id) return false;
  if (task.is_active === false) return false;
  if (task.funded === false) return false;
  if (isTaskExpired(task, ctx.nowMs)) return false;

  const spots = getTaskSpotsRemaining(task);
  if (spots !== null && spots <= 0) return false;

  if (ctx.userId && !task.is_official && task.creator_id === ctx.userId) {
    return false;
  }

  if (ctx.completedIds?.includes(task.id)) return false;
  const proofStatus = ctx.myProofs?.[task.id]?.status;
  if (proofStatus === 'approved' || proofStatus === 'pending') return false;

  const stateCheck = isUserEligibleForTaskByState(
    task,
    ctx.userProfileState ?? null,
    ctx.userId ?? null,
  );
  return stateCheck.eligible;
}

/**
 * Filters a task list by canonical category key while preserving order.
 */
export function filterTasksByCategory<T>(
  tasks: T[],
  category: TaskCategoryKey,
  types?: DailyTaskTypeRecord[],
  categories?: DailyTaskCategoryRecord[],
): T[] {
  if (!category || category === 'all') return tasks;
  return tasks.filter((task) => resolveTaskCategory(task, types, categories) === category);
}

/**
 * Computes accurate per-category counts from an already eligibility-filtered task list.
 */
export function computeTaskCategoryCounts(
  tasks: any[],
  categories?: DailyTaskCategoryRecord[],
  types?: DailyTaskTypeRecord[],
): Record<string, number> {
  const activeCats =
    categories && categories.length > 0 ? categories : DEFAULT_DAILY_TASK_CATEGORIES;

  const counts: Record<string, number> = {
    all: tasks.length,
  };

  for (const cat of activeCats) {
    counts[cat.key] = 0;
  }

  for (const task of tasks) {
    const key = resolveTaskCategory(task, types, categories);
    counts[key] = (counts[key] || 0) + 1;
  }

  return counts;
}
