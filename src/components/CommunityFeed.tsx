import React, { useEffect, useMemo, useRef, useState } from 'react';
import CommunitySearchResults from "@/components/CommunitySearchResults";
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  Image as ImageIcon, Link2, Video, Loader2, Send, Trash2,
  MessageCircle, ThumbsUp, X, Palette, Search, Heart,
  Coins, Gift, Youtube, Share2, ArrowRight, ArrowLeft, PenLine, Megaphone, ExternalLink,
  Store, BookOpen, MoreHorizontal, Edit3, Copy, Eye, Crown, ShoppingBag, Reply, Sparkles,
  ChevronDown, ChevronUp, MessageSquare, CornerDownRight,
  CheckCircle, AlertCircle, Briefcase, Clock, Timer, Bell, CheckCheck, Check, MapPin, Pin, PinOff
} from 'lucide-react';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import {
  CHRISTMAS_CATEGORY,
  CHRISTMAS_WISHES,
  TEMPLATE_CATEGORIES,
  findTemplate,
  extractHashtags,
  getTemplateAnimationClass,
  getVisiblePostTemplates,
  getVisibleTemplateCategories,
  isChristmasSeason,
} from '@/lib/postTemplates';
import EmojiReactionBar from '@/components/EmojiReactionBar';
import GifPickerPopover from '@/components/chat/GifPickerPopover';
import { getOrCreateTaskShareUrl } from '@/lib/taskShare';
import { callRpc } from '@/lib/supabaseRpc';
import { parseDailyTaskRewardResult } from '@/lib/dailyTaskRewards';
import { useFeatureToggles } from '@/hooks/useFeatureToggles';
import { useActivationStatus } from '@/hooks/useActivationStatus';
import CreditTaskComposer, { type CreditTaskPrefill } from '@/components/feed/CreditTaskComposer';
import SponsoredAdCard from '@/components/feed/SponsoredAdCard';
import FeaturedListingCard from '@/components/feed/FeaturedListingCard';
import YouTubeTaskPlayer, { youtubeId } from '@/components/feed/YouTubeTaskPlayer';
import { findGoal, goalFromDailyTaskType } from '@/components/feed/creditTaskGoals';
import { useDailyTaskConfig } from '@/hooks/useDailyTaskConfig';
import type { DailyTaskCategoryRecord, DailyTaskTypeRecord } from '@/lib/dailyTaskConfig';
import { playRewardSound } from '@/lib/soundEffects';
import { parseBlogPost, CommunityBlogPostData } from '@/types/blog';
import BlogFeedCard from '@/components/feed/BlogFeedCard';
import BlogArticleComposer from '@/components/feed/BlogArticleComposer';
import EditPostModal from '@/components/feed/EditPostModal';
import FeedLinkPreview from '@/components/feed/FeedLinkPreview';
import EmbeddedVideoPlayer from '@/components/feed/EmbeddedVideoPlayer';
import { scanTextForMediaUrls, classifyVideoUrl } from '@/utils/urlParser';
import { uploadImageFile } from '@/services/imageUploadService';
import ContactGainFeedCard from '@/components/feed/ContactGainFeedCard';
import {
  recordPostViewRealtime,
  fetchPostViewsBatch,
  formatViewsCount,
  subscribeToViewUpdates,
  getCachedPostViews,
} from '@/services/realtimeViewsService';
import SendGiftModal from '@/components/feed/SendGiftModal';
import SupportersModal from '@/components/feed/SupportersModal';
import { getPostGifts, PostGiftRecord } from '@/services/postGiftService';
import TaskProofSubmitDialog from '@/components/taskproof/TaskProofSubmitDialog';
import TaskWorkstationModal, { AcceptedTaskRecord } from '@/components/TaskWorkstationModal';
import { Badge } from '@/components/ui/badge';
import { YouTubeLogo } from '@/components/icons/YouTubeLogo';
import {
  MyProofInfo,
  TASK_WORKFLOW_UPDATED_EVENT,
  extractYouTubeVideoId,
  getHoursUntilAutoApprove,
  getTaskSpotsRemaining,
  getTaskWorkflowPhase,
  getYouTubeSubscribeUrl,
  isYouTubeCreditTask,
  loadAcceptedTasksFromStorage,
  mergeAcceptedTaskRecord,
  notifyTaskWorkflowUpdated,
  performWorkstationShare,
  reconcileAcceptedTasks,
  safeNonNegativeInt,
  saveAcceptedTasksToStorage,
} from '@/lib/taskWorkflow';
import { formatTaskTargetBadge, isUserEligibleForTaskByState, normalizeTaskStateName } from '@/lib/taskStateTargeting';
import TaskCreatorIdentityChip from '@/components/tasks/TaskCreatorIdentityChip';
import TaskViewBeacon from '@/components/tasks/TaskViewBeacon';
import {
  acceptTaskInDatabase,
  fetchPublicTaskActors,
  recordTaskViewSafe,
  type PublicTaskActor,
} from '@/lib/taskAnalytics';
import ExpandablePostText from '@/components/feed/ExpandablePostText';
import {
  buildFilteredCommunityFeed,
  paginateFeedEntries,
  type FeedFilterMode,
} from '@/lib/communityFeedEngine';
import { getTaskCategoryMeta } from '@/lib/taskCategories';
import { isBannerAdvert, isBannerExpired } from '@/lib/bannerAds';
import {
  buildCommunityPostSharePayload,
  triggerUniversalShare,
  type UniversalSharePayload,
} from '@/lib/universalShare';
import UniversalShareFallbackDialog from '@/components/feed/UniversalShareFallbackDialog';

type FeedFilter = FeedFilterMode;
const FEED_PAGE_SIZE = 12;
const POSTS_BATCH_SIZE = 30;
const PINNED_POSTS_SETTING_KEY = 'pinned_community_posts';

type PinnedFallbackEntry = { id: string; pinned_at: string };

const isMissingPinSchemaError = (error: any): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('is_pinned') ||
    msg.includes('pinned_at') ||
    msg.includes('admin_set_community_post_pinned') ||
    msg.includes('schema cache')
  );
};

const parsePinnedFallbackSetting = (raw: string | null | undefined): Map<string, string> => {
  const map = new Map<string, string>();
  if (!raw) return map;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item.id === 'string' && item.id) {
          map.set(item.id, typeof item.pinned_at === 'string' ? item.pinned_at : new Date().toISOString());
        }
      }
    }
  } catch {
    // Ignore malformed setting
  }
  return map;
};

const serializePinnedFallbackSetting = (map: Map<string, string>): string => {
  const entries: PinnedFallbackEntry[] = Array.from(map.entries()).map(([id, pinned_at]) => ({
    id,
    pinned_at,
  }));
  return JSON.stringify(entries);
};

/** Required watch seconds parsed from the task description, default 30s. */
const requiredWatchSeconds = (task: any) => {
  const m = String(task?.description || '').match(/at least (\d+) seconds/i);
  return m ? parseInt(m[1]) : 30;
};

type Reaction = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'angry';

const REACTIONS: { key: Reaction; emoji: string; label: string }[] = [
  { key: 'like',  emoji: '👍', label: 'Like' },
  { key: 'love',  emoji: '❤️', label: 'Love' },
  { key: 'haha',  emoji: '😂', label: 'Haha' },
  { key: 'wow',   emoji: '😮', label: 'Wow' },
  { key: 'sad',   emoji: '😢', label: 'Sad' },
  { key: 'angry', emoji: '😡', label: 'Angry' },
];

const reactionEmoji = (r: Reaction | null) => REACTIONS.find(x => x.key === r)?.emoji || '👍';

interface PostAuthor {
  user_id: string;
  display_name: string | null;
  business_name: string | null;
  business_logo_url: string | null;
  avatar_url: string | null;
  business_slug: string | null;
  state?: string | null;
}
interface Post {
  id: string;
  user_id: string;
  content: string | null;
  image_url: string | null;
  link_url: string | null;
  video_url: string | null;
  background_template: string | null;
  tags: string[] | null;
  created_at: string;
  updated_at?: string;
  is_pinned?: boolean | null;
  pinned_at?: string | null;
  pinned_by?: string | null;
  author?: PostAuthor;
  reactions: Record<Reaction, number>;
  myReaction: Reaction | null;
  commentCount: number;
}

const ytEmbed = (url: string) => {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
    if (u.hostname.includes('youtube.com')) {
      const id = u.searchParams.get('v');
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (u.hostname.includes('vimeo.com')) return `https://player.vimeo.com/video${u.pathname}`;
  } catch {}
  return null;
};

const timeAgo = (iso: string) => {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60); if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24); if (d < 30) return `${d}d`;
  return new Date(iso).toLocaleDateString();
};

// Rich content renderer preserves active links and hashtags.

