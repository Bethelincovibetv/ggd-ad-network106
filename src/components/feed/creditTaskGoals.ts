import { Youtube, Timer, ThumbsUp, MessageSquare, UserPlus, Globe, Share2, Image as ImageIcon, FileText, Smartphone, type LucideIcon } from 'lucide-react';
import type { ConcreteTaskCategoryKey } from '@/lib/taskCategories';
import { resolveDailyTaskIcon, type DailyTaskTypeRecord } from '@/lib/dailyTaskConfig';

/** Promotion goals for Credit Tasks. These reuse the existing `tasks` table
 *  (task_type column) — no new task system is introduced. */
export interface CreditTaskGoal {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  categoryKey: ConcreteTaskCategoryKey;
  /** Requires a YouTube URL and renders the native in-feed player. */
  youtube: boolean;
  /** Requires the performer to watch for a duration before the reward unlocks. */
  timed?: boolean;
  urlLabel: string;
}

export const CREDIT_TASK_GOALS: CreditTaskGoal[] = [
  { key: 'flyer_link',       label: 'Main Flyer & Link',  hint: 'Users share your promotional flyer and link', icon: ImageIcon,    categoryKey: 'social_promo',  youtube: false, urlLabel: 'Destination link to share' },
  { key: 'description',      label: 'Description & Copy', hint: 'Users copy & broadcast your text caption/copy', icon: FileText,     categoryKey: 'content_copy',  youtube: false, urlLabel: 'Optional link to include' },
  { key: 'share',            label: 'Full Promo Package', hint: 'Users share flyer, description and link',     icon: Share2,       categoryKey: 'social_promo',  youtube: false, urlLabel: 'Link to share' },
  { key: 'youtube_views',    label: 'YouTube Views',      hint: 'Users watch your video in the feed',          icon: Youtube,      categoryKey: 'youtube_video', youtube: true,  timed: true,  urlLabel: 'YouTube video URL' },
  { key: 'youtube_watch',    label: 'YouTube Watch Time', hint: 'Users watch for a set duration',              icon: Timer,        categoryKey: 'youtube_video', youtube: true,  timed: true,  urlLabel: 'YouTube video URL' },
  { key: 'youtube_likes',    label: 'YouTube Likes',      hint: 'Users watch then like your video',            icon: ThumbsUp,     categoryKey: 'youtube_video', youtube: true,  timed: true,  urlLabel: 'YouTube video URL' },
  { key: 'youtube_comments', label: 'YouTube Comments',   hint: 'Users watch then comment',                    icon: MessageSquare,categoryKey: 'youtube_video', youtube: true,  timed: true,  urlLabel: 'YouTube video URL' },
  { key: 'youtube_subscribe',label: 'YouTube Subscribers',hint: 'Users watch then subscribe',                  icon: UserPlus,     categoryKey: 'youtube_video', youtube: true,  timed: true,  urlLabel: 'YouTube channel / video URL' },
  { key: 'website_visit',    label: 'Website Visits',     hint: 'Users visit your website or landing page',    icon: Globe,        categoryKey: 'website_visit', youtube: false, urlLabel: 'Website URL' },
  { key: 'app_promo',        label: 'App & Sign-up Promo',hint: 'Users install your app or sign up via link',  icon: Smartphone,   categoryKey: 'app_promo',     youtube: false, urlLabel: 'App store or sign-up URL' },
];

export function goalFromDailyTaskType(typeRecord: DailyTaskTypeRecord): CreditTaskGoal {
  const staticMatch = CREDIT_TASK_GOALS.find((g) => g.key === typeRecord.key);
  return {
    key: typeRecord.key,
    label: typeRecord.label,
    hint: typeRecord.hint || staticMatch?.hint || 'Promotional community task',
    icon: staticMatch?.icon || resolveDailyTaskIcon(typeRecord.icon_name),
    categoryKey: typeRecord.category_key,
    youtube: typeRecord.is_youtube,
    timed: typeRecord.is_timed,
    urlLabel: typeRecord.url_label || staticMatch?.urlLabel || 'Destination link',
  };
}

export const findGoal = (key?: string | null) =>
  CREDIT_TASK_GOALS.find(g => g.key === key) || null;

export const isYouTubeGoal = (key?: string | null) =>
  key === 'youtube' || !!findGoal(key)?.youtube;