// Render content with active hyperlinks and clickable hashtags.
const RichContent: React.FC<{ text: string; onTagClick: (tag: string) => void; className?: string }> = ({ text, onTagClick, className }) => {
  const parts = text.split(/(https?:\/\/[^\s<>'"]+|#[\p{L}0-9_]{2,40})/gu);
  return (
    <span className={className}>
      {parts.map((p, i) => {
        if (p.startsWith('http://') || p.startsWith('https://')) {
          return (
            <a
              key={i}
              href={p}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-blue-600 dark:text-blue-400 font-semibold underline underline-offset-2 break-all inline-flex items-center gap-0.5 mx-0.5 hover:opacity-80 transition-opacity"
            >
              <span>{p}</span>
              <ExternalLink className="h-3 w-3 inline shrink-0 opacity-70" />
            </a>
          );
        }
        if (p.startsWith('#')) {
          const tag = p.slice(1);
          return (
            <button
              key={i}
              onClick={(e) => { e.stopPropagation(); onTagClick(tag.toLowerCase()); }}
              className="text-orange-600 font-semibold hover:underline"
            >
              #{tag}
            </button>
          );
        }
        return <React.Fragment key={i}>{p}</React.Fragment>;
      })}
    </span>
  );
};

interface CommunityFeedProps {
  onNavigate?: (tab: string) => void;
  credits?: number;
  onCreditsUpdate?: (newCredits: number) => void;
}

const CommunityFeed: React.FC<CommunityFeedProps> = ({
  onNavigate,
  credits: creditsProp,
  onCreditsUpdate,
}) => {
  const { isEnabled } = useFeatureToggles();
  const { requireActivation } = useActivationStatus();
  const { categories: liveCategories, taskTypes: liveTaskTypes } = useDailyTaskConfig();
  const [me, setMe] = useState<{ id: string; profile?: PostAuthor } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [pinningPostId, setPinningPostId] = useState<string | null>(null);
  const [taskPosts, setTaskPosts] = useState<any[]>([]);
  const [featuredListings, setFeaturedListings] = useState<any[]>([]);
  const [bannerAds, setBannerAds] = useState<any[]>([]);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [taskComposerOpen, setTaskComposerOpen] = useState(false);
  const [taskPrefill, setTaskPrefill] = useState<CreditTaskPrefill | null>(null);
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>([]);
  const [completedAtMap, setCompletedAtMap] = useState<Record<string, string>>({});
  const [myProofs, setMyProofs] = useState<Record<string, MyProofInfo>>({});
  const [acceptedTasks, setAcceptedTasks] = useState<Record<string, AcceptedTaskRecord>>({});
  const [creatorActors, setCreatorActors] = useState<Record<string, PublicTaskActor>>({});
  const [exchangeRate, setExchangeRate] = useState<number>(0.48);
  const [workstationTask, setWorkstationTask] = useState<any | null>(null);
  const [proofTask, setProofTask] = useState<any | null>(null);
  const [ytActiveTask, setYtActiveTask] = useState<any | null>(null);
  const [ytElapsed, setYtElapsed] = useState(0);
  const [ytHasSubscribed, setYtHasSubscribed] = useState(false);
  const [ytHasLiked, setYtHasLiked] = useState(false);
  const [ytClaiming, setYtClaiming] = useState(false);
  const [claimingYtTaskId, setClaimingYtTaskId] = useState<string | null>(null);
  const [credits, setCredits] = useState(() => safeNonNegativeInt(creditsProp, 0));
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<'normal' | 'blog'>('normal');
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [showLink, setShowLink] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const christmasActive = useMemo(() => isChristmasSeason(), []);
  const visibleTemplateCategories = useMemo(() => getVisibleTemplateCategories(), []);
  const visibleTemplates = useMemo(() => getVisiblePostTemplates(), []);
  const [activeTplCategory, setActiveTplCategory] = useState<string>(visibleTemplateCategories[0] || TEMPLATE_CATEGORIES[0]);
  const [filterQuery, setFilterQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState<any | null>(null);
  const [mixSeed, setMixSeed] = useState<number>(() => Math.floor(Date.now() % 1000000) || 2026);
  const [visibleCount, setVisibleCount] = useState<number>(FEED_PAGE_SIZE);
  const [postsOffset, setPostsOffset] = useState<number>(0);
  const [hasMorePosts, setHasMorePosts] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  const canBlog = isEnabled('blog_creator');

  const feedFilters = useMemo(() => [
    { key: 'all' as FeedFilter, label: 'All' },
    { key: 'posts' as FeedFilter, label: 'Posts' },
    { key: 'tasks' as FeedFilter, label: 'Tasks' },
    { key: 'ads' as FeedFilter, label: 'Ads' },
    ...(canBlog ? [{ key: 'blogs' as FeedFilter, label: '📰 Blogs' }] : []),
    { key: 'featured' as FeedFilter, label: 'Featured' },
    { key: 'products' as FeedFilter, label: 'Products' },
    { key: 'promotions' as FeedFilter, label: 'Promotions' },
  ], [canBlog]);

  useEffect(() => {
    if (!canBlog && feedFilter === 'blogs') {
      setFeedFilter('all');
    }
  }, [canBlog, feedFilter]);

  const handlePostUpdated = (updatedPost: any) => {
    setPosts(prev => prev.map(p => p.id === updatedPost.id ? { ...p, ...updatedPost } : p));
  };

  useEffect(() => {
    if (typeof creditsProp === 'number' && Number.isFinite(creditsProp)) {
      setCredits(safeNonNegativeInt(creditsProp, 0));
    }
  }, [creditsProp]);

  const updateCreditsBalance = (nextValue: number) => {
    const safeVal = safeNonNegativeInt(nextValue, credits);
    setCredits(safeVal);
    onCreditsUpdate?.(safeVal);
  };

  useEffect(() => { init(); }, []);

  // Keep Community Feed task states synced when actions happen in Task Page or dialogs
  useEffect(() => {
    const onWorkflowUpdated = () => {
      if (me?.id) {
        loadTasks(me.id);
      }
    };
    window.addEventListener(TASK_WORKFLOW_UPDATED_EVENT, onWorkflowUpdated);
    return () => window.removeEventListener(TASK_WORKFLOW_UPDATED_EVENT, onWorkflowUpdated);
  }, [me?.id]);

  // Live countdown timer for YouTube Watch & Subscribe dialog
  useEffect(() => {
    if (!ytActiveTask) return;
    const reqSeconds = parseInt(
      ytActiveTask.required_watch_seconds || ytActiveTask.description?.match(/(\d+)\s*sec/i)?.[1] || '30',
      10,
    );
    const interval = setInterval(() => {
      setYtElapsed(prev => {
        if (prev >= reqSeconds) {
          clearInterval(interval);
          return reqSeconds;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [ytActiveTask]);

  // Global "Create" button hooks
  useEffect(() => {
    const openPost = () => { setComposerMode('normal'); setComposerOpen(true); };
    const openBlog = () => {
      if (!isEnabled('blog_creator')) {
        toast.error('Blog Creator is currently disabled by administrator.');
        return;
      }
      setComposerMode('blog');
      setComposerOpen(true);
    };
    const openTask = () => { setTaskPrefill(null); setTaskComposerOpen(true); };
    window.addEventListener('ggd-open-composer', openPost);
    window.addEventListener('ggd-open-blog-composer', openBlog);
    window.addEventListener('ggd-open-task-composer', openTask);
    return () => {
      window.removeEventListener('ggd-open-composer', openPost);
      window.removeEventListener('ggd-open-blog-composer', openBlog);
      window.removeEventListener('ggd-open-task-composer', openTask);
    };
  }, [isEnabled]);

  const init = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('user_id, display_name, business_name, business_logo_url, avatar_url, business_slug, credits, state')
          .eq('user_id', user.id)
          .maybeSingle();
        setMe({ id: user.id, profile: (profile as any) || undefined });
        const dbCredits = safeNonNegativeInt((profile as any)?.credits, 0);
        setCredits(dbCredits);
        onCreditsUpdate?.(dbCredits);

        const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin').maybeSingle();
        setIsAdmin(!!roleData);
      }
      await Promise.allSettled([
        loadFeed(user?.id),
        loadTasks(user?.id),
        loadFeaturedListings(),
        loadBannerAds(),
      ]);
    } catch {
      setLoading(false);
    }
  };

  // Existing Featured Listings surfaced as native feed posts.
  const loadFeaturedListings = async () => {
    try {
      const { data } = await supabase
        .from('business_listings')
        .select('*')
        .eq('is_active', true)
        .eq('is_featured', true)
        .order('created_at', { ascending: false })
        .limit(15);
      const list = data || [];
      const live = list.filter((l: any) => !l.featured_until || new Date(l.featured_until) > new Date());
      const userIds = Array.from(new Set(live.map((l: any) => l.user_id)));
      const { data: profs } = userIds.length
        ? await supabase.from('profiles').select('user_id, business_name, display_name').in('user_id', userIds)
        : { data: [] as any[] };
      const map = new Map((profs || []).map((p: any) => [p.user_id, p]));
      setFeaturedListings(live.map((l: any) => ({
        ...l,
        business_name: map.get(l.user_id)?.business_name || map.get(l.user_id)?.display_name || null,
      })));
    } catch {
      setFeaturedListings([]);
    }
  };

  // Active, approved and unexpired Banner Adverts shown as sponsored posts.
  const loadBannerAds = async () => {
    try {
      const { data } = await supabase
        .from('ads')
        .select('*')
        .eq('is_active', true)
        .eq('approved', true)
        .order('created_at', { ascending: false })
        .limit(20);
      const live = (data || []).filter((a: any) => isBannerAdvert(a) && !isBannerExpired(a));
      setBannerAds(live);
    } catch {
      setBannerAds([]);
    }
  };

  const persistAcceptedTask = (userId: string, taskId: string, patch: Partial<AcceptedTaskRecord>) => {
    setAcceptedTasks(prev => {
      const next = mergeAcceptedTaskRecord(prev, taskId, patch);
      saveAcceptedTasksToStorage(userId, next);
      return next;
    });
  };

  // Credit Tasks surfaced in the Community Feed share the exact Task Page engine:
  // auto-approve 48h expired proofs, load task_completions + task_proof_submissions,
  // and reconcile accepted in-progress drafts across both views.
  const loadTasks = async (userId?: string) => {
    if (!userId) {
      setTaskPosts([]);
      setCompletedTaskIds([]);
      setCompletedAtMap({});
      setMyProofs({});
      setAcceptedTasks({});
      return;
    }

    try {
      const localAccepted = loadAcceptedTasksFromStorage(userId);
      await callRpc('auto_approve_expired_task_proofs', {}).catch(() => {});

    const [
      { data: activeData },
      { data: comps },
      { data: proofs },
      { data: rateRow },
      acceptancesRes,
    ] = await Promise.all([
      supabase
        .from('tasks')
        .select('*')
        .eq('is_active', true)
        .neq('creator_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('task_completions')
        .select('task_id, created_at, tasks(*)')
        .eq('user_id', userId),
      (supabase.from as any)('task_proof_submissions')
        .select('id, task_id, status, rejection_reason, proof_url, proof_text, auto_approved, created_at, reviewed_at, expires_at, tasks(*)')
        .eq('user_id', userId)
        .order('created_at', { ascending: true }),
      supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'credit_exchange_rate')
        .maybeSingle(),
      supabase
        .from('task_acceptances')
        .select('task_id, status, accepted_at, platform_used')
        .eq('user_id', userId),
    ]);

    const parsedRate = Number(rateRow?.value);
    if (Number.isFinite(parsedRate) && parsedRate > 0) {
      setExchangeRate(parsedRate);
    }

    const completedIds: string[] = [];
    const compAtMap: Record<string, string> = {};
    const histMap: Record<string, any> = {};

    (comps || []).forEach((c: any) => {
      if (!c?.task_id) return;
      completedIds.push(c.task_id);
      if (c.created_at) compAtMap[c.task_id] = c.created_at;
      if (c.tasks && c.tasks.creator_id !== userId) histMap[c.task_id] = c.tasks;
    });

    const pm: Record<string, MyProofInfo> = {};
    (proofs || []).forEach((p: any) => {
      if (!p?.task_id) return;
      pm[p.task_id] = {
        status: p.status,
        reason: p.rejection_reason,
        proofUrl: p.proof_url,
        proofText: p.proof_text,
        createdAt: p.created_at,
        expiresAt: p.expires_at,
        reviewedAt: p.reviewed_at,
        autoApproved: p.auto_approved,
      };
      if (p.tasks && p.tasks.creator_id !== userId) histMap[p.task_id] = p.tasks;
    });

    const mergedAcceptedBase: Record<string, AcceptedTaskRecord> = { ...localAccepted };
    if (!acceptancesRes.error && Array.isArray(acceptancesRes.data)) {
      acceptancesRes.data.forEach((acc: any) => {
        if (!acc?.task_id || acc.status !== 'in_progress') return;
        if (!mergedAcceptedBase[acc.task_id]) {
          mergedAcceptedBase[acc.task_id] = {
            status: 'in_progress',
            acceptedAt: acc.accepted_at || new Date().toISOString(),
            platformUsed: acc.platform_used || undefined,
          };
        }
      });
    }

    const knownIds = new Set([
      ...(activeData || []).map((t: any) => t.id),
      ...Object.keys(histMap),
    ]);
    const missingAcceptedIds = Object.keys(mergedAcceptedBase).filter(
      (tid) => mergedAcceptedBase[tid]?.status === 'in_progress' && !knownIds.has(tid),
    );
    if (missingAcceptedIds.length > 0) {
      const { data: extraTasks } = await supabase
        .from('tasks')
        .select('*')
        .in('id', missingAcceptedIds);
      (extraTasks || []).forEach((t: any) => {
        if (t?.id && t.creator_id !== userId) histMap[t.id] = t;
      });
    }

    const mergedMap = new Map<string, any>();
    (activeData || []).forEach((t: any) => {
      if (t?.id) mergedMap.set(t.id, t);
    });
    Object.values(histMap).forEach((t: any) => {
      if (t?.id && !mergedMap.has(t.id)) {
        mergedMap.set(t.id, t);
      }
    });

    const mergedList = Array.from(mergedMap.values());
    const uniqueCompleted = Array.from(new Set(completedIds));
    setTaskPosts(mergedList);
    setCompletedTaskIds(uniqueCompleted);
    setCompletedAtMap(compAtMap);
    setMyProofs(pm);

    const { synced, changed } = reconcileAcceptedTasks(mergedAcceptedBase, uniqueCompleted, pm);
    if (changed) {
      saveAcceptedTasksToStorage(userId, synced);
    }
    setAcceptedTasks(synced);

    const creatorIds = Array.from(
      new Set(mergedList.map((t: any) => t?.creator_id).filter(Boolean)),
    );
    if (creatorIds.length > 0) {
      fetchPublicTaskActors(creatorIds)
        .then((actors) => setCreatorActors((prev) => ({ ...prev, ...actors })))
        .catch(() => {});
    }
    } catch {
      setTaskPosts([]);
    }
  };

  // Step 1 (Task Page workflow): Accept Task -> validate, prevent duplicates, persist assignment, open Workstation / YouTube modal
  const acceptTask = async (task: any) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      toast.error('Please sign in to accept tasks.');
      return;
    }

    if (!requireActivation('accept credit tasks & earn rewards')) return;

    if (completedTaskIds.includes(task.id) || myProofs[task.id]?.status === 'approved') {
      toast.info('You have already completed this task!');
      return;
    }

    if (myProofs[task.id]?.status === 'pending') {
      toast.info('Your proof is already awaiting review.');
      return;
    }

    if (!task.is_official && task.creator_id === user.id) {
      toast.error("You can't complete your own task!");
      return;
    }

    const spotsLeft = getTaskSpotsRemaining(task);
    if (spotsLeft !== null && spotsLeft <= 0) {
      toast.error('This task has reached its maximum number of completions.');
      return;
    }

    const eligibility = isUserEligibleForTaskByState(task, me?.profile?.state, user.id);
    if (!eligibility.eligible) {
      toast.error(eligibility.message || 'This task is not available for your registered state.');
      return;
    }

    if (isYouTubeCreditTask(task)) {
      recordTaskViewSafe(task.id);
      acceptTaskInDatabase(task.id, 'youtube');
      setYtActiveTask(task);
      setYtElapsed(0);
      setYtHasSubscribed(false);
      setYtHasLiked(false);
      return;
    }

    recordTaskViewSafe(task.id);
    acceptTaskInDatabase(task.id);
    const existing = acceptedTasks[task.id];
    persistAcceptedTask(user.id, task.id, {
      status: existing?.status === 'rejected' ? 'rejected' : 'in_progress',
      acceptedAt: existing?.acceptedAt || new Date().toISOString(),
    });
    notifyTaskWorkflowUpdated(task.id);
    setWorkstationTask(task);
  };

  // Step 2 (Task Page workflow): Perform Task via TaskWorkstationModal share triggers
  const handleWorkstationShare = async (task: any, platformKey: string) => {
    await performWorkstationShare(task, platformKey, (taskId, usedPlatform) => {
      if (me?.id) {
        persistAcceptedTask(me.id, taskId, { platformUsed: usedPlatform });
        acceptTaskInDatabase(taskId, usedPlatform);
        notifyTaskWorkflowUpdated(taskId);
      }
    });
  };

  // Step 3 (Task Page workflow): Transition from Workstation -> Screenshot Proof Submission Dialog
  const handleOpenProofFromWorkstation = (task: any) => {
    if (!requireActivation('submit credit task proofs')) return;
    const eligibility = isUserEligibleForTaskByState(task, me?.profile?.state, me?.id);
    if (!eligibility.eligible) {
      toast.error(eligibility.message || 'This task is restricted to another Nigerian state.');
      setWorkstationTask(null);
      return;
    }
    setWorkstationTask(null);
    setProofTask(task);
  };

  const handleYouTubeSubscribeClick = (task: any) => {
    const subUrl = getYouTubeSubscribeUrl(task.share_url, task.channel_url);
    window.open(subUrl, '_blank', 'noopener,noreferrer');
    setYtHasSubscribed(true);
    playRewardSound();
    toast.success('🔔 YouTube channel opened! Confirm subscription on YouTube to earn your reward.');
  };

  const handleYouTubeLikeClick = (task: any) => {
    const videoUrl = task.share_url || 'https://youtube.com';
    window.open(videoUrl, '_blank', 'noopener,noreferrer');
    setYtHasLiked(true);
    toast.info('👍 Video opened on YouTube. Leave a like and comment!');
  };

  // Server-side atomic completion RPC for self-verifying YouTube tasks (identical to Task Page)
  const completeYouTubeTask = async (task: any, fromModal = false) => {
    if (!requireActivation('accept credit tasks & earn rewards')) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      toast.error('Please sign in to claim this task reward.');
      return;
    }
    const eligibility = isUserEligibleForTaskByState(task, me?.profile?.state, user.id);
    if (!eligibility.eligible) {
      toast.error(eligibility.message || 'This task is restricted to another Nigerian state.');
      if (fromModal) setYtActiveTask(null);
      return;
    }
    if (fromModal) setYtClaiming(true);
    else setClaimingYtTaskId(task.id);

    try {
      const { data, error } = await callRpc<any>('complete_credit_task', {
        p_task_id: task.id,
      });
      if (error) {
        toast.error(error.message || 'Could not claim the task reward.');
        return;
      }
      const result = parseDailyTaskRewardResult(data);
      if (!result.success) {
        toast.info(('error' in result ? result.error : undefined) || 'Could not claim the task reward.');
        return;
      }

      const nextBalance = safeNonNegativeInt(
        result.newBalance,
        safeNonNegativeInt(credits, 0) + result.creditsAwarded,
      );
      updateCreditsBalance(nextBalance);
      setCompletedTaskIds(prev => Array.from(new Set([...prev, task.id])));
      persistAcceptedTask(user.id, task.id, { status: 'completed' });
      playRewardSound();
      try { confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } }); } catch {}
      toast.success(`🎉 +${result.creditsAwarded} Credits added to your balance!`);
      if (fromModal) setYtActiveTask(null);
      notifyTaskWorkflowUpdated(task.id);
      await loadTasks(user.id);
    } catch (err: any) {
      toast.error(err.message || 'Could not claim reward');
    } finally {
      if (fromModal) setYtClaiming(false);
      else setClaimingYtTaskId(null);
    }
  };

  const loadFeed = async (userId?: string, append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setVisibleCount(FEED_PAGE_SIZE);
      setMixSeed((prev) => (prev + 7919) % 1000000);
    }

    try {
      const from = append ? postsOffset : 0;
      const to = from + POSTS_BATCH_SIZE - 1;

      const { data: rawPosts } = await supabase
        .from('community_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, to);

      let fallbackPinMap = new Map<string, string>();
      try {
        const { data: settingRow } = await supabase
          .from('app_settings')
          .select('value')
          .eq('key', PINNED_POSTS_SETTING_KEY)
          .maybeSingle();
        fallbackPinMap = parsePinnedFallbackSetting(settingRow?.value);
      } catch {
        // Non-blocking
      }

      let pinnedRawPosts: any[] = [];
      if (!append) {
        try {
          const { data: dbPinned, error: pinQueryErr } = await supabase
            .from('community_posts')
            .select('*')
            .eq('is_pinned', true)
            .order('pinned_at', { ascending: false });

          if (!pinQueryErr && dbPinned) {
            pinnedRawPosts = dbPinned;
          }
        } catch {
          // Schema fallback handled below
        }

        if (fallbackPinMap.size > 0) {
          const existingPinnedIds = new Set(pinnedRawPosts.map((p) => p.id));
          const missingIds = Array.from(fallbackPinMap.keys()).filter((id) => !existingPinnedIds.has(id));
          if (missingIds.length > 0) {
            const { data: fallbackRows } = await supabase
              .from('community_posts')
              .select('*')
              .in('id', missingIds);
            if (fallbackRows) {
              pinnedRawPosts = [...pinnedRawPosts, ...fallbackRows];
            }
          }
        }
      }

      // Merge pinned posts first so older pinned posts are hydrated & ranked immediately
      const combinedById = new Map<string, any>();
      for (const p of pinnedRawPosts) {
        if (!p?.id) continue;
        const fallbackAt = fallbackPinMap.get(p.id);
        combinedById.set(p.id, {
          ...p,
          is_pinned: Boolean(p.is_pinned) || fallbackPinMap.has(p.id),
          pinned_at: p.pinned_at || fallbackAt || null,
        });
      }
      for (const p of rawPosts || []) {
        if (!p?.id) continue;
        const prev = combinedById.get(p.id);
        const fallbackAt = fallbackPinMap.get(p.id);
        combinedById.set(p.id, {
          ...p,
          is_pinned: Boolean(p.is_pinned) || Boolean(prev?.is_pinned) || fallbackPinMap.has(p.id),
          pinned_at: p.pinned_at || prev?.pinned_at || fallbackAt || null,
        });
      }

      const list = Array.from(combinedById.values());
      const batchCount = (rawPosts || []).length;
      const ids = list.map(p => p.id);
      const userIds = Array.from(new Set(list.map(p => p.user_id)));

      const [{ data: authors }, { data: reactions }, { data: comments }] = await Promise.all([
        userIds.length
          ? supabase.from('profiles')
              .select('user_id, display_name, business_name, business_logo_url, avatar_url, business_slug')
              .in('user_id', userIds)
          : Promise.resolve({ data: [] as any[] }),
        ids.length
          ? supabase.from('post_reactions').select('post_id, user_id, reaction').in('post_id', ids)
          : Promise.resolve({ data: [] as any[] }),
        ids.length
          ? supabase.from('post_comments').select('post_id').in('post_id', ids)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const authorMap = new Map((authors || []).map((a: any) => [a.user_id, a]));
      const enriched: Post[] = list.map((p: any) => {
        const counts: Record<Reaction, number> = { like: 0, love: 0, haha: 0, wow: 0, sad: 0, angry: 0 };
        let mine: Reaction | null = null;
        (reactions || []).filter((r: any) => r.post_id === p.id).forEach((r: any) => {
          counts[r.reaction as Reaction] = (counts[r.reaction as Reaction] || 0) + 1;
          if (userId && r.user_id === userId) mine = r.reaction;
        });
        return {
          ...p,
          author: authorMap.get(p.user_id),
          reactions: counts,
          myReaction: mine,
          commentCount: (comments || []).filter((c: any) => c.post_id === p.id).length,
        };
      });

      if (append) {
        setPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const next = [...prev];
          for (const item of enriched) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              next.push(item);
            }
          }
          return next;
        });
        setPostsOffset(from + batchCount);
      } else {
        setPosts(enriched);
        setPostsOffset(batchCount);
      }

      setHasMorePosts(batchCount === POSTS_BATCH_SIZE);
      if (ids.length > 0) {
        fetchPostViewsBatch(ids);
      }
    } catch {
      if (!append) setPosts([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const onPickImage = (f: File | null) => {
    if (!f) { setImageFile(null); setImagePreview(null); return; }
    if (f.size > 5 * 1024 * 1024) { toast.error('Image must be under 5MB'); return; }
    setImageFile(f);
    setImagePreview(URL.createObjectURL(f));
    // Disable template when an image is attached — templates are for text posts.
    setTemplateId(null);
  };

  const submitPost = async () => {
    if (!me) return;
    if (!requireActivation('create community posts')) return;
    const text = content.trim();
    const hasMedia = Boolean(imageFile || imagePreview || linkUrl.trim() || videoUrl.trim());
    if (!text && !hasMedia) {
      toast.error('Add some text, a GIF, an image, a link or a video');
      return;
    }
    setPosting(true);
    try {
      let image_url: string | null = null;
      if (imageFile) {
        image_url = await uploadImageFile(imageFile, 'community');
      } else if (imagePreview && (imagePreview.startsWith('http://') || imagePreview.startsWith('https://') || imagePreview.startsWith('data:') || imagePreview.startsWith('/uploads/'))) {
        image_url = imagePreview;
      }
      const tags = extractHashtags(text);
      // Automatic Link & Video URL Detection
      const mediaScan = scanTextForMediaUrls(text);
      const effectiveVideoUrl = videoUrl.trim() || mediaScan.videoUrl || null;
      const effectiveLinkUrl = linkUrl.trim() || (!effectiveVideoUrl ? mediaScan.linkUrl : null) || null;

      const { error } = await supabase.from('community_posts').insert({
        user_id: me.id,
        content: text || null,
        image_url,
        link_url: effectiveLinkUrl,
        video_url: effectiveVideoUrl,
        background_template: image_url ? null : templateId,
        tags,
      });
      if (error) throw error;
      setContent(''); setLinkUrl(''); setVideoUrl('');
      setShowLink(false); setShowVideo(false);
      setTemplateId(null);
      setImageFile(null);
      setImagePreview(null);
      toast.success('Posted!');
      await loadFeed(me.id);
    } catch (e: any) {
      toast.error(e.message || 'Failed to post');
    } finally {
      setPosting(false);
    }
  };

  const react = async (post: Post, reaction: Reaction) => {
    if (!me) return;
    const same = post.myReaction === reaction;

    setPosts(prev => prev.map(p => {
      if (p.id !== post.id) return p;
      const counts = { ...p.reactions };
      if (p.myReaction) counts[p.myReaction] = Math.max(0, counts[p.myReaction] - 1);
      if (!same) counts[reaction] = (counts[reaction] || 0) + 1;
      return { ...p, reactions: counts, myReaction: same ? null : reaction };
    }));

    if (same) {
      await supabase.from('post_reactions').delete().eq('post_id', post.id).eq('user_id', me.id);
    } else {
      await supabase.from('post_reactions').upsert(
        { post_id: post.id, user_id: me.id, reaction },
        { onConflict: 'post_id,user_id' },
      );
    }
  };

  const deletePost = async (post: Post) => {
    if (!confirm('Delete this post?')) return;
    const { error } = await supabase.from('community_posts').delete().eq('id', post.id);
    if (error) return toast.error(error.message);
    setPosts(prev => prev.filter(p => p.id !== post.id));
    toast.success('Post deleted');
  };

  const togglePinPost = async (post: Post) => {
    if (!isAdmin || !me) {
      toast.error('Only administrators can pin posts.');
      return;
    }

    const nextPinned = !post.is_pinned;
    const nextPinnedAt = nextPinned ? new Date().toISOString() : null;
    const prevSnapshot = posts;

    setPinningPostId(post.id);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              is_pinned: nextPinned,
              pinned_at: nextPinnedAt,
              pinned_by: nextPinned ? me.id : null,
            }
          : p,
      ),
    );

    try {
      let persisted = false;

      // 1. Primary path: security-definer admin RPC
      const rpcRes = await callRpc('admin_set_community_post_pinned', {
        p_post_id: post.id,
        p_pinned: nextPinned,
      });

      if (!rpcRes.error) {
        persisted = true;
      } else if (isMissingPinSchemaError(rpcRes.error)) {
        // 2. Fallback: direct table update with admin RLS
        const { error: updateErr } = await supabase
          .from('community_posts')
          .update({
            is_pinned: nextPinned,
            pinned_at: nextPinnedAt,
            pinned_by: nextPinned ? me.id : null,
          })
          .eq('id', post.id);

        if (!updateErr) {
          persisted = true;
        } else if (isMissingPinSchemaError(updateErr)) {
          // 3. Fallback when remote DB schema hasn't added is_pinned column yet
          const { data: existingRow } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', PINNED_POSTS_SETTING_KEY)
            .maybeSingle();

          const pinMap = parsePinnedFallbackSetting(existingRow?.value);
          if (nextPinned && nextPinnedAt) {
            pinMap.set(post.id, nextPinnedAt);
          } else {
            pinMap.delete(post.id);
          }

          const { error: settingErr } = await supabase
            .from('app_settings')
            .upsert(
              {
                key: PINNED_POSTS_SETTING_KEY,
                value: serializePinnedFallbackSetting(pinMap),
              },
              { onConflict: 'key' },
            );
          if (settingErr) throw settingErr;
          persisted = true;
        } else {
          throw updateErr;
        }
      } else {
        throw rpcRes.error;
      }

      if (persisted) {
        toast.success(
          nextPinned
            ? 'Post pinned to the top of the community!'
            : 'Post unpinned from the top.',
        );
      }
    } catch (err: any) {
      setPosts(prevSnapshot);
      toast.error(err?.message || 'Could not update pin status');
    } finally {
      setPinningPostId(null);
    }
  };

  const visiblePosts = useMemo(() => {
    let list = posts;
    if (activeTag) list = list.filter(p => (p.tags || []).map(t => t.toLowerCase()).includes(activeTag));
    const q = filterQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(p =>
        (p.content || '').toLowerCase().includes(q) ||
        (p.tags || []).some(t => t.toLowerCase().includes(q)) ||
        (p.author?.business_name || p.author?.display_name || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [posts, filterQuery, activeTag]);

  const visibleTasks = useMemo(() => {
    if (activeTag) return [];
    const stateEligible = taskPosts.filter((t) => {
      const isCompletedOrSubmitted =
        completedTaskIds.includes(t.id) ||
        myProofs[t.id]?.status === 'approved' ||
        myProofs[t.id]?.status === 'pending' ||
        myProofs[t.id]?.status === 'rejected';
      if (isCompletedOrSubmitted) return true;
      return isUserEligibleForTaskByState(t, me?.profile?.state, me?.id).eligible;
    });

    const q = filterQuery.trim().toLowerCase();
    if (!q) return stateEligible;
    return stateEligible.filter(t =>
      (t.title || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q));
  }, [taskPosts, completedTaskIds, myProofs, me?.id, me?.profile?.state, filterQuery, activeTag]);

  const visibleListings = useMemo(() => {
    if (activeTag) return [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) return featuredListings;
    return featuredListings.filter(l =>
      (l.title || '').toLowerCase().includes(q) ||
      (l.description || '').toLowerCase().includes(q) ||
      (l.business_name || '').toLowerCase().includes(q));
  }, [featuredListings, filterQuery, activeTag]);

  const visibleAds = useMemo(() => {
    if (activeTag) return [];
    const userStateNorm = normalizeTaskStateName(me?.profile?.state);
    const eligibleAds = bannerAds.filter((a) => {
      if (!isBannerAdvert(a) || isBannerExpired(a)) return false;
      const rawTarget = String(a?.target_state || '').trim();
      if (!rawTarget || /^(all|all nigeria|nigeria|nationwide)$/i.test(rawTarget)) {
        return true;
      }
      const adStateNorm = normalizeTaskStateName(rawTarget);
      if (!adStateNorm) return true;
      return Boolean(userStateNorm && userStateNorm === adStateNorm);
    });
    const q = filterQuery.trim().toLowerCase();
    if (!q) return eligibleAds;
    return eligibleAds.filter(a =>
      (a.title || '').toLowerCase().includes(q) || (a.description || '').toLowerCase().includes(q));
  }, [bannerAds, filterQuery, activeTag, me?.profile?.state]);

  // Naturally interleaved "All" feed or strict single-type filtered feed.
  const feedItems = useMemo(() => {
    return buildFilteredCommunityFeed({
      posts: visiblePosts,
      tasks: visibleTasks,
      listings: visibleListings,
      ads: visibleAds,
      filter: feedFilter,
      seed: mixSeed,
      isBlogPost: (p) => parseBlogPost(p?.content) !== null,
    });
  }, [visiblePosts, visibleTasks, visibleListings, visibleAds, feedFilter, mixSeed]);

  useEffect(() => {
    setVisibleCount(FEED_PAGE_SIZE);
  }, [feedFilter, filterQuery, activeTag]);

  const paginatedFeed = useMemo(
    () => paginateFeedEntries(feedItems, visibleCount),
    [feedItems, visibleCount],
  );

  const canFetchMorePosts =
    hasMorePosts &&
    !activeTag &&
    !filterQuery.trim() &&
    (feedFilter === 'all' || feedFilter === 'posts' || feedFilter === 'blogs');

  const canLoadMore = paginatedFeed.hasMore || canFetchMorePosts;

  const handleLoadMore = async () => {
    if (loading || loadingMore) return;
    if (paginatedFeed.hasMore) {
      setVisibleCount((prev) => prev + FEED_PAGE_SIZE);
      if (paginatedFeed.remainingCount <= FEED_PAGE_SIZE && canFetchMorePosts) {
        await loadFeed(me?.id, true);
      }
      return;
    }
    if (canFetchMorePosts) {
      await loadFeed(me?.id, true);
      setVisibleCount((prev) => prev + FEED_PAGE_SIZE);
    }
  };

  useEffect(() => {
    const node = loadMoreSentinelRef.current;
    if (!node || !canLoadMore || loading || loadingMore) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          handleLoadMore();
        }
      },
      { rootMargin: '240px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  });

  const scrolledHashRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (!hash || !hash.startsWith('#post-') || scrolledHashRef.current === hash) return;
    const targetId = hash.slice(1);
    const el = document.getElementById(targetId);
    if (el) {
      scrolledHashRef.current = hash;
      setTimeout(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }, [paginatedFeed.visible.length]);

  const myAvatar = me?.profile?.business_logo_url || me?.profile?.avatar_url;
  const myName = me?.profile?.business_name || me?.profile?.display_name || 'You';
  const activeTpl = findTemplate(templateId);

  return (
    <div className="max-w-2xl mx-auto space-y-3 sm:space-y-4">
      {/* Colorful 3D Community Search Bar */}
      <div className="space-y-2">
        <div className="relative group p-[2px] rounded-2xl bg-gradient-to-r from-orange-500 via-rose-500 via-purple-600 to-amber-400 shadow-md hover:shadow-xl transition-all duration-300">
          <div className="bg-card/95 backdrop-blur-md rounded-[14px] p-1.5 sm:p-2 flex items-center gap-2 sm:gap-2.5">
            {/* 3D Colorful Icon Badge */}
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-orange-500 via-amber-500 to-rose-600 flex items-center justify-center text-white shadow-md shadow-orange-500/30 shrink-0 group-hover:scale-105 transition-transform">
              <Search className="h-4 w-4 sm:h-4.5 sm:w-4.5 drop-shadow" />
            </div>

            {/* Search Input */}
            <div className="relative flex-1 min-w-0">
              <Input
                value={filterQuery}
                onChange={e => setFilterQuery(e.target.value)}
                placeholder="Search community posts, merchants, products, #deals, #lagos…"
                className="h-9 sm:h-10 border-0 bg-transparent text-xs sm:text-sm font-medium focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground/70 px-1"
              />
            </div>

            {/* Active Tag or Clear or Search Trigger */}
            <div className="flex items-center gap-1.5 shrink-0">
              {activeTag && (
                <button
                  type="button"
                  onClick={() => setActiveTag(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 bg-orange-100 dark:bg-orange-950/60 dark:text-orange-400 border border-orange-300 dark:border-orange-800 px-2 py-1 rounded-full shadow-xs hover:bg-orange-200 transition-colors"
                >
                  #{activeTag} <X className="h-3 w-3" />
                </button>
              )}

              {filterQuery && (
                <button
                  type="button"
                  onClick={() => setFilterQuery('')}
                  className="h-7 w-7 rounded-lg bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center text-xs transition-colors"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                className="hidden sm:inline-flex items-center gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs px-3 py-2 rounded-xl shadow-sm active:scale-95 transition-all cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Search</span>
              </button>
            </div>
          </div>
        </div>

        {/* Colorful Trending Search Chips / Topic Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 text-xs">
          <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground/80 flex items-center gap-1 shrink-0 mr-0.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse"></span>
            Trending:
          </span>

          {[
            { label: '🔥 All Deals', query: 'deal' },
            { label: '🛍️ Storefronts', query: 'product' },
            { label: '💼 Services', query: 'service' },
            { label: '🇳🇬 #Lagos', tag: 'lagos' },
            { label: '💰 Credit Tasks', filter: 'tasks' as FeedFilter },
            { label: '💎 Verified', query: 'verified' },
            ...(canBlog ? [{ label: '📰 Blog Articles', filter: 'blogs' as FeedFilter }] : []),
          ].map((chip, chipIdx) => (
            <button
              key={chipIdx}
              type="button"
              onClick={() => {
                if (chip.tag) {
                  setActiveTag(chip.tag);
                  setFilterQuery('');
                } else if (chip.filter) {
                  setFeedFilter(chip.filter);
                  setFilterQuery('');
                  setActiveTag(null);
                } else if (chip.query) {
                  setFilterQuery(chip.query);
                  setActiveTag(null);
                }
              }}
              className="shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-muted/50 hover:bg-gradient-to-r hover:from-orange-500/15 hover:to-amber-500/15 hover:text-orange-600 border border-border/60 hover:border-orange-500/40 text-foreground/80 transition-all active:scale-95"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      <CommunitySearchResults query={filterQuery} onClose={() => setFilterQuery('')} />

      {/* Composer (hidden until authenticated user session resolves) */}
      {!loading && me && (
        <Card className="border border-border/80 shadow-sm overflow-hidden bg-card rounded-2xl">
          {/* Top Post Type Selector Bar */}
          <div className="flex items-center justify-between border-b border-border/60 bg-muted/20 px-3 py-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setComposerMode('normal')}
                className={`flex items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-xl transition-all ${
                  composerMode === 'normal'
                    ? 'bg-orange-500 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                }`}
              >
                <PenLine className="h-3.5 w-3.5" />
                <span>Create Post</span>
              </button>

              {canBlog && (
                <button
                  type="button"
                  onClick={() => setComposerMode('blog')}
                  className={`flex items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-xl transition-all ${
                    composerMode === 'blog'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-purple-600 dark:text-purple-400 hover:bg-purple-500/10'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Blog Article</span>
                  <span className={`inline-flex items-center gap-0.5 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded-full ${
                    composerMode === 'blog' ? 'bg-amber-400 text-amber-950' : 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-2xs'
                  }`}>
                    <Crown className="h-2.5 w-2.5 fill-current" />
                    VIP
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => { setTaskPrefill(null); setTaskComposerOpen(true); }}
                className="flex items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-xl text-green-700 dark:text-green-400 hover:bg-green-500/10 transition-colors"
              >
                <Coins className="h-3.5 w-3.5" />
                <span>Credit Task</span>
                <span className="text-[9px] font-black uppercase tracking-wider bg-green-600 text-white px-1.5 py-0.2 rounded-full">
                  Earn
                </span>
              </button>

              {christmasActive && (
                <button
                  type="button"
                  onClick={() => {
                    setComposerMode('normal');
                    setShowTemplatePicker(true);
                    setActiveTplCategory(CHRISTMAS_CATEGORY);
                    if (!activeTpl || activeTpl.seasonal !== 'christmas') {
                      setTemplateId('xmas-snowfall');
                    }
                  }}
                  className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl transition-all ${
                    activeTpl?.seasonal === 'christmas' || (showTemplatePicker && activeTplCategory === CHRISTMAS_CATEGORY)
                      ? 'bg-gradient-to-r from-red-600 to-emerald-700 text-white shadow-sm'
                      : 'text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/15 border border-red-500/20'
                  }`}
                >
                  <span>🎄</span>
                  <span>Christmas Wishes</span>
                </button>
              )}
            </div>

            {composerMode === 'blog' && (
              <button
                type="button"
                onClick={() => setComposerMode('normal')}
                className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 font-medium"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Quick Post
              </button>
            )}
          </div>

          <CardContent className="p-3 sm:p-4 space-y-3">
            {composerMode === 'blog' ? (
              <BlogArticleComposer
                userId={me.id}
                authorProfile={me.profile}
                onSuccess={() => {
                  setComposerMode('normal');
                  loadFeed(me.id);
                }}
                onCancel={() => setComposerMode('normal')}
              />
            ) : (
              <>
                <div className="flex gap-3 items-start">
                  <Avatar className="h-10 w-10 flex-shrink-0 ring-2 ring-border/50">
                    {myAvatar && <AvatarImage src={myAvatar} alt={myName} />}
                    <AvatarFallback className="bg-gradient-to-br from-orange-500 to-red-600 text-white text-sm font-bold">
                      {myName[0]?.toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  {activeTpl && !imagePreview ? (
                    <div
                      className={`flex-1 rounded-2xl flex items-center justify-center min-h-[140px] p-4 relative overflow-hidden shadow-inner ${getTemplateAnimationClass(activeTpl)}`}
                      style={{ background: activeTpl.background }}
                    >
                      <textarea
                        value={content}
                        onChange={e => setContent(e.target.value)}
                        placeholder={activeTpl.seasonal === 'christmas' ? 'Write a Merry Christmas wish or pick one below… 🎄' : 'Type something inspiring…'}
                        rows={3}
                        maxLength={300}
                        className={`relative z-[1] w-full bg-transparent border-0 outline-none text-center font-bold text-lg sm:text-xl resize-none placeholder:opacity-70 ${activeTpl.textColor}`}
                      />
                      <button
                        onClick={() => setTemplateId(null)}
                        type="button"
                        className="absolute top-2 right-2 z-10 bg-black/50 hover:bg-black/70 text-white rounded-full p-1 transition-colors"
                        aria-label="Remove template"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <Textarea
                      value={content}
                      onChange={e => setContent(e.target.value)}
                      placeholder={`What's on your mind, ${myName.split(' ')[0]}? Share updates, tips, offers or #hashtags...`}
                      rows={2}
                      className="flex-1 resize-none border-border/70 bg-muted/20 focus-visible:bg-background rounded-xl text-sm"
                      maxLength={2000}
                    />
                  )}
                </div>

                {imagePreview && (
                  <div className="relative rounded-2xl overflow-hidden border border-border/70 shadow-sm group">
                    <img loading="lazy" src={imagePreview} alt="Attached upload" className="w-full max-h-80 object-cover" />
                    <button
                      onClick={() => onPickImage(null)}
                      className="absolute top-2 right-2 bg-black/70 hover:bg-black text-white rounded-full p-1.5 transition-colors shadow"
                      type="button"
                      aria-label="Remove image"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {showLink && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 bg-muted/40 p-2 rounded-xl border border-border/60">
                      <Link2 className="h-4 w-4 text-blue-600 shrink-0" />
                      <Input
                        placeholder="https://your-website.com or article link"
                        value={linkUrl}
                        onChange={e => setLinkUrl(e.target.value)}
                        className="h-8 text-xs bg-background"
                      />
                      <button type="button" onClick={() => { setShowLink(false); setLinkUrl(''); }} className="text-muted-foreground p-1">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {linkUrl.trim().length > 3 && (
                      <FeedLinkPreview url={linkUrl.trim()} isInteractive={false} className="border border-blue-500/40 shadow-xs" />
                    )}
                  </div>
                )}

                {showVideo && (
                  <div className="flex items-center gap-2 bg-muted/40 p-2 rounded-xl border border-border/60">
                    <Video className="h-4 w-4 text-red-600 shrink-0" />
                    <Input
                      placeholder="YouTube / Vimeo video URL"
                      value={videoUrl}
                      onChange={e => setVideoUrl(e.target.value)}
                      className="h-8 text-xs bg-background"
                    />
                    <button type="button" onClick={() => { setShowVideo(false); setVideoUrl(''); }} className="text-muted-foreground p-1">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Template picker */}
                {showTemplatePicker && !imagePreview && (
                  <div className="border border-border/60 rounded-2xl p-3 bg-muted/30 space-y-2.5">
                    <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                      {visibleTemplateCategories.map(cat => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setActiveTplCategory(cat)}
                          className={`flex-shrink-0 text-[11px] font-bold px-3 py-1 rounded-full transition-colors ${
                            activeTplCategory === cat
                              ? cat === CHRISTMAS_CATEGORY
                                ? 'bg-gradient-to-r from-red-600 to-emerald-700 text-white'
                                : 'bg-orange-500 text-white'
                              : 'bg-background text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                      <button
                        type="button"
                        onClick={() => setTemplateId(null)}
                        className={`aspect-square rounded-xl border-2 flex items-center justify-center text-[10px] font-bold transition-all ${
                          !templateId ? 'border-orange-500 text-orange-500 bg-orange-500/10' : 'border-border text-muted-foreground'
                        }`}
                      >
                        Standard
                      </button>
                      {visibleTemplates.filter(t => t.category === activeTplCategory).map(t => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTemplateId(t.id)}
                          className={`aspect-square rounded-xl border-2 overflow-hidden relative transition-transform hover:scale-105 ${getTemplateAnimationClass(t)} ${
                            templateId === t.id ? 'border-orange-500 ring-2 ring-orange-300' : 'border-transparent'
                          }`}
                          style={{ background: t.background }}
                          title={t.name}
                        >
                          <span className={`relative z-[1] absolute inset-x-0 bottom-0 text-[9px] font-bold py-0.5 bg-black/45 text-center ${t.textColor}`}>
                            {t.name}
                          </span>
                        </button>
                      ))}
                    </div>

                    {christmasActive && (activeTplCategory === CHRISTMAS_CATEGORY || activeTpl?.seasonal === 'christmas') && (
                      <div className="pt-2 border-t border-border/50 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black text-foreground flex items-center gap-1">
                            🎁 Christmas Wishes <span className="font-normal text-muted-foreground">(Tap to fill post)</span>
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {CHRISTMAS_WISHES.map((wish) => (
                            <button
                              key={wish.id}
                              type="button"
                              onClick={() => {
                                setContent(wish.text);
                                if (!activeTpl || activeTpl.seasonal !== 'christmas') {
                                  setTemplateId(wish.suggestedTemplateId);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-gradient-to-r from-red-500/10 via-amber-500/10 to-emerald-500/10 hover:from-red-500/20 hover:to-emerald-500/20 border border-red-500/25 text-foreground transition-all text-left"
                            >
                              {wish.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Facebook-style Action Toolbar */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60 flex-wrap">
                  <div className="flex items-center gap-1 flex-wrap">
                    <input
                      type="file"
                      ref={fileRef}
                      accept="image/*,image/gif,.gif"
                      className="hidden"
                      onChange={e => onPickImage(e.target.files?.[0] || null)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 rounded-xl hover:bg-green-500/10 text-foreground"
                      onClick={() => fileRef.current?.click()}
                    >
                      <ImageIcon className="h-4 w-4 mr-1.5 text-green-600" />
                      <span className="text-xs font-semibold">Photo</span>
                    </Button>
                    <GifPickerPopover
                      onSelectGif={(gifUrl) => {
                        setImagePreview(gifUrl);
                        setImageFile(null);
                        setTemplateId(null);
                        toast.success('Animated GIF attached!');
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 rounded-xl hover:bg-orange-500/10 text-foreground"
                      onClick={() => {
                        if (onNavigate) {
                          onNavigate('directory');
                        } else {
                          window.location.href = '/directory';
                        }
                      }}
                      title="Explore products, services & verified merchants"
                    >
                      <Store className="h-4 w-4 mr-1.5 text-orange-600" />
                      <span className="text-xs font-semibold">Marketplace</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 rounded-xl hover:bg-fuchsia-500/10 text-foreground"
                      onClick={() => setShowTemplatePicker(s => !s)}
                    >
                      <Palette className="h-4 w-4 mr-1.5 text-fuchsia-500" />
                      <span className="text-xs font-semibold">Color Theme</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 rounded-xl hover:bg-blue-500/10 text-foreground"
                      onClick={() => setShowLink(s => !s)}
                    >
                      <Link2 className="h-4 w-4 mr-1.5 text-blue-600" />
                      <span className="text-xs font-semibold">Link</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2.5 rounded-xl hover:bg-red-500/10 text-foreground"
                      onClick={() => setShowVideo(s => !s)}
                    >
                      <Video className="h-4 w-4 mr-1.5 text-red-600" />
                      <span className="text-xs font-semibold">Video</span>
                    </Button>
                  </div>

                  <Button
                    onClick={submitPost}
                    disabled={posting || (!content.trim() && !imagePreview && !linkUrl && !videoUrl)}
                    size="sm"
                    className="bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold rounded-full px-5 shadow-sm h-8"
                  >
                    {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Send className="h-3.5 w-3.5 mr-1.5" /> Post</>}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Feed filters */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none">
        {feedFilters.map(f => (
          <button
            key={f.key}
            onClick={() => setFeedFilter(f.key)}
            className={`shrink-0 px-3.5 h-9 rounded-full text-[12px] font-bold border transition-colors ${
              feedFilter === f.key
                ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white border-transparent'
                : 'bg-muted/40 text-muted-foreground border-border/60 hover:border-orange-500/50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Daily Contact Gain Spotlight Card */}
      {feedFilter === 'all' && isEnabled('contact_gain') && (
        <ContactGainFeedCard onOpenContactHub={() => onNavigate?.('contact-gain')} />
      )}

      {/* Feed */}
      {loading ? (
        <div className="text-center py-12"><Loader2 className="h-6 w-6 animate-spin mx-auto text-orange-500" /></div>
      ) : paginatedFeed.visible.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-8 text-center text-muted-foreground text-sm">
            {filterQuery || activeTag
              ? 'No posts match your search.'
              : feedFilter === 'tasks'
              ? 'No eligible Daily Tasks right now.'
              : feedFilter === 'ads' || feedFilter === 'sponsored'
              ? 'No active sponsored adverts right now.'
              : 'No posts yet. Be the first to share!'}
          </CardContent>
        </Card>
      ) : (
        <>
          {paginatedFeed.visible.map(item => item.kind === 'listing' ? (
            <FeaturedListingCard key={`listing-${item.data.id}`} listing={item.data} />
          ) : item.kind === 'ad' ? (
            <SponsoredAdCard key={`ad-${item.data.id}`} ad={item.data} currentUserId={me?.id || null} />
          ) : item.kind === 'post' ? (
            (() => {
              const blogData = parseBlogPost(item.data.content);
              if (blogData) {
                return (
                  <BlogFeedCard
                    key={`post-${item.data.id}`}
                    post={item.data}
                    blog={blogData}
                    currentUserId={me?.id || null}
                    isAdmin={isAdmin}
                    onReact={react}
                    onDelete={deletePost}
                    onEdit={(p) => setEditingPost(p)}
                    onTogglePin={togglePinPost}
                    pinningPostId={pinningPostId}
                    onPromote={(p) => {
                      setTaskPrefill({
                        title: (blogData.title || 'Promote my blog').slice(0, 80),
                        description: blogData.subtitle || blogData.title || '',
                        url: '',
                        flyer_url: blogData.cover_image || p.image_url || null,
                        goal: 'share',
                      });
                      setTaskComposerOpen(true);
                    }}
                    timeAgoStr={timeAgo(item.data.created_at)}
                  />
                );
              }
              return (
                <PostCard
                  key={`post-${item.data.id}`}
                  post={item.data}
                  currentUserId={me?.id || null}
                  isAdmin={isAdmin}
                  currentUserCredits={credits}
                  currentUserName={myName}
                  currentUserAvatar={myAvatar}
                  onCreditsUpdated={(newBal) => updateCreditsBalance(newBal)}
                  onNavigateToFunding={() => onNavigate?.('funding')}
                  onReact={react}
                  onDelete={deletePost}
                  onEdit={(p) => setEditingPost(p)}
                  onTogglePin={togglePinPost}
                  pinningPostId={pinningPostId}
                  onTagClick={(t) => { setActiveTag(t); setFilterQuery(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  onImageOpen={(url) => setLightboxUrl(url)}
                  onPromote={(p) => {
                    setTaskPrefill({
                      title: (p.content || 'Promote my post').slice(0, 80),
                      description: p.content || '',
                      url: p.link_url || p.video_url || '',
                      flyer_url: p.image_url || null,
                      goal: p.video_url ? 'youtube_views' : p.link_url ? 'website_visit' : 'share',
                    });
                    setTaskComposerOpen(true);
                  }}
                />
              );
            })()
          ) : (
            <TaskFeedCard
              key={`task-${item.data.id}`}
              task={item.data}
              creatorActor={creatorActors[item.data.creator_id] || null}
              currentUserId={me?.id || null}
              completed={completedTaskIds.includes(item.data.id) || myProofs[item.data.id]?.status === 'approved'}
              completedAtIso={completedAtMap[item.data.id] || myProofs[item.data.id]?.reviewedAt || null}
              proofInfo={myProofs[item.data.id]}
              acceptedRecord={acceptedTasks[item.data.id]}
              exchangeRate={exchangeRate}
              claimingYt={claimingYtTaskId === item.data.id}
              liveCategories={liveCategories}
              liveTaskTypes={liveTaskTypes}
              onAccept={acceptTask}
              onOpenWorkstation={(t) => setWorkstationTask(t)}
              onOpenSubmitProof={(t) => {
                if (!requireActivation('submit credit task proofs')) return;
                setProofTask(t);
              }}
              onNativeYouTubeComplete={(t) => completeYouTubeTask(t, false)}
            />
          ))}

          {canLoadMore && (
            <div ref={loadMoreSentinelRef} className="pt-2 pb-4 flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="rounded-full h-10 px-6 text-xs font-bold border-border/80 bg-card hover:bg-muted"
              >
                {loadingMore ? (
                  <><Loader2 className="h-3.5 w-3.5 mr-2 animate-spin text-orange-500" /> Loading more…</>
                ) : (
                  <>Load more feed items</>
                )}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Inline Credit Task creation from the feed */}
      <CreditTaskComposer
        open={taskComposerOpen}
        onClose={() => setTaskComposerOpen(false)}
        credits={credits}
        prefill={taskPrefill}
        onCreated={(c) => { updateCreditsBalance(c); notifyTaskWorkflowUpdated(); init(); }}
      />

      {/* Task Page Dedicated Job Workstation Modal */}
      <TaskWorkstationModal
        task={workstationTask}
        isOpen={!!workstationTask}
        onClose={() => setWorkstationTask(null)}
        onSubmitProof={handleOpenProofFromWorkstation}
        onShare={handleWorkstationShare}
        exchangeRate={exchangeRate}
        taskState={workstationTask ? acceptedTasks[workstationTask.id] : undefined}
        creatorActor={workstationTask ? creatorActors[workstationTask.creator_id] || null : null}
      />

      {/* Task Page Screenshot Proof Submission Dialog */}
      <TaskProofSubmitDialog
        task={proofTask}
        onClose={() => setProofTask(null)}
        onSubmitted={(id) => {
          const nowIso = new Date().toISOString();
          const expiresIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
          setMyProofs(prev => ({
            ...prev,
            [id]: {
              ...prev[id],
              status: 'pending',
              reason: null,
              createdAt: nowIso,
              expiresAt: expiresIso,
            },
          }));
          if (me?.id) {
            persistAcceptedTask(me.id, id, {
              status: 'submitted',
              submittedAt: nowIso,
              rejectionReason: undefined,
            });
          }
          notifyTaskWorkflowUpdated(id);
          loadTasks(me?.id);
        }}
      />

      {/* Task Page Dedicated YouTube Watch & Subscribe Modal */}
      <Dialog open={!!ytActiveTask} onOpenChange={o => { if (!o) setYtActiveTask(null); }}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-3xl border border-red-500/30 bg-card shadow-2xl">
          {ytActiveTask && (() => {
            const ytId = extractYouTubeVideoId(ytActiveTask.share_url);
            const reqSeconds = parseInt(
              ytActiveTask.required_watch_seconds || ytActiveTask.description?.match(/(\d+)\s*sec/i)?.[1] || '30',
              10,
            );
            const isWatchComplete = ytElapsed >= reqSeconds;
            const canClaim = isWatchComplete || ytHasSubscribed;
            const progressPercent = Math.min(100, Math.round((ytElapsed / Math.max(1, reqSeconds)) * 100));

            return (
              <div className="flex flex-col">
                <div className="bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="bg-white/20 p-1.5 rounded-xl backdrop-blur-xs">
                        <YouTubeLogo className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold leading-tight">YouTube Growth Task</h3>
                        <p className="text-[11px] text-white/80">Watch, Subscribe & Earn Credits</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 bg-white/20 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20">
                      <Coins className="h-3.5 w-3.5 text-yellow-300" />
                      <span className="text-xs font-bold text-white">+{ytActiveTask.reward_credits} Credits</span>
                    </div>
                  </div>
                  <p className="text-xs font-semibold text-white/95 mt-2 line-clamp-1">{ytActiveTask.title}</p>
                </div>

                <div className="relative aspect-video w-full bg-black">
                  {ytId ? (
                    <iframe
                      src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1&enablejsapi=1`}
                      title={ytActiveTask.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground p-4 text-center">
                      <YouTubeLogo className="h-10 w-10 mb-2 opacity-50" />
                      <p className="text-xs">Direct YouTube Link</p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => window.open(ytActiveTask.share_url, '_blank', 'noopener,noreferrer')}
                        className="mt-2 text-xs h-8 gap-1.5 text-white bg-white/10 hover:bg-white/20"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open on YouTube
                      </Button>
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-3.5 bg-card">
                  <div className="bg-muted/40 rounded-2xl p-3 border border-border/50">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                        <Timer className={`h-3.5 w-3.5 ${isWatchComplete ? 'text-emerald-500' : 'text-red-500 animate-pulse'}`} />
                        Watch Progress: {ytElapsed}s / {reqSeconds}s
                      </span>
                      <span className={`font-bold ${isWatchComplete ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                        {isWatchComplete ? '✓ Watch Met' : `${reqSeconds - ytElapsed}s left`}
                      </span>
                    </div>
                    <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${isWatchComplete ? 'bg-emerald-500' : 'bg-red-500'}`}
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      onClick={() => handleYouTubeSubscribeClick(ytActiveTask)}
                      className={`h-11 rounded-2xl font-bold text-xs gap-1.5 transition-all shadow-xs ${
                        ytHasSubscribed
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/20'
                      }`}
                    >
                      <YouTubeLogo className="h-4 w-4" />
                      {ytHasSubscribed ? (
                        <span className="flex items-center gap-1"><CheckCheck className="h-3.5 w-3.5" /> Subscribed ✓</span>
                      ) : (
                        <span className="flex items-center gap-1"><Bell className="h-3.5 w-3.5 animate-bounce" /> Subscribe</span>
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleYouTubeLikeClick(ytActiveTask)}
                      className={`h-11 rounded-2xl font-bold text-xs gap-1.5 transition-all ${
                        ytHasLiked ? 'border-blue-500/50 text-blue-600 bg-blue-50/50 dark:bg-blue-950/20' : ''
                      }`}
                    >
                      <ThumbsUp className={`h-4 w-4 ${ytHasLiked ? 'text-blue-600 fill-blue-600' : 'text-muted-foreground'}`} />
                      {ytHasLiked ? 'Liked & Commented ✓' : 'Like & Comment'}
                    </Button>
                  </div>

                  <Button
                    disabled={!canClaim || ytClaiming}
                    onClick={() => completeYouTubeTask(ytActiveTask, true)}
                    className={`w-full h-12 rounded-2xl font-bold text-sm shadow-md transition-all ${
                      canClaim
                        ? 'bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white shadow-emerald-500/25'
                        : 'bg-muted text-muted-foreground cursor-not-allowed'
                    }`}
                  >
                    {ytClaiming ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Claiming Credits...</>
                    ) : canClaim ? (
                      <><Sparkles className="h-4 w-4 mr-2" /> Claim +{ytActiveTask.reward_credits} Credits Reward</>
                    ) : (
                      <>Watch {reqSeconds - ytElapsed}s or Click Subscribe to Unlock</>
                    )}
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Image lightbox */}
      <Dialog open={!!lightboxUrl} onOpenChange={(o) => !o && setLightboxUrl(null)}>
        <DialogContent className="max-w-5xl p-0 bg-black border-0">
          {lightboxUrl && (
            <img loading="lazy" src={lightboxUrl} alt="" className="w-full h-auto max-h-[90vh] object-contain" />
          )}
        </DialogContent>
      </Dialog>

      {/* Post & Blog Editor Modal */}
      <EditPostModal
        open={!!editingPost}
        onOpenChange={(open) => {
          if (!open) setEditingPost(null);
        }}
        post={editingPost}
        onPostUpdated={handlePostUpdated}
      />
    </div>
  );
};

interface PostCardProps {
  post: Post;
  currentUserId: string | null;
  isAdmin?: boolean;
  currentUserCredits?: number;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  onCreditsUpdated?: (newBalance: number) => void;
  onNavigateToFunding?: () => void;
  onReact: (p: Post, r: Reaction) => void;
  onDelete: (p: Post) => void;
  onEdit?: (p: Post) => void;
  onTogglePin?: (p: Post) => void;
  pinningPostId?: string | null;
  onTagClick: (tag: string) => void;
  onImageOpen: (url: string) => void;
  /** Convert this community post into a paid Credit Task. */
  onPromote?: (post: Post) => void;
}

interface TaskFeedCardProps {
  task: any;
  creatorActor?: PublicTaskActor | null;
  currentUserId: string | null;
  completed: boolean;
  completedAtIso?: string | null;
  proofInfo?: MyProofInfo;
  acceptedRecord?: AcceptedTaskRecord;
  exchangeRate: number;
  claimingYt: boolean;
  liveCategories?: DailyTaskCategoryRecord[];
  liveTaskTypes?: DailyTaskTypeRecord[];
  onAccept: (task: any) => void;
  onOpenWorkstation: (task: any) => void;
  onOpenSubmitProof: (task: any) => void;
  onNativeYouTubeComplete: (task: any) => void;
}

const TaskFeedCard: React.FC<TaskFeedCardProps> = ({
  task,
  creatorActor,
  currentUserId,
  completed,
  completedAtIso,
  proofInfo,
  acceptedRecord,
  exchangeRate,
  claimingYt,
  liveCategories,
  liveTaskTypes,
  onAccept,
  onOpenWorkstation,
  onOpenSubmitProof,
  onNativeYouTubeComplete,
}) => {
  const vid = task.share_url ? youtubeId(task.share_url) : null;
  const isYouTubeTask = isYouTubeCreditTask(task);
  const typeRec = liveTaskTypes?.find((t) => t.key === String(task.task_type || '').toLowerCase());
  const goal = typeRec ? goalFromDailyTaskType(typeRec) : findGoal(task.task_type);
  const categoryMeta = getTaskCategoryMeta(task, liveCategories, liveTaskTypes);
  const CategoryIcon = categoryMeta.icon;
  const needSecs = requiredWatchSeconds(task);
  const [eligible, setEligible] = React.useState(false);
  const [copiedText, setCopiedText] = React.useState(false);

  const phase = getTaskWorkflowPhase(
    task,
    currentUserId,
    completed ? [task.id] : [],
    proofInfo ? { [task.id]: proofInfo } : {},
    acceptedRecord ? { [task.id]: acceptedRecord } : {},
  );
  const isPendingReview = phase === 'pending_review';
  const isRejected = phase === 'rejected';
  const isInProgress = phase === 'in_progress';
  const spotsLeft = getTaskSpotsRemaining(task);
  const hoursUntilAutoApprove = getHoursUntilAutoApprove(proofInfo?.expiresAt);
  const rewardCredits = safeNonNegativeInt(task.reward_credits, 5);
  const rewardNaira = rewardCredits * (exchangeRate || 0.48);

  const handleCopyDescription = () => {
    const text = [task.title, task.description, task.share_url].filter(Boolean).join('\n\n');
    navigator.clipboard.writeText(text);
    setCopiedText(true);
    toast.success('📋 Task copy text copied to clipboard!');
    setTimeout(() => setCopiedText(false), 2500);
  };

  return (
    <Card
      className={`shadow-sm overflow-hidden rounded-xl border ${
        completed
          ? 'border-emerald-500/35'
          : isRejected
          ? 'border-red-500/40'
          : isInProgress || isPendingReview
          ? 'border-amber-500/40'
          : isYouTubeTask
          ? 'border-red-500/30'
          : 'border-orange-500/30'
      }`}
    >
      <CardContent className="p-0">
        <TaskViewBeacon taskId={task.id} disabled={!!currentUserId && currentUserId === task.creator_id} />
        {!task.is_official && task.creator_id && (
          <div className="px-3.5 pt-3 pb-2 border-b border-border/50 bg-muted/20">
            <TaskCreatorIdentityChip
              actor={creatorActor}
              compact
              prefix="Created by"
            />
          </div>
        )}
        {/* Header with Task Page status indicator */}
        <div className="px-3.5 pt-3 pb-2 flex items-start gap-2.5">
          <div
            className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
              completed
                ? 'bg-emerald-500/15 text-emerald-500'
                : isRejected
                ? 'bg-red-500/15 text-red-500'
                : isInProgress || isPendingReview
                ? 'bg-amber-500/15 text-amber-500'
                : isYouTubeTask
                ? 'bg-red-500/15 text-red-500'
                : 'bg-gradient-to-br from-orange-500 to-amber-600 text-white'
            }`}
          >
            {completed ? (
              <CheckCircle className="h-4 w-4" />
            ) : isRejected ? (
              <AlertCircle className="h-4 w-4" />
            ) : isInProgress || isPendingReview ? (
              <Briefcase className="h-4 w-4" />
            ) : isYouTubeTask ? (
              <Youtube className="h-4 w-4" />
            ) : (
              <Gift className="h-4 w-4" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="font-bold text-[13px] text-foreground leading-tight break-words">
                {task.title}
              </p>
              <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-green-500/15 text-green-600 dark:text-green-400 shrink-0">
                EARN CREDITS
              </span>
              <span
                className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border inline-flex items-center gap-1 shrink-0 ${categoryMeta.badgeClassName}`}
              >
                <CategoryIcon className="h-2.5 w-2.5 shrink-0" />
                {categoryMeta.label}
              </span>
            </div>
            <div className="flex items-center flex-wrap gap-2 mt-1 text-[11px] text-muted-foreground tabular-nums">
              <span>{timeAgo(task.created_at)}</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                +{rewardCredits} cr (₦{rewardNaira.toLocaleString()})
              </span>
              {goal && goal.label !== categoryMeta.label && <span>· {goal.label}</span>}
              {(() => {
                const targetBadge = formatTaskTargetBadge(task);
                return (
                  <span
                    title={targetBadge.fullList}
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 ${
                      targetBadge.isTargeted
                        ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    <MapPin className="h-2.5 w-2.5 shrink-0" />
                    {targetBadge.label}
                  </span>
                );
              })()}
              {spotsLeft !== null && !completed && !isPendingReview && (
                <span className="text-[10px] bg-muted/60 px-2 py-0.5 rounded-full">
                  {spotsLeft} spot{spotsLeft !== 1 ? 's' : ''} left
                </span>
              )}
            </div>
          </div>

          {completed ? (
            <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 shrink-0 text-[11px] font-semibold">
              Done ✓
            </Badge>
          ) : isPendingReview ? (
            <Badge className="bg-amber-500/15 text-amber-500 border-amber-500/30 shrink-0 text-[11px] font-semibold">
              Under review ⏳
            </Badge>
          ) : isInProgress ? (
            <Badge className="bg-amber-500/15 text-amber-500 border-amber-500/30 shrink-0 text-[11px] font-semibold">
              ⏳ In Progress
            </Badge>
          ) : null}
        </div>

        {/* Description / Ad Copy */}
        {task.description && (
          <div className="mx-3.5 mb-2.5 bg-muted/40 rounded-xl p-2.5 border border-border/40 space-y-1.5">
            <ExpandablePostText
              key={`task-desc-${task.id}`}
              itemKey={`task-desc-${task.id}`}
              text={task.description}
              maxChars={220}
              maxLines={4}
              className="text-[12.5px] whitespace-pre-wrap break-words leading-snug text-foreground"
            />
            <div className="flex items-center justify-between pt-1 border-t border-border/30">
              <span className="text-[9.5px] text-muted-foreground">Promotion text copy</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 text-[10px] px-2 text-purple-600 hover:text-purple-700 bg-purple-500/10 hover:bg-purple-500/20 rounded-md font-semibold"
                onClick={handleCopyDescription}
              >
                {copiedText ? <Check className="h-3 w-3 mr-1 text-green-600" /> : <Copy className="h-3 w-3 mr-1" />}
                {copiedText ? 'Copied!' : 'Copy Text'}
              </Button>
            </div>
          </div>
        )}

        {/* Media: inline YouTube player when video ID exists, else flyer image */}
        {isYouTubeTask && vid ? (
          <YouTubeTaskPlayer
            videoId={vid}
            requiredSeconds={needSecs}
            disabled={completed}
            onEligible={() => setEligible(true)}
          />
        ) : task.flyer_url ? (
          <img
            loading="lazy"
            src={task.flyer_url}
            alt={task.title}
            className="w-full max-h-[420px] object-cover"
          />
        ) : null}

        {/* Task Page Exact Workflow Actions */}
        <div className="p-3.5 space-y-2.5">
          {completed ? (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-emerald-500 font-semibold tabular-nums">
                <CheckCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  +{rewardCredits} cr (₦{rewardNaira.toLocaleString()}) credited
                  {proofInfo?.autoApproved ? ' · Auto-approved (48h)' : ' · Verified'}
                </span>
              </div>
              {completedAtIso && (
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {new Date(completedAtIso).toLocaleDateString()}
                </span>
              )}
            </div>
          ) : isPendingReview ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 text-amber-500 font-semibold min-w-0">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {hoursUntilAutoApprove !== null
                      ? `Awaiting review · Auto-approves in ${hoursUntilAutoApprove}h`
                      : 'Proof submitted — awaiting creator or 48h auto-approval'}
                  </span>
                </div>
                <span className="text-[10.5px] font-bold text-amber-500 tabular-nums shrink-0">
                  +{rewardCredits} cr (₦{rewardNaira.toLocaleString()}) clearing
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-amber-500/20">
                <div className="flex items-center gap-2 min-w-0">
                  {proofInfo?.proofUrl && (
                    <a
                      href={proofInfo.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-600 dark:text-amber-300 hover:underline shrink-0"
                    >
                      <Eye className="h-3 w-3" />
                      View Screenshot
                    </a>
                  )}
                  {proofInfo?.createdAt && (
                    <span className="text-[10px] text-muted-foreground tabular-nums truncate">
                      Sent {new Date(proofInfo.createdAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenWorkstation(task)}
                  className="text-[11px] text-orange-500 hover:underline font-semibold shrink-0"
                >
                  View Kit
                </button>
              </div>
            </div>
          ) : isRejected ? (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                <div className="text-xs text-red-600 dark:text-red-300 leading-relaxed min-w-0">
                  <p className="font-bold text-red-500">Proof Rejected</p>
                  <p className="mt-0.5 break-words">
                    {proofInfo?.reason || 'Not valid. Please share again and submit a clearer screenshot.'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onOpenSubmitProof(task)}
                  className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-red-500 to-orange-600 hover:from-red-600 hover:to-orange-700 text-white font-bold text-xs shadow-md"
                >
                  🔄 Re-submit Proof
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onOpenWorkstation(task)}
                  className="w-full min-h-[42px] rounded-xl border-border text-xs font-semibold"
                >
                  <Briefcase className="h-3.5 w-3.5 mr-1.5 text-orange-500 shrink-0" />
                  Open Workstation
                </Button>
              </div>
            </div>
          ) : isInProgress ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenSubmitProof(task)}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-xs shadow-md shadow-orange-500/20"
              >
                📸 Submit Proof
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onOpenWorkstation(task)}
                className="w-full min-h-[44px] rounded-xl border-border bg-muted/30 hover:bg-muted text-foreground font-semibold text-xs"
              >
                <Briefcase className="h-3.5 w-3.5 mr-1.5 text-orange-500 shrink-0" />
                Open Workstation
              </Button>
            </div>
          ) : isYouTubeTask && vid ? (
            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                type="button"
                className="flex-1 h-11 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white font-bold text-xs"
                disabled={claimingYt || !eligible || (spotsLeft !== null && spotsLeft <= 0)}
                onClick={() => onNativeYouTubeComplete(task)}
              >
                {claimingYt ? (
                  <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" />Claiming...</>
                ) : !eligible ? (
                  <><Youtube className="h-4 w-4 mr-1.5" />Watch {needSecs}s to unlock reward</>
                ) : (
                  <><Coins className="h-4 w-4 mr-1.5" />Claim +{rewardCredits} Credits</>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-xl text-xs font-semibold shrink-0"
                disabled={spotsLeft !== null && spotsLeft <= 0}
                onClick={() => onAccept(task)}
              >
                <YouTubeLogo className="h-3.5 w-3.5 mr-1.5" />
                Watch & Subscribe
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              disabled={spotsLeft !== null && spotsLeft <= 0}
              onClick={() => onAccept(task)}
              className={`w-full min-h-[44px] rounded-xl text-white font-bold text-xs shadow-md transition ${
                isYouTubeTask
                  ? 'bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 shadow-red-500/20'
                  : 'bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 shadow-orange-500/20'
              }`}
            >
              {spotsLeft !== null && spotsLeft <= 0 ? (
                'All Spots Filled'
              ) : isYouTubeTask ? (
                <span className="flex items-center gap-1.5">
                  <YouTubeLogo className="h-3.5 w-3.5" />
                  Watch & Subscribe
                </span>
              ) : (
                <>👉 Accept Task</>
              )}
            </Button>
          )}

          {task.share_url && !isYouTubeTask && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full h-7 text-[10px] rounded-full"
              onClick={async () => {
                const u = await getOrCreateTaskShareUrl(task.id);
                if (u) window.open(`/s/${u.split('/').pop()?.split('?')[0]}?preview=1`, '_blank');
              }}
            >
              <Eye className="h-3 w-3 mr-1" />Preview Share Page
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const PostCard: React.FC<PostCardProps> = ({
  post,
  currentUserId,
  isAdmin = false,
  currentUserCredits = 0,
  currentUserName,
  currentUserAvatar,
  onCreditsUpdated,
  onNavigateToFunding,
  onReact,
  onDelete,
  onEdit,
  onTogglePin,
  pinningPostId = null,
  onTagClick,
  onImageOpen,
  onPromote,
}) => {
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentCount, setCommentCount] = useState(post.commentCount);
  const [heartBurst, setHeartBurst] = useState(false);
  const [viewsCount, setViewsCount] = useState<number>(0);
  const lastTapRef = useRef<number>(0);

  // Virtual Gifting & Real-time Supporter State
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [supportersModalOpen, setSupportersModalOpen] = useState(false);
  const [giftCelebration, setGiftCelebration] = useState<{ emoji: string; name: string; amount: number; senderName: string } | null>(null);
  const [postGiftsState, setPostGiftsState] = useState<{
    gifts: PostGiftRecord[];
    totalCredits: number;
    topSupporter?: { name: string; amount: number; avatar?: string | null };
  }>({ gifts: [], totalCredits: 0 });

  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string; parentCommentId?: string } | null>(null);
  const [inlineReplyCommentId, setInlineReplyCommentId] = useState<string | null>(null);
  const [inlineReplyText, setInlineReplyText] = useState('');
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [activeThreadModalComment, setActiveThreadModalComment] = useState<any | null>(null);
  const [threadModalReplyText, setThreadModalReplyText] = useState('');
  const [shareFallbackPayload, setShareFallbackPayload] = useState<UniversalSharePayload | null>(null);

  const commentInputRef = useRef<HTMLInputElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const postCardRef = useRef<HTMLDivElement>(null);

  // Auto-detect video or link URLs embedded in the post content
  const detectedMedia = useMemo(() => {
    return scanTextForMediaUrls(post.content || '');
  }, [post.content]);

  const activeVideoUrl = post.video_url || detectedMedia.videoUrl;
  const activeLinkUrl = !activeVideoUrl ? (post.link_url || detectedMedia.linkUrl) : post.link_url;

  // Real-time View Counter: tracks genuine viewport visibility and updates live
  useEffect(() => {
    const cached = getCachedPostViews(post.id);
    if (cached > 0) setViewsCount(cached);

    const unsubscribe = subscribeToViewUpdates((id, count) => {
      if (id === post.id) {
        setViewsCount(count);
      }
    });

    let viewTimer: NodeJS.Timeout | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            viewTimer = setTimeout(() => {
              recordPostViewRealtime(post.id, currentUserId).then((v) => {
                setViewsCount(v);
              });
            }, 1000); // 1.0 second visible in viewport registers real view
          } else if (viewTimer) {
            clearTimeout(viewTimer);
            viewTimer = null;
          }
        });
      },
      { threshold: 0.35 }
    );

    if (postCardRef.current) {
      observer.observe(postCardRef.current);
    }

    return () => {
      if (viewTimer) clearTimeout(viewTimer);
      observer.disconnect();
      unsubscribe();
    };
  }, [post.id, currentUserId]);

  // Load gifts on mount
  useEffect(() => {
    const data = getPostGifts(post.id);
    setPostGiftsState(data);
  }, [post.id]);

  const handleGiftSent = (giftRecord: PostGiftRecord, newBalance: number) => {
    onCreditsUpdated?.(newBalance);
    const updated = getPostGifts(post.id);
    setPostGiftsState(updated);
    setGiftCelebration({
      emoji: giftRecord.giftEmoji,
      name: giftRecord.giftName,
      amount: giftRecord.amount,
      senderName: giftRecord.senderName,
    });
    setTimeout(() => {
      setGiftCelebration(null);
    }, 4500);
  };

  const author = post.author;
  const authorName = author?.business_name || author?.display_name || 'GGD User';
  const authorAvatar = author?.business_logo_url || author?.avatar_url;
  const authorHref = author?.business_slug ? `/b/${author.business_slug}` : `/user/${post.user_id}`;
  const isOwner = currentUserId === post.user_id;
  const totalReactions = Object.values(post.reactions).reduce((a, b) => a + b, 0);
  const topReactions = (Object.entries(post.reactions) as [Reaction, number][])
    .filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
  const embed = post.video_url ? ytEmbed(post.video_url) : null;
  const template = findTemplate(post.background_template);

  const loadComments = async () => {
    setLoadingComments(true);
    const { data: cs } = await supabase
      .from('post_comments').select('*').eq('post_id', post.id).order('created_at', { ascending: true });
    const userIds = Array.from(new Set((cs || []).map((c: any) => c.user_id)));
    const { data: profs } = userIds.length
      ? await supabase.from('profiles').select('user_id, display_name, business_name, business_logo_url, avatar_url, business_slug').in('user_id', userIds)
      : { data: [] as any[] };
    const map = new Map((profs || []).map((p: any) => [p.user_id, p]));
    setComments((cs || []).map((c: any) => ({ ...c, author: map.get(c.user_id) })));
    setLoadingComments(false);
  };

  const toggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next && comments.length === 0) await loadComments();
  };

  const handleStartReply = (commentItem: any) => {
    const authorName = commentItem.author?.business_name || commentItem.author?.display_name || 'User';
    setReplyingTo({ id: commentItem.id, name: authorName, parentCommentId: commentItem.id });
    setInlineReplyCommentId(commentItem.id);
    setInlineReplyText(`@${authorName} `);
    setTimeout(() => {
      if (inlineInputRef.current) inlineInputRef.current.focus();
    }, 50);
  };

  const submitComment = async (customText?: string, parentId?: string) => {
    if (!currentUserId) return;
    const text = (customText !== undefined ? customText : (parentId ? inlineReplyText : commentText)).trim();
    if (!text) return;

    const { error } = await supabase.from('post_comments').insert({
      post_id: post.id,
      user_id: currentUserId,
      content: text,
    });
    if (error) return toast.error(error.message);

    setCommentText('');
    setInlineReplyText('');
    setReplyingTo(null);
    setInlineReplyCommentId(null);
    setCommentCount(c => c + 1);
    await loadComments();

    if (parentId) {
      setExpandedThreads(prev => ({ ...prev, [parentId]: true }));
    }
  };

  const submitThreadModalReply = async (customText?: string) => {
    if (!currentUserId) return;
    const text = (customText !== undefined ? customText : threadModalReplyText).trim();
    if (!text) return;

    const { error } = await supabase.from('post_comments').insert({
      post_id: post.id,
      user_id: currentUserId,
      content: text,
    });
    if (error) return toast.error(error.message);

    setThreadModalReplyText('');
    setCommentCount(c => c + 1);
    await loadComments();
  };

  const deleteComment = async (id: string) => {
    const { error } = await supabase.from('post_comments').delete().eq('id', id);
    if (error) return toast.error(error.message);
    setComments(prev => prev.filter(c => c.id !== id));
    setCommentCount(c => Math.max(0, c - 1));
    if (activeThreadModalComment?.id === id) {
      setActiveThreadModalComment(null);
    }
  };

  const toggleThreadReplies = (commentId: string) => {
    setExpandedThreads(prev => ({
      ...prev,
      [commentId]: !prev[commentId],
    }));
  };

  // Group comments into structured threads (top-level vs replies)
  const { topLevelComments, repliesByParent } = useMemo(() => {
    const topLevel: any[] = [];
    const repliesMap: Record<string, any[]> = {};

    comments.forEach(c => {
      // Check if comment is a tagged reply or regular comment
      const match = typeof c.content === 'string' && c.content.match(/^@([a-zA-Z0-9_\s]+?)\s/);
      if (match && topLevel.length > 0) {
        // Find matching parent or associate with previous root comment
        const taggedName = match[1].toLowerCase().trim();
        const parent = topLevel.find(t => {
          const tName = (t.author?.business_name || t.author?.display_name || '').toLowerCase().trim();
          return tName && (tName.includes(taggedName) || taggedName.includes(tName));
        }) || topLevel[topLevel.length - 1];

        if (parent) {
          if (!repliesMap[parent.id]) repliesMap[parent.id] = [];
          repliesMap[parent.id].push(c);
          return;
        }
      }
      topLevel.push(c);
    });

    return { topLevelComments: topLevel, repliesByParent: repliesMap };
  }, [comments]);

  const handleImageTap = (url: string) => {
    const now = Date.now();
    const since = now - lastTapRef.current;
    lastTapRef.current = now;
    if (since < 300) {
      // Double tap → like + heart burst
      if (post.myReaction !== 'love') onReact(post, 'love');
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 700);
    } else {
      // Single tap with delay → open lightbox
      setTimeout(() => {
        if (Date.now() - lastTapRef.current >= 290) onImageOpen(url);
      }, 300);
    }
  };

  const handleUniversalShare = async () => {
    const payload = buildCommunityPostSharePayload({
      postId: post.id,
      authorName,
      content: post.content,
    });
    const result = await triggerUniversalShare(payload);
    if (result.status === 'fallback') {
      setShareFallbackPayload(payload);
    }
  };

  const isPinned = Boolean(post.is_pinned);
  const isPinning = pinningPostId === post.id;

  return (
    <Card
      id={`post-${post.id}`}
      ref={postCardRef}
      className={`shadow-xs overflow-hidden rounded-xl bg-card ${
        isPinned
          ? 'border border-amber-500/50 ring-1 ring-amber-500/20'
          : 'border border-border/80'
      }`}
    >
      <CardContent className="p-0">
        {isPinned && (
          <div className="px-3 py-1.5 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent border-b border-amber-500/20 flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
            <Pin className="h-3 w-3 fill-current shrink-0" />
            <span>Pinned Post</span>
          </div>
        )}
        {/* Header */}
        <div className="px-3 pt-3 pb-2 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link to={authorHref} className="group shrink-0">
              <Avatar className="h-10 w-10 ring-2 ring-transparent group-hover:ring-orange-500 transition-all cursor-pointer">
                {authorAvatar && <AvatarImage src={authorAvatar} alt={authorName} />}
                <AvatarFallback className="bg-gradient-to-br from-orange-500 to-red-600 text-white text-xs font-bold">
                  {authorName[0]?.toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Link to={authorHref} className="font-bold text-[13px] text-foreground hover:text-orange-600 hover:underline truncate">
                  {authorName}
                </Link>
                {author?.business_name && (
                  <Link to={authorHref} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 text-[10px] font-bold border border-orange-500/20 transition">
                    <Store className="h-2.5 w-2.5" />
                    <span>Store</span>
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground flex-wrap">
                <span>{timeAgo(post.created_at)}</span>
                {(post as any).updated_at && new Date((post as any).updated_at).getTime() > new Date(post.created_at).getTime() + 5000 && (
                  <span className="text-[10px] text-muted-foreground/80 italic font-medium">(edited)</span>
                )}
              </div>
            </div>
          </div>

          {/* Facebook-style 3-Dot Manage Menu */}
          <div className="flex items-center gap-1 shrink-0">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 rounded-full hover:bg-muted text-muted-foreground transition"
                  title="Post options"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-48 p-1.5 rounded-xl shadow-lg border border-border bg-popover z-50">
                {isAdmin && onTogglePin && (
                  <button
                    onClick={() => onTogglePin(post)}
                    disabled={isPinning}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg hover:bg-amber-500/10 text-amber-700 dark:text-amber-300 transition text-left disabled:opacity-60"
                  >
                    {isPinned ? (
                      <>
                        <PinOff className="h-3.5 w-3.5 shrink-0" />
                        <span>{isPinning ? 'Updating…' : 'Unpin Post'}</span>
                      </>
                    ) : (
                      <>
                        <Pin className="h-3.5 w-3.5 shrink-0" />
                        <span>{isPinning ? 'Pinning…' : 'Pin to Top'}</span>
                      </>
                    )}
                  </button>
                )}
                {isOwner && onEdit && (
                  <button
                    onClick={() => onEdit(post)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg hover:bg-muted transition text-foreground text-left"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-blue-600" />
                    Edit Post
                  </button>
                )}
                {isOwner && onPromote && (
                  <button
                    onClick={() => onPromote(post)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg hover:bg-muted transition text-foreground text-left"
                  >
                    <Megaphone className="h-3.5 w-3.5 text-green-600" />
                    Promote Post
                  </button>
                )}
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(window.location.origin + authorHref);
                    toast.success('Post link copied to clipboard!');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg hover:bg-muted transition text-foreground text-left"
                >
                  <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                  Copy Link
                </button>
                {(isOwner || isAdmin) && (
                  <button
                    onClick={() => onDelete(post)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg hover:bg-destructive/10 text-destructive transition text-left"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Post
                  </button>
                )}
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Templated text post */}
        {template && !post.image_url ? (
          <div
            className={`mx-3 mb-2 rounded-xl flex items-center justify-center min-h-[180px] p-5 relative overflow-hidden ${getTemplateAnimationClass(template)}`}
            style={{ background: template.background }}
          >
            {post.content && (
              <ExpandablePostText
                key={`tpl-${post.id}`}
                itemKey={`tpl-${post.id}`}
                text={post.content}
                maxChars={180}
                maxLines={4}
                className={`relative z-[1] text-center font-extrabold text-lg sm:text-xl leading-snug whitespace-pre-wrap break-words ${template.textColor}`}
                buttonClassName={`relative z-[1] mt-2 mx-auto block text-xs font-black underline underline-offset-2 opacity-90 hover:opacity-100 cursor-pointer ${template.textColor}`}
                renderText={(visibleText) => <RichContent text={visibleText} onTagClick={onTagClick} />}
              />
            )}
          </div>
        ) : (
          post.content && (
            <div className="px-3 pb-2">
              <ExpandablePostText
                key={`post-${post.id}`}
                itemKey={`post-${post.id}`}
                text={post.content}
                maxChars={260}
                maxLines={4}
                className="text-[14px] whitespace-pre-wrap break-words leading-snug"
                renderText={(visibleText) => <RichContent text={visibleText} onTagClick={onTagClick} />}
              />
            </div>
          )
        )}

        {/* Image with double-tap-to-like */}
        {post.image_url && (
          <div
            className="relative cursor-pointer select-none bg-muted"
            onClick={() => handleImageTap(post.image_url!)}
          >
            <img loading="lazy" src={post.image_url} alt="" className="w-full max-h-[480px] object-cover" />
            {heartBurst && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <Heart className="h-24 w-24 text-white fill-red-500 drop-shadow-2xl animate-scale-in" />
              </div>
            )}
          </div>
        )}

        {/* Embedded Video Player for YouTube and all video providers */}
        {activeVideoUrl && (
          <div className="mx-3 mb-3">
            <EmbeddedVideoPlayer
              url={activeVideoUrl}
              title={post.content ? (post.content.length > 80 ? post.content.slice(0, 80) + '...' : post.content) : null}
            />
          </div>
        )}

        {/* Rich Link Preview Card for general web links */}
        {activeLinkUrl && !activeVideoUrl && (
          <div className="mx-3 mb-3">
            <FeedLinkPreview
              url={activeLinkUrl}
              title={post.content ? (post.content.length > 80 ? post.content.slice(0, 80) + '...' : post.content) : null}
            />
          </div>
        )}

        {/* Tag chips */}
        {(post.tags && post.tags.length > 0) && (
          <div className="px-3 pb-2 flex flex-wrap gap-1">
            {post.tags.slice(0, 6).map(t => (
              <button
                key={t}
                onClick={() => onTagClick(t.toLowerCase())}
                className="text-[10px] font-bold text-orange-600 bg-orange-100 dark:bg-orange-900/20 px-2 py-0.5 rounded-full hover:bg-orange-200"
              >
                #{t}
              </button>
            ))}
          </div>
        )}

        {/* Reaction & Comment summary bar */}
        {(totalReactions > 0 || commentCount > 0) && (
          <div className="px-3 py-1.5 flex items-center justify-between text-[11px] text-muted-foreground border-t border-b border-border/50">
            <div className="flex items-center gap-1">
              {topReactions.map(r => <span key={r}>{reactionEmoji(r)}</span>)}
              {totalReactions > 0 && <span className="ml-1 font-semibold">{totalReactions}</span>}
            </div>
            {commentCount > 0 && (
              <button
                type="button"
                onClick={toggleComments}
                className="hover:text-foreground font-medium hover:underline flex items-center gap-1 transition"
              >
                <span>{commentCount} comment{commentCount === 1 ? '' : 's'}</span>
                {showComments ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div className="grid grid-cols-3 px-1 py-0.5 border-t border-border/50">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className={`gap-1.5 h-9 ${post.myReaction ? 'text-orange-600 font-bold' : ''}`}>
                {post.myReaction ? <span className="text-base">{reactionEmoji(post.myReaction)}</span> : <ThumbsUp className="h-4 w-4" />}
                <span className="text-[12px] truncate">
                  {post.myReaction ? REACTIONS.find(r => r.key === post.myReaction)?.label : 'Like'}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-1 flex gap-1" side="top">
              {REACTIONS.map(r => (
                <button
                  key={r.key}
                  onClick={() => onReact(post, r.key)}
                  className="text-2xl hover:scale-125 transition-transform p-1"
                  title={r.label}
                >
                  {r.emoji}
                </button>
              ))}
            </PopoverContent>
          </Popover>

          <Button
            variant="ghost"
            size="sm"
            className={`gap-1.5 h-9 text-[12px] truncate ${showComments ? 'text-orange-600 font-bold bg-orange-500/10' : ''}`}
            onClick={toggleComments}
          >
            <MessageCircle className="h-4 w-4" />
            <span>Comment</span>
            {commentCount > 0 && <span className="text-[11px] font-bold">({commentCount})</span>}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleUniversalShare}
            className="gap-1.5 h-9 text-[12px] truncate"
          >
            <Share2 className="h-4 w-4" />
            <span>Share</span>
          </Button>
        </div>

        <UniversalShareFallbackDialog
          open={Boolean(shareFallbackPayload)}
          onOpenChange={(open) => {
            if (!open) setShareFallbackPayload(null);
          }}
          payload={shareFallbackPayload}
        />

        {/* Facebook-style Collapsible Comments & Threaded Replies Section */}
        {showComments && (
          <div className="px-3 py-3 border-t bg-muted/20 space-y-3">
            {/* Header with collapse button */}
            <div className="flex items-center justify-between pb-1 border-b border-border/40 text-xs">
              <span className="font-bold text-foreground flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-orange-600" /> Comments & Replies ({commentCount})
              </span>
              <button
                type="button"
                onClick={() => setShowComments(false)}
                className="text-[11px] text-muted-foreground hover:text-foreground font-semibold flex items-center gap-1"
              >
                Hide <ChevronUp className="h-3 w-3" />
              </button>
            </div>

            {loadingComments ? (
              <div className="text-center py-4"><Loader2 className="h-5 w-5 animate-spin inline text-orange-500" /></div>
            ) : comments.length === 0 ? (
              <p className="text-xs text-center text-muted-foreground py-2">No comments yet. Be the first to start the conversation!</p>
            ) : (
              <div className="space-y-3">
                {topLevelComments.map(c => {
                  const cn = c.author?.business_name || c.author?.display_name || 'User';
                  const ca = c.author?.business_logo_url || c.author?.avatar_url;
                  const cHref = c.author?.business_slug ? `/b/${c.author.business_slug}` : `/user/${c.user_id}`;
                  
                  const isMediaUrl = typeof c.content === 'string' && (
                    c.content.match(/^https?:\/\/.*\.(gif|png|jpe?g|webp)(\?.*)?$/i) ||
                    c.content.includes('giphy.com/media')
                  );

                  const replies = repliesByParent[c.id] || [];
                  const isThreadExpanded = expandedThreads[c.id] ?? (replies.length <= 2);
                  const isReplyingThis = inlineReplyCommentId === c.id;

                  return (
                    <div key={c.id} className="space-y-2 group/comment">
                      {/* Root Comment Row */}
                      <div className="flex gap-2 items-start">
                        <Link to={cHref} className="group shrink-0 mt-0.5">
                          <Avatar className="h-7 w-7 ring-1 ring-transparent group-hover:ring-orange-500 transition-all">
                            {ca && <AvatarImage src={ca} alt={cn} />}
                            <AvatarFallback className="text-xs bg-gradient-to-br from-orange-500 to-red-600 text-white">
                              {cn[0]?.toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                        </Link>

                        <div className="flex-1 min-w-0">
                          <div className="bg-background rounded-2xl px-3 py-2 inline-block max-w-full border border-border/50 shadow-2xs">
                            <div className="flex items-center gap-1.5">
                              <Link to={cHref} className="text-xs font-bold text-foreground hover:text-orange-600 hover:underline block truncate">
                                {cn}
                              </Link>
                              {c.author?.business_slug && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-orange-500/10 text-orange-600">
                                  Store
                                </span>
                              )}
                            </div>

                            {isMediaUrl ? (
                              <div className="mt-1.5 rounded-lg overflow-hidden border border-border/60 max-w-xs bg-muted/20">
                                <img loading="lazy" src={c.content} alt="Comment Media" className="max-h-48 object-cover w-full rounded" />
                              </div>
                            ) : (
                              <p className="text-[13px] whitespace-pre-wrap break-words leading-relaxed text-foreground mt-0.5">{c.content}</p>
                            )}
                          </div>

                          {/* Facebook-style Action Bar */}
                          <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground px-2">
                            <span>{timeAgo(c.created_at)}</span>
                            
                            {currentUserId && (
                              <button
                                type="button"
                                onClick={() => handleStartReply(c)}
                                className="font-bold text-foreground/80 hover:text-orange-600 transition-colors flex items-center gap-1"
                              >
                                <Reply className="h-3 w-3" /> Reply
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setActiveThreadModalComment(c)}
                              className="font-bold text-muted-foreground hover:text-orange-600 transition-colors flex items-center gap-1"
                              title="Open dedicated reply thread page"
                            >
                              <MessageSquare className="h-3 w-3" />
                              {replies.length > 0 ? `${replies.length} replies` : 'Thread View'}
                            </button>

                            {(currentUserId === c.user_id || isAdmin) && (
                              <button onClick={() => deleteComment(c.id)} className="hover:text-destructive text-muted-foreground transition-colors">
                                Delete
                              </button>
                            )}

                            <EmojiReactionBar targetType="comment" targetId={c.id} currentUserId={currentUserId} />
                          </div>

                          {/* Nested Replies Thread (Facebook style) */}
                          {replies.length > 0 && (
                            <div className="mt-2 ml-2 pl-3 border-l-2 border-orange-500/30 space-y-2">
                              {replies.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => toggleThreadReplies(c.id)}
                                  className="text-[11px] font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1 transition"
                                >
                                  <CornerDownRight className="h-3 w-3" />
                                  {isThreadExpanded ? `Hide replies` : `View all ${replies.length} replies`}
                                </button>
                              )}

                              {isThreadExpanded && (
                                <div className="space-y-2 pt-0.5">
                                  {replies.map(rep => {
                                    const rCn = rep.author?.business_name || rep.author?.display_name || 'User';
                                    const rCa = rep.author?.business_logo_url || rep.author?.avatar_url;
                                    const rHref = rep.author?.business_slug ? `/b/${rep.author.business_slug}` : `/user/${rep.user_id}`;
                                    const rIsMedia = typeof rep.content === 'string' && (
                                      rep.content.match(/^https?:\/\/.*\.(gif|png|jpe?g|webp)(\?.*)?$/i) ||
                                      rep.content.includes('giphy.com/media')
                                    );

                                    return (
                                      <div key={rep.id} className="flex gap-2 items-start">
                                        <Link to={rHref} className="group shrink-0 mt-0.5">
                                          <Avatar className="h-6 w-6 ring-1 ring-transparent group-hover:ring-orange-500 transition-all">
                                            {rCa && <AvatarImage src={rCa} alt={rCn} />}
                                            <AvatarFallback className="text-[10px] bg-gradient-to-br from-purple-600 to-indigo-600 text-white">
                                              {rCn[0]?.toUpperCase()}
                                            </AvatarFallback>
                                          </Avatar>
                                        </Link>

                                        <div className="flex-1 min-w-0">
                                          <div className="bg-background/90 rounded-2xl px-3 py-1.5 inline-block max-w-full border border-border/40 shadow-2xs">
                                            <Link to={rHref} className="text-[11px] font-bold text-foreground hover:text-orange-600 hover:underline block truncate">
                                              {rCn}
                                            </Link>
                                            {rIsMedia ? (
                                              <div className="mt-1 rounded-lg overflow-hidden border border-border/60 max-w-xs">
                                                <img loading="lazy" src={rep.content} alt="Reply Media" className="max-h-40 object-cover w-full rounded" />
                                              </div>
                                            ) : (
                                              <p className="text-xs whitespace-pre-wrap break-words leading-relaxed text-foreground mt-0.5">{rep.content}</p>
                                            )}
                                          </div>

                                          <div className="flex items-center gap-2.5 mt-0.5 text-[10px] text-muted-foreground px-1.5">
                                            <span>{timeAgo(rep.created_at)}</span>
                                            {currentUserId && (
                                              <button
                                                type="button"
                                                onClick={() => handleStartReply(rep)}
                                                className="font-bold text-foreground/80 hover:text-orange-600 transition flex items-center gap-0.5"
                                              >
                                                <Reply className="h-2.5 w-2.5" /> Reply
                                              </button>
                                            )}
                                            {currentUserId === rep.user_id && (
                                              <button onClick={() => deleteComment(rep.id)} className="hover:text-destructive text-muted-foreground transition">
                                                Delete
                                              </button>
                                            )}
                                            <EmojiReactionBar targetType="comment" targetId={rep.id} currentUserId={currentUserId} />
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Inline Reply Form attached directly under this comment */}
                          {currentUserId && isReplyingThis && (
                            <div className="mt-2 ml-2 pl-3 border-l-2 border-orange-500 space-y-1.5 animate-in fade-in">
                              <div className="flex items-center justify-between text-[11px] px-2.5 py-1 rounded-lg bg-orange-500/10 text-orange-600 font-semibold">
                                <span className="flex items-center gap-1">
                                  <Reply className="h-3 w-3" /> Replying to @{replyingTo?.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineReplyCommentId(null);
                                    setReplyingTo(null);
                                    setInlineReplyText('');
                                  }}
                                  className="hover:text-foreground font-bold p-0.5"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="flex gap-1.5 items-center">
                                <Input
                                  ref={inlineInputRef}
                                  placeholder={`Reply to @${replyingTo?.name}...`}
                                  value={inlineReplyText}
                                  onChange={e => setInlineReplyText(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      submitComment(undefined, c.id);
                                    }
                                  }}
                                  className="rounded-full bg-background h-8 text-xs flex-1"
                                />

                                <GifPickerPopover
                                  onSelectGif={(gifUrl) => {
                                    submitComment(gifUrl, c.id);
                                  }}
                                />

                                <Button
                                  size="sm"
                                  onClick={() => submitComment(undefined, c.id)}
                                  className="bg-gradient-to-r from-orange-500 to-red-600 text-white rounded-full h-8 px-3 shrink-0"
                                >
                                  <Send className="h-3 w-3" />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Main Comment Composer */}
            {currentUserId && (
              <div className="space-y-1.5 pt-2 border-t border-border/40">
                <div className="flex gap-1.5 items-center">
                  <Input
                    ref={commentInputRef}
                    placeholder="Write a comment or add animated GIF / Sticker..."
                    value={commentText}
                    onChange={e => setCommentText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitComment(); } }}
                    className="rounded-full bg-background h-9 text-xs flex-1"
                  />

                  <GifPickerPopover
                    onSelectGif={(gifUrl) => {
                      submitComment(gifUrl);
                    }}
                  />

                  <Button size="sm" onClick={() => submitComment()} className="bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white rounded-full h-9 px-3 shrink-0">
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dedicated Reply Thread Page Modal */}
        {activeThreadModalComment && (
          <Dialog open={!!activeThreadModalComment} onOpenChange={(open) => { if (!open) setActiveThreadModalComment(null); }}>
            <DialogContent className="max-w-md w-full p-4 max-h-[85vh] flex flex-col rounded-2xl">
              <div className="flex items-center justify-between pb-2 border-b border-border">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-orange-600" />
                  <h3 className="text-sm font-black text-foreground">Reply Thread</h3>
                </div>
              </div>

              {/* Root Parent Comment Highlight */}
              <div className="py-2 overflow-y-auto flex-1 space-y-3">
                <div className="p-3 rounded-xl bg-muted/40 border border-border/60">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Avatar className="h-7 w-7">
                      <AvatarImage src={activeThreadModalComment.author?.business_logo_url || activeThreadModalComment.author?.avatar_url} />
                      <AvatarFallback className="text-xs bg-orange-500 text-white font-bold">
                        {(activeThreadModalComment.author?.business_name || activeThreadModalComment.author?.display_name || 'U')[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="text-xs font-bold text-foreground">
                        {activeThreadModalComment.author?.business_name || activeThreadModalComment.author?.display_name || 'User'}
                      </div>
                      <div className="text-[10px] text-muted-foreground">{timeAgo(activeThreadModalComment.created_at)}</div>
                    </div>
                  </div>

                  {typeof activeThreadModalComment.content === 'string' && (activeThreadModalComment.content.match(/^https?:\/\/.*\.(gif|png|jpe?g|webp)(\?.*)?$/i) || activeThreadModalComment.content.includes('giphy.com/media')) ? (
                    <img loading="lazy" src={activeThreadModalComment.content} alt="Media" className="max-h-48 rounded-lg object-cover w-full mt-1" />
                  ) : (
                    <p className="text-xs text-foreground leading-relaxed">{activeThreadModalComment.content}</p>
                  )}

                  <div className="mt-2 pt-1 border-t border-border/40 flex items-center justify-between">
                    <EmojiReactionBar targetType="comment" targetId={activeThreadModalComment.id} currentUserId={currentUserId} />
                    {currentUserId === activeThreadModalComment.user_id && (
                      <button onClick={() => deleteComment(activeThreadModalComment.id)} className="text-[11px] text-destructive hover:underline">
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* List of all replies to this thread */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-muted-foreground px-1">
                    Replies ({(repliesByParent[activeThreadModalComment.id] || []).length})
                  </div>

                  {(repliesByParent[activeThreadModalComment.id] || []).map(rep => {
                    const rCn = rep.author?.business_name || rep.author?.display_name || 'User';
                    const rCa = rep.author?.business_logo_url || rep.author?.avatar_url;
                    const rIsMedia = typeof rep.content === 'string' && (
                      rep.content.match(/^https?:\/\/.*\.(gif|png|jpe?g|webp)(\?.*)?$/i) ||
                      rep.content.includes('giphy.com/media')
                    );

                    return (
                      <div key={rep.id} className="p-2.5 rounded-xl bg-background border border-border/50 flex gap-2 items-start">
                        <Avatar className="h-6 w-6 shrink-0 mt-0.5">
                          <AvatarImage src={rCa} />
                          <AvatarFallback className="text-[10px] bg-purple-600 text-white font-bold">{rCn[0]}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-foreground truncate">{rCn}</span>
                            <span className="text-[10px] text-muted-foreground">{timeAgo(rep.created_at)}</span>
                          </div>
                          {rIsMedia ? (
                            <img loading="lazy" src={rep.content} alt="Reply media" className="max-h-36 rounded object-cover w-full mt-1" />
                          ) : (
                            <p className="text-xs text-foreground mt-0.5">{rep.content}</p>
                          )}
                          <div className="mt-1 flex items-center justify-between">
                            <EmojiReactionBar targetType="comment" targetId={rep.id} currentUserId={currentUserId} />
                            {currentUserId === rep.user_id && (
                              <button onClick={() => deleteComment(rep.id)} className="text-[10px] text-destructive hover:underline">
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {(repliesByParent[activeThreadModalComment.id] || []).length === 0 && (
                    <p className="text-xs text-center text-muted-foreground py-4">No replies yet in this thread.</p>
                  )}
                </div>
              </div>

              {/* Dedicated Reply Form inside the Thread Modal */}
              {currentUserId && (
                <div className="pt-2 border-t border-border flex gap-1.5 items-center">
                  <Input
                    placeholder={`Reply to ${activeThreadModalComment.author?.business_name || activeThreadModalComment.author?.display_name || 'thread'}...`}
                    value={threadModalReplyText}
                    onChange={e => setThreadModalReplyText(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        const parentAuthorName = activeThreadModalComment.author?.business_name || activeThreadModalComment.author?.display_name || 'User';
                        const prefix = threadModalReplyText.startsWith(`@${parentAuthorName}`) ? '' : `@${parentAuthorName} `;
                        submitThreadModalReply(`${prefix}${threadModalReplyText}`);
                      }
                    }}
                    className="rounded-full bg-background h-9 text-xs flex-1"
                  />

                  <GifPickerPopover
                    onSelectGif={(gifUrl) => {
                      const parentAuthorName = activeThreadModalComment.author?.business_name || activeThreadModalComment.author?.display_name || 'User';
                      submitThreadModalReply(`@${parentAuthorName} ${gifUrl}`);
                    }}
                  />

                  <Button
                    size="sm"
                    onClick={() => {
                      const parentAuthorName = activeThreadModalComment.author?.business_name || activeThreadModalComment.author?.display_name || 'User';
                      const prefix = threadModalReplyText.startsWith(`@${parentAuthorName}`) ? '' : `@${parentAuthorName} `;
                      submitThreadModalReply(`${prefix}${threadModalReplyText}`);
                    }}
                    className="bg-gradient-to-r from-orange-500 to-red-600 text-white rounded-full h-9 px-3 shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </DialogContent>
          </Dialog>
        )}
      </CardContent>
    </Card>
  );
};

export default CommunityFeed;
