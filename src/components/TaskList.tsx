import React, { useState, useEffect, useMemo } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ClipboardList, Plus, Gift, CheckCircle, Share2, Coins, Wallet, ArrowRight, X, Crown, Zap, Lock, Megaphone, Users, Upload, Image, Loader2, Timer, Facebook, Instagram, Send, MessageCircle, Link as LinkIcon, Eye, Sparkles, FileText, Image as ImageIcon, Copy, Check, Layers, Bell, Play, Pause, ExternalLink, ThumbsUp, CheckCheck, TrendingUp, Radio, AlertCircle, Briefcase, Clock, MapPin } from "lucide-react";
import { toast } from "sonner";
import confetti from "canvas-confetti";
import { supabase } from "@/integrations/supabase/client";
import { callRpc } from "@/lib/supabaseRpc";
import SlideCarousel from "@/components/SlideCarousel";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getOrCreateTaskShareUrl } from "@/lib/taskShare";
import { playRewardSound } from "@/lib/soundEffects";
import { YouTubeLogo } from "@/components/icons/YouTubeLogo";
import TaskProofSubmitDialog from "@/components/taskproof/TaskProofSubmitDialog";
import TaskProofReviewList from "@/components/taskproof/TaskProofReviewList";
import TaskWorkstationModal, { AcceptedTaskRecord } from "@/components/TaskWorkstationModal";
import TaskPerformancePanel, { TaskFilterSection, TaskPerformanceStats } from "@/components/TaskPerformancePanel";
import TaskCreatorManager from "@/components/TaskCreatorManager";
import TaskCreditWithdrawal from "@/components/TaskCreditWithdrawal";
import { PENDING_MANAGE_TASK_STORAGE_KEY } from "@/lib/taskNotificationLink";
import { useActivationStatus } from "@/hooks/useActivationStatus";
import flyerYtBoost from '@/assets/images/flyer_yt_boost_1789298427901.jpg';
import { isYouTubeGoal } from '@/components/feed/creditTaskGoals';
import { useDailyTaskConfig } from '@/hooks/useDailyTaskConfig';
import { parseDailyTaskRewardResult } from '@/lib/dailyTaskRewards';
import DailyTaskStateTargetSelector from '@/components/tasks/DailyTaskStateTargetSelector';
import TaskCreatorIdentityChip from '@/components/tasks/TaskCreatorIdentityChip';
import TaskViewBeacon from '@/components/tasks/TaskViewBeacon';
import ExpandablePostText from '@/components/feed/ExpandablePostText';
import {
  ALL_TASKS_CATEGORY_META,
  computeTaskCategoryCounts,
  filterTasksByCategory,
  getTaskCategoryMeta,
  isTaskExpired,
  toTaskCategoryDefinition,
  type TaskCategoryKey,
} from '@/lib/taskCategories';
import {
  acceptTaskInDatabase,
  createOrBindTaskShortLink,
  fetchPublicTaskActors,
  recordTaskViewSafe,
  type PublicTaskActor,
} from '@/lib/taskAnalytics';
import {
  formatTaskTargetBadge,
  isUserEligibleForTaskByState,
  resolveTaskTargetConfig,
  type TaskTargetScope,
} from '@/lib/taskStateTargeting';
import {
  MyProofInfo,
  TASK_WORKFLOW_UPDATED_EVENT,
  computeSafeCreditDeduction,
  extractYouTubeVideoId,
  getHoursUntilAutoApprove,
  getTaskSpotsRemaining,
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

interface TaskListProps {
  onCreditsUpdate: (newCredits: number) => void;
  credits: number;
  onNavigate?: (tab: string) => void;
}

type TaskType = string;

const TaskList = ({ onCreditsUpdate, credits, onNavigate }: TaskListProps) => {
  const { isEnabled } = useFeatureToggles();
  const { requireActivation } = useActivationStatus();
  const {
    categories: liveCategories,
    taskTypes: liveTaskTypes,
    creationGoals,
    isTypeAllowedForCreation,
    getDiscoveryCategoryList,
    findTaskTypeMeta,
  } = useDailyTaskConfig();
  const [tasks, setTasks] = useState<any[]>([]);
  const [historyTasks, setHistoryTasks] = useState<Record<string, any>>({});
  const [completions, setCompletions] = useState<string[]>([]);
  const [completedAtMap, setCompletedAtMap] = useState<Record<string, string>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [selectedTaskType, setSelectedTaskType] = useState<TaskType | null>(null);
  const [isBusiness, setIsBusiness] = useState(false);
  const [newTask, setNewTask] = useState({ title: '', description: '', reward_credits: '5', share_url: '', max_completions: '10', watch_seconds: '30' });
  const [flyerFile, setFlyerFile] = useState<File | null>(null);
  const [flyerPreview, setFlyerPreview] = useState<string | null>(null);
  const [uploadingFlyer, setUploadingFlyer] = useState(false);
  const [verifyingTaskId, setVerifyingTaskId] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<{ task: any; sharedTo?: string } | null>(null);
  const [proofTask, setProofTask] = useState<any | null>(null);
  const [reviewTask, setReviewTask] = useState<any | null>(null);
  const [myProofs, setMyProofs] = useState<Record<string, MyProofInfo>>({});
  const [myShortLinks, setMyShortLinks] = useState<any[]>([]);
  const [shareLinkMode, setShareLinkMode] = useState<'manual' | 'smart'>('manual');
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [exchangeRate, setExchangeRate] = useState<number>(0.48);
  const [acceptedTasks, setAcceptedTasks] = useState<Record<string, AcceptedTaskRecord>>({});
  const [workstationTask, setWorkstationTask] = useState<any | null>(null);
  const [activeSection, setActiveSection] = useState<TaskFilterSection>('all');
  const [selectedCategory, setSelectedCategory] = useState<TaskCategoryKey>('all');
  const [selectedManageTaskId, setSelectedManageTaskId] = useState<string | null>(null);
  const [creatorPendingCount, setCreatorPendingCount] = useState<number>(0);
  const [showTaskWithdrawal, setShowTaskWithdrawal] = useState<boolean>(false);
  const [userProfileState, setUserProfileState] = useState<string | null>(null);
  const [profileStateLoaded, setProfileStateLoaded] = useState<boolean>(false);
  const [targetScope, setTargetScope] = useState<TaskTargetScope>('all');
  const [targetStates, setTargetStates] = useState<string[]>([]);
  const [creatorActors, setCreatorActors] = useState<Record<string, PublicTaskActor>>({});
  const [trackWithSmartLink, setTrackWithSmartLink] = useState<boolean>(true);

  // YouTube Dedicated Engagement State
  const [ytActiveTask, setYtActiveTask] = useState<any | null>(null);
  const [ytElapsed, setYtElapsed] = useState(0);
  const [ytHasSubscribed, setYtHasSubscribed] = useState(false);
  const [ytHasLiked, setYtHasLiked] = useState(false);
  const [ytClaiming, setYtClaiming] = useState(false);
  const [ytObjective, setYtObjective] = useState<'combo' | 'subscribers' | 'views'>('combo');
  const [ytRequiredWatchSeconds, setYtRequiredWatchSeconds] = useState('30');
  const [ytChannelUrl, setYtChannelUrl] = useState('');

  // Live countdown timer for active YouTube task
  useEffect(() => {
    if (!ytActiveTask) return;
    const requiredSeconds = parseInt(ytActiveTask.required_watch_seconds || ytActiveTask.description?.match(/(\d+)\s*sec/i)?.[1] || '30', 10);
    const interval = setInterval(() => {
      setYtElapsed(prev => {
        if (prev >= requiredSeconds) {
          clearInterval(interval);
          return requiredSeconds;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [ytActiveTask]);

  const extractYouTubeId = extractYouTubeVideoId;

  const handleYouTubeSubscribeClick = (task: any) => {
    const subUrl = getYouTubeSubscribeUrl(task.share_url, task.channel_url);
    window.open(subUrl, '_blank', 'noopener,noreferrer');
    setYtHasSubscribed(true);
    playRewardSound();
    toast.success("🔔 YouTube channel opened! Confirm subscription on YouTube to earn your reward.");
  };

  const handleYouTubeLikeClick = (task: any) => {
    const videoUrl = task.share_url || 'https://youtube.com';
    window.open(videoUrl, '_blank', 'noopener,noreferrer');
    setYtHasLiked(true);
    toast.info("👍 Video opened on YouTube. Leave a like and comment!");
  };

  const claimYouTubeReward = async () => {
    if (!ytActiveTask || ytClaiming) return;
    const task = ytActiveTask;
    setYtClaiming(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error("Please sign in to claim this task reward.");
        return;
      }

      const eligibility = isUserEligibleForTaskByState(task, userProfileState, user.id);
      if (!eligibility.eligible) {
        toast.error(eligibility.message || "This task is restricted to another Nigerian state.");
        setYtActiveTask(null);
        return;
      }

      const { data, error } = await callRpc<any>('complete_credit_task', {
        p_task_id: task.id,
      });
      if (error) {
        toast.error(error.message || "Could not claim the task reward.");
        return;
      }
      const result = parseDailyTaskRewardResult(data);
      if (!result.success) {
        toast.info(('error' in result ? result.error : undefined) || "Could not claim the task reward.");
        return;
      }

      const updatedCredits = safeNonNegativeInt(result.newBalance, safeNonNegativeInt(credits, 0) + result.creditsAwarded);
      onCreditsUpdate(updatedCredits);
      setCompletions(prev => Array.from(new Set([...prev, task.id])));
      playRewardSound();
      try { confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } }); } catch {}
      toast.success(`🎉 +${result.creditsAwarded} Credits added to your balance for YouTube engagement!`);
      setYtActiveTask(null);
      notifyTaskWorkflowUpdated(task.id);
      fetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Could not claim reward");
    } finally {
      setYtClaiming(false);
    }
  };

  const persistAcceptedTask = (userId: string, taskId: string, patch: Partial<AcceptedTaskRecord>) => {
    setAcceptedTasks(prev => {
      const next = mergeAcceptedTaskRecord(prev, taskId, patch);
      saveAcceptedTasksToStorage(userId, next);
      return next;
    });
  };

  useEffect(() => {
    fetchTasks();
    checkBusinessStatus();
    fetchMyShortLinks();
    fetchExchangeRate();
    const onWorkflowUpdated = () => {
      fetchTasks();
    };
    window.addEventListener(TASK_WORKFLOW_UPDATED_EVENT, onWorkflowUpdated);
    return () => window.removeEventListener(TASK_WORKFLOW_UPDATED_EVENT, onWorkflowUpdated);
  }, []);

  const fetchExchangeRate = async () => {
    try {
      const { data } = await supabase.from('app_settings').select('value').eq('key', 'credit_exchange_rate').maybeSingle();
      const parsed = Number(data?.value);
      if (parsed > 0) setExchangeRate(parsed);
    } catch {
      // Keep default 100
    }
  };

  const fetchMyShortLinks = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('short_links').select('*').eq('user_id', user.id).eq('is_active', true).order('created_at', { ascending: false });
    setMyShortLinks(data || []);
  };

  const checkBusinessStatus = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('profiles').select('business_name, state').eq('user_id', user.id).maybeSingle();
    setIsBusiness(!!data?.business_name);
    setUserProfileState(data?.state || null);
    setProfileStateLoaded(true);
  };

  const fetchTasks = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setUid(user.id);
    const localAccepted = loadAcceptedTasksFromStorage(user.id);

    // Run 48h auto-approval before reading completion & submission records
    await callRpc('auto_approve_expired_task_proofs', {});

    // Owner Mode: a user's own campaigns are shown with management tools,
    // never with "do this task" actions.
    // Also fetch completed tasks & submitted proofs joined with tasks(*) so closed
    // campaigns remain counted in earnings analytics and status sections.
    const [
      { data: profileRow },
      { data: othersData },
      { data: mineData },
      { data: comps },
      { data: proofs },
      acceptancesRes,
    ] = await Promise.all([
      supabase.from('profiles').select('business_name, state').eq('user_id', user.id).maybeSingle(),
      supabase.from('tasks').select('*').eq('is_active', true).neq('creator_id', user.id).order('created_at', { ascending: false }),
      supabase.from('tasks').select('*').eq('creator_id', user.id).order('created_at', { ascending: false }),
      supabase.from('task_completions').select('task_id, created_at, tasks(*)').eq('user_id', user.id),
      (supabase.from as any)('task_proof_submissions')
        .select('id, task_id, status, rejection_reason, proof_url, proof_text, auto_approved, created_at, reviewed_at, expires_at, tasks(*)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('task_acceptances')
        .select('task_id, status, accepted_at, platform_used')
        .eq('user_id', user.id),
    ]);

    setIsBusiness(!!profileRow?.business_name);
    setUserProfileState(profileRow?.state || null);
    setProfileStateLoaded(true);

    const currentTasks = [...(mineData || []), ...(othersData || [])];
    setTasks(currentTasks);

    const myTaskIds = (mineData || []).map((t: any) => t.id).filter(Boolean);
    if (myTaskIds.length > 0) {
      const { data: pendingRows } = await (supabase.from as any)('task_proof_submissions')
        .select('id, user_id')
        .in('task_id', myTaskIds)
        .eq('status', 'pending');

      if (pendingRows && pendingRows.length > 0) {
        const uids = Array.from(new Set(pendingRows.map((r: any) => r.user_id).filter(Boolean))) as string[];
        const activeActors = await fetchPublicTaskActors(uids);
        const validPendingCount = pendingRows.filter((r: any) => Boolean(activeActors[r.user_id])).length;
        setCreatorPendingCount(validPendingCount);
      } else {
        setCreatorPendingCount(0);
      }
    } else {
      setCreatorPendingCount(0);
    }

    const histMap: Record<string, any> = {};
    const compAtMap: Record<string, string> = {};
    const completedIds: string[] = [];

    (comps || []).forEach((c: any) => {
      if (!c?.task_id) return;
      completedIds.push(c.task_id);
      if (c.created_at) compAtMap[c.task_id] = c.created_at;
      if (c.tasks) histMap[c.task_id] = c.tasks;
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
      if (p.tasks) histMap[p.task_id] = p.tasks;
    });

    // Merge Postgres task_acceptances so accepted drafts persist across devices
    const mergedAcceptedBase: Record<string, AcceptedTaskRecord> = { ...localAccepted };
    if (!acceptancesRes.error && Array.isArray(acceptancesRes.data)) {
      acceptancesRes.data.forEach((acc: any) => {
        if (!acc?.task_id || acc.status !== 'in_progress') return;
        const existing = mergedAcceptedBase[acc.task_id];
        if (!existing) {
          mergedAcceptedBase[acc.task_id] = {
            status: 'in_progress',
            acceptedAt: acc.accepted_at || new Date().toISOString(),
            platformUsed: acc.platform_used || undefined,
          };
        }
      });
    }

    // Preserve task metadata for accepted drafts whose campaign may have paused/filled
    const knownIds = new Set([
      ...currentTasks.map((t: any) => t.id),
      ...Object.keys(histMap),
    ]);
    const missingAcceptedIds = Object.keys(mergedAcceptedBase).filter(
      (tid) => mergedAcceptedBase[tid]?.status === 'in_progress' && !knownIds.has(tid)
    );
    if (missingAcceptedIds.length > 0) {
      const { data: extraTasks } = await supabase
        .from('tasks')
        .select('*')
        .in('id', missingAcceptedIds);
      (extraTasks || []).forEach((t: any) => {
        histMap[t.id] = t;
      });
    }

    setHistoryTasks(histMap);
    setCompletions(Array.from(new Set(completedIds)));
    setCompletedAtMap(compAtMap);
    setMyProofs(pm);

    // Sync database completion and submission status with localStorage accepted state
    const { synced, changed } = reconcileAcceptedTasks(mergedAcceptedBase, completedIds, pm);
    if (changed) {
      saveAcceptedTasksToStorage(user.id, synced);
    }
    setAcceptedTasks(synced);

    const creatorIds = Array.from(
      new Set(
        [...currentTasks, ...Object.values(histMap)]
          .map((t: any) => t?.creator_id)
          .filter(Boolean),
      ),
    );
    if (creatorIds.length > 0) {
      fetchPublicTaskActors(creatorIds)
        .then((actors) => setCreatorActors((prev) => ({ ...prev, ...actors })))
        .catch(() => {});
    }
  };

  const toggleTaskActive = async (task: any) => {
    const { error } = await supabase.from('tasks').update({ is_active: !task.is_active }).eq('id', task.id);
    if (error) { toast.error(error.message); return; }
    toast.success(task.is_active ? 'Campaign paused' : 'Campaign resumed');
    fetchTasks();
  };

  const deleteTask = async (task: any) => {
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) { toast.error(error.message); return; }
    toast.success('Campaign deleted');
    fetchTasks();
  };

  const handleFlyerSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5MB"); return; }
    setFlyerFile(file);
    setFlyerPreview(URL.createObjectURL(file));
  };

  const uploadFlyer = async (userId: string): Promise<{ url: string | null; failed: boolean }> => {
    if (!flyerFile) return { url: null, failed: false };
    setUploadingFlyer(true);
    const ext = (flyerFile.name.split('.').pop() || 'jpg').toLowerCase();
    const fileName = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabase.storage.from('task-flyers').upload(fileName, flyerFile, { upsert: false, contentType: flyerFile.type });
    setUploadingFlyer(false);
    if (error) { toast.error(`Failed to upload image: ${error.message}`); return { url: null, failed: true }; }
    const { data: urlData } = supabase.storage.from('task-flyers').getPublicUrl(fileName);
    return { url: urlData.publicUrl, failed: false };
  };

  const createTask = async () => {
    if (!requireActivation('create credit task adverts')) return;
    if (!newTask.title.trim()) { toast.error("Task title required"); return; }

    const chosenType = selectedTaskType || 'share';
    const availability = isTypeAllowedForCreation(chosenType);
    if (!availability.allowed) {
      toast.error(availability.reason || "This task type is currently disabled by administrator.");
      return;
    }

    const goalMeta = findTaskTypeMeta(chosenType);
    const isYtGoalType = Boolean(
      goalMeta?.youtube ||
      chosenType === 'youtube' ||
      String(chosenType || '').startsWith('youtube'),
    );
    // Type-specific validation
    if (chosenType === 'flyer_link' || chosenType === 'share') {
      if (!flyerFile && !flyerPreview) { toast.error("Please upload your promotional flyer image"); return; }
      if (!newTask.share_url.trim()) { toast.error("Destination share link is required"); return; }
    } else if (chosenType === 'description') {
      if (!newTask.description.trim()) { toast.error("Please provide the marketing text / description copy"); return; }
    } else if (chosenType === 'website_visit' || chosenType === 'app_promo') {
      if (!newTask.share_url.trim()) { toast.error("Destination link is required"); return; }
    } else if (isYtGoalType) {
      if (!newTask.share_url.trim()) { toast.error("YouTube URL required"); return; }
    }

    const targetConfig = resolveTaskTargetConfig({
      scope: targetScope,
      states: targetStates,
    });
    if (!targetConfig.valid) {
      toast.error(targetConfig.error || "Please select valid target state(s).");
      return;
    }

    const rewardPerPerson = Math.max(1, safeNonNegativeInt(newTask.reward_credits, 5));
    const maxPeople = Math.max(1, safeNonNegativeInt(newTask.max_completions, 1));
    const totalCost = rewardPerPerson * maxPeople;
    const deduction = computeSafeCreditDeduction(credits, totalCost);

    if (!deduction.ok) {
      toast.error(('reason' in deduction ? deduction.reason : undefined) || "Insufficient credits");
      return;
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Upload flyer if selected
    const { url: flyerUrl, failed } = await uploadFlyer(user.id);
    if (failed) return; // do not deduct credits if image upload failed

    const { error: creditError } = await supabase
      .from('profiles')
      .update({ credits: deduction.nextCredits })
      .eq('user_id', user.id);
    if (creditError) { toast.error("Failed to deduct credits"); return; }

    const secs = isYtGoalType
      ? Math.max(5, safeNonNegativeInt(ytRequiredWatchSeconds, safeNonNegativeInt(newTask.watch_seconds, 30)))
      : goalMeta?.timed
      ? Math.max(5, safeNonNegativeInt(newTask.watch_seconds, 30))
      : 0;
    const fullDescription = [newTask.description?.trim(), secs ? `⏱ Watch at least ${secs} seconds to earn.` : '']
      .filter(Boolean).join('\n');

    const { data: createdTask, error } = await supabase.from('tasks').insert([{
      title: newTask.title.trim(),
      description: fullDescription || null,
      reward_credits: rewardPerPerson,
      task_type: selectedTaskType || 'share',
      share_url: newTask.share_url?.trim() || null,
      creator_id: user.id,
      funded: true,
      max_completions: maxPeople,
      flyer_url: isYtGoalType ? (flyerUrl || flyerYtBoost) : (flyerUrl || null),
      target_state_scope: targetConfig.target_state_scope,
      target_states: targetConfig.target_states,
    }]).select('id').single();
    if (error) {
      await supabase.from('profiles').update({ credits: deduction.current }).eq('user_id', user.id);
      const errMsg = error.message || '';
      if (/target_state/i.test(errMsg)) {
        toast.error("State targeting requires the latest database migration before creating targeted tasks.");
      } else {
        toast.error(errMsg || "Failed to create task");
      }
      return;
    }

    if (createdTask?.id && newTask.share_url.trim() && (shareLinkMode === 'smart' || (trackWithSmartLink && !isYtGoalType))) {
      await createOrBindTaskShortLink({
        userId: user.id,
        taskId: createdTask.id,
        rawUrl: newTask.share_url,
        taskTitle: newTask.title.trim(),
      });
      fetchMyShortLinks();
    }

    onCreditsUpdate(deduction.nextCredits);
    toast.success(`Task created! ${totalCost} credits deducted (${rewardPerPerson} × ${maxPeople} people).`);
    setNewTask({ title: '', description: '', reward_credits: '5', share_url: '', max_completions: '10', watch_seconds: '30' });
    setFlyerFile(null);
    setFlyerPreview(null);
    setTargetScope('all');
    setTargetStates([]);
    setShowCreate(false);
    setSelectedTaskType(null);
    notifyTaskWorkflowUpdated();
    fetchTasks();
  };

  const SHARE_PLATFORMS = [
    { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, color: 'bg-green-500', build: (text: string, url: string) => `https://wa.me/?text=${encodeURIComponent(url ? `${text}\n${url}` : text)}` },
    { key: 'facebook', label: 'Facebook', icon: Facebook, color: 'bg-blue-600', build: (text: string, url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url || window.location.origin)}&quote=${encodeURIComponent(text)}` },
    { key: 'telegram', label: 'Telegram', icon: Send, color: 'bg-sky-500', build: (text: string, url: string) => `https://t.me/share/url?url=${encodeURIComponent(url || window.location.origin)}&text=${encodeURIComponent(text)}` },
    { key: 'twitter', label: 'X / Twitter', icon: Share2, color: 'bg-black', build: (text: string, url: string) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}${url ? `&url=${encodeURIComponent(url)}` : ''}` },
    { key: 'pinterest', label: 'Pinterest', icon: Image, color: 'bg-red-600', build: (text: string, url: string, img?: string) => `https://pinterest.com/pin/create/button/?url=${encodeURIComponent(url || window.location.origin)}&description=${encodeURIComponent(text)}${img ? `&media=${encodeURIComponent(img)}` : ''}` },
    { key: 'instagram', label: 'Instagram (copy)', icon: Instagram, color: 'bg-pink-600', build: () => '' /* IG has no web share — copy + open */ },
  ];

  const openShare = async (task: any, platformKey: string) => {
    const platform = SHARE_PLATFORMS.find(p => p.key === platformKey);
    if (!platform) return;
    
    let smartUrl = task.share_url || '';
    if (task.share_url) {
      smartUrl = (await getOrCreateTaskShareUrl(task.id)) || task.share_url;
    }
    const text = [task.title, task.description].filter(Boolean).join('\n\n');
    
    if (platformKey === 'instagram') {
      const copyPayload = smartUrl ? `${text}\n\n${smartUrl}` : text;
      navigator.clipboard.writeText(copyPayload);
      toast.success('Caption & link copied! Open Instagram to paste.');
      window.open('https://www.instagram.com/', '_blank');
    } else {
      window.open(platform.build(text, smartUrl, task.flyer_url), '_blank', 'noopener,noreferrer');
    }
  };

  const copyTaskDescription = (task: any) => {
    const text = [task.title, task.description, task.share_url].filter(Boolean).join('\n\n');
    navigator.clipboard.writeText(text);
    setCopiedTaskId(task.id);
    toast.success('📋 Task copy text copied to clipboard!');
    setTimeout(() => setCopiedTaskId(null), 2500);
  };

  const acceptTask = async (task: any) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      toast.error("Please sign in to accept tasks.");
      return;
    }

    if (!requireActivation('accept credit tasks & earn rewards')) return;

    if (completions.includes(task.id)) {
      toast.info("You have already completed this task!");
      return;
    }

    if (!task.is_official && task.creator_id === user.id) {
      toast.error("You can't complete your own task!");
      return;
    }
    if (task.max_completions && task.completions_count >= task.max_completions) {
      toast.error("This task has reached its maximum number of completions.");
      return;
    }

    const eligibility = isUserEligibleForTaskByState(task, userProfileState, user.id);
    if (!eligibility.eligible) {
      toast.error(eligibility.message || "This task is not available for your registered state.");
      return;
    }

    // Intercept YouTube Tasks: Launch dedicated interactive Watch & Subscribe player
    if (isYouTubeCreditTask(task)) {
      recordTaskViewSafe(task.id);
      acceptTaskInDatabase(task.id, 'youtube');
      setYtActiveTask(task);
      setYtElapsed(0);
      setYtHasSubscribed(false);
      setYtHasLiked(false);
      return;
    }

    // Official platform promotional tasks keep instant share verification
    if (task.is_official) {
      setShareTarget({ task });
      return;
    }

    // Community/advertiser tasks: persist accepted "In Progress" state and launch Job Workstation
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

  const handleWorkstationShare = async (task: any, platformKey: string) => {
    await performWorkstationShare(task, platformKey, (taskId, usedPlatform) => {
      if (uid) {
        persistAcceptedTask(uid, taskId, { platformUsed: usedPlatform });
        acceptTaskInDatabase(taskId, usedPlatform);
        notifyTaskWorkflowUpdated(taskId);
      }
    });
  };

  const handleOpenProofFromWorkstation = (task: any) => {
    if (!requireActivation('submit credit task proofs')) return;
    const eligibility = isUserEligibleForTaskByState(task, userProfileState, uid);
    if (!eligibility.eligible) {
      toast.error(eligibility.message || "This task is restricted to another Nigerian state.");
      setWorkstationTask(null);
      return;
    }
    setWorkstationTask(null);
    setProofTask(task);
  };

  const startVerification = (task: any, platformKey: string) => {
    if (!requireActivation('submit credit task proofs')) return;
    openShare(task, platformKey);
    setShareTarget(null);

    // Community/advertiser tasks: earner must upload proof; credits paid after review
    if (!task.is_official) {
      setTimeout(() => setProofTask(task), 600);
      return;
    }

    setVerifyingTaskId(task.id);
    toast.info("⏳ Sharing... Verifying in 15 seconds. Stay on the share page!", { duration: 15000 });

    setTimeout(async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          setVerifyingTaskId(null);
          return;
        }

        // 1. Official platform sharing uses its own idempotent server-side reward.
        if (task.is_official) {
          const { data, error } = await callRpc<any>('claim_platform_share_reward', {});
          if (error) {
            setVerifyingTaskId(null);
            toast.error(error.message || "Could not confirm the sharing reward.");
            return;
          }
          const result = parseDailyTaskRewardResult(data);
          if (!result.success) {
            setVerifyingTaskId(null);
            toast.info(('error' in result ? result.error : undefined) || "Could not confirm the sharing reward.");
            return;
          }
          const updatedCredits = result.newBalance ?? credits + result.creditsAwarded;
          onCreditsUpdate(updatedCredits);
          setCompletions(prev => Array.from(new Set([...prev, task.id])));
          setVerifyingTaskId(null);
          playRewardSound();
          toast.success(`🎉 Incredible! ${result.creditsAwarded} Credits have been added to your balance!`);
          return;
        }

        // 2. Community and advertiser completion stays inside one database transaction.
        const { data: rpcData, error: rpcErr } = await callRpc<any>('complete_credit_task', {
          p_task_id: task.id,
        });
        if (rpcErr) {
          setVerifyingTaskId(null);
          toast.error(rpcErr.message || "Could not complete the task.");
          return;
        }
        const result = parseDailyTaskRewardResult(rpcData);
        if (!result.success) {
          setVerifyingTaskId(null);
          toast.info(('error' in result ? result.error : undefined) || "Could not complete the task.");
          return;
        }
        onCreditsUpdate(result.newBalance ?? credits + result.creditsAwarded);
        setCompletions(prev => Array.from(new Set([...prev, task.id])));
        setVerifyingTaskId(null);
        playRewardSound();
        toast.success(`🎉 Earned ${result.creditsAwarded} credits!`);
        fetchTasks();
        return;
      } catch (err: any) {
        setVerifyingTaskId(null);
        toast.error(err.message || "Task verification failed");
      }
    }, 15000);
  };

  const totalCost = (parseInt(newTask.reward_credits) || 5) * (parseInt(newTask.max_completions) || 1);

  const {
    createdTasks,
    displayedTasks,
    performanceStats,
    categoryCounts,
    discoveryCategories,
    effectiveSelectedCategory,
    sectionTotalCount,
  } = useMemo(() => {
    const taskMap = new Map<string, any>();
    tasks.forEach((t) => {
      if (t?.id) taskMap.set(t.id, t);
    });
    Object.values(historyTasks).forEach((t) => {
      if (t?.id && !taskMap.has(t.id)) {
        taskMap.set(t.id, t);
      }
    });

    const merged = Array.from(taskMap.values());
    const ownerTasks: any[] = [];
    const uncompletedTasks: any[] = [];
    const pendingReviewTasks: any[] = [];
    const completedTasks: any[] = [];
    const availableTasks: any[] = [];

    merged.forEach((task) => {
      const isOwner = !!uid && task.creator_id === uid;
      if (isOwner) {
        ownerTasks.push(task);
        return;
      }
      const isCompleted = completions.includes(task.id) || myProofs[task.id]?.status === 'approved';
      if (isCompleted) {
        completedTasks.push(task);
        return;
      }
      const isPendingReview = myProofs[task.id]?.status === 'pending';
      if (isPendingReview) {
        pendingReviewTasks.push(task);
        return;
      }
      const isRejected = myProofs[task.id]?.status === 'rejected';
      if (isRejected) {
        uncompletedTasks.push(task);
        return;
      }

      const eligibility = isUserEligibleForTaskByState(task, userProfileState, uid);
      if (!eligibility.eligible) {
        return;
      }

      const isInProgress = acceptedTasks[task.id]?.status === 'in_progress';
      if (isInProgress) {
        uncompletedTasks.push(task);
        return;
      }

      const spotsRemaining = getTaskSpotsRemaining(task);
      const hasSpots = spotsRemaining === null || spotsRemaining > 0;
      if (task.is_active !== false && task.funded !== false && !isTaskExpired(task) && hasSpots) {
        availableTasks.push(task);
      }
    });

    // Sort completed & pending review newest-first by engagement timestamp
    pendingReviewTasks.sort((a, b) => {
      const ta = new Date(myProofs[a.id]?.createdAt || a.created_at || 0).getTime();
      const tb = new Date(myProofs[b.id]?.createdAt || b.created_at || 0).getTime();
      return tb - ta;
    });
    completedTasks.sort((a, b) => {
      const ta = new Date(completedAtMap[a.id] || myProofs[a.id]?.reviewedAt || a.created_at || 0).getTime();
      const tb = new Date(completedAtMap[b.id] || myProofs[b.id]?.reviewedAt || b.created_at || 0).getTime();
      return tb - ta;
    });

    const sumRewards = (list: any[]) =>
      list.reduce((sum, t) => sum + Number(t.reward_credits || 5), 0);

    const stats: TaskPerformanceStats = {
      availableCount: availableTasks.length,
      uncompletedCount: uncompletedTasks.length,
      uncompletedPotentialCredits: sumRewards(uncompletedTasks),
      pendingReviewCount: pendingReviewTasks.length,
      pendingReviewCredits: sumRewards(pendingReviewTasks),
      completedCount: completedTasks.length,
      totalEarnedCredits: sumRewards(completedTasks),
      totalPerformedCount: completedTasks.length + pendingReviewTasks.length,
      createdCount: ownerTasks.length,
      creatorPendingReviewCount: creatorPendingCount,
    };

    let sectionBaseTasks: any[] = [];
    if (activeSection === 'uncompleted') {
      sectionBaseTasks = uncompletedTasks;
    } else if (activeSection === 'pending_review') {
      sectionBaseTasks = pendingReviewTasks;
    } else if (activeSection === 'completed') {
      sectionBaseTasks = completedTasks;
    } else {
      sectionBaseTasks = [
        ...ownerTasks,
        ...uncompletedTasks,
        ...pendingReviewTasks,
        ...availableTasks,
        ...completedTasks,
      ];
    }

    const counts = computeTaskCategoryCounts(sectionBaseTasks, liveCategories, liveTaskTypes);
    const discoveryCategories = getDiscoveryCategoryList(counts);
    const effectiveSelectedCategory =
      selectedCategory !== 'all' && !discoveryCategories.some((c) => c.key === selectedCategory)
        ? 'all'
        : selectedCategory;
    const categoryFiltered = filterTasksByCategory(
      sectionBaseTasks,
      effectiveSelectedCategory,
      liveTaskTypes,
      liveCategories,
    );

    return {
      createdTasks: ownerTasks,
      displayedTasks: categoryFiltered,
      performanceStats: stats,
      categoryCounts: counts,
      discoveryCategories,
      effectiveSelectedCategory,
      sectionTotalCount: sectionBaseTasks.length,
    };
  }, [tasks, historyTasks, completions, completedAtMap, myProofs, acceptedTasks, uid, userProfileState, activeSection, selectedCategory, creatorPendingCount, liveCategories, liveTaskTypes, getDiscoveryCategoryList]);

  useEffect(() => {
    if (selectedCategory !== 'all' && effectiveSelectedCategory === 'all') {
      setSelectedCategory('all');
    }
  }, [selectedCategory, effectiveSelectedCategory]);

  // Resolve deep-linked task management requests (from URL params, localStorage, or runtime notification click)
  const applyManageTarget = (target: { taskId?: string | null; taskTitle?: string | null }) => {
    const { taskId, taskTitle } = target;
    setActiveSection('manage');
    if (taskId) {
      setSelectedManageTaskId(taskId);
      return;
    }
    if (taskTitle) {
      const normalized = taskTitle.trim().toLowerCase();
      const matched = createdTasks.find(
        (t) =>
          (t.title || '').trim().toLowerCase() === normalized ||
          (t.title || '').trim().toLowerCase().includes(normalized)
      );
      if (matched) {
        setSelectedManageTaskId(matched.id);
        return;
      }
    }
    setSelectedManageTaskId(null);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlTaskId = params.get('manageTask');
    const urlTaskTitle = params.get('manageTaskTitle');
    const urlSection = params.get('taskSection');

    let stored: { taskId?: string | null; taskTitle?: string | null; requestedAt?: number } | null = null;
    try {
      const raw = localStorage.getItem(PENDING_MANAGE_TASK_STORAGE_KEY);
      if (raw) stored = JSON.parse(raw);
    } catch {
      stored = null;
    }

    const effectiveTaskId = urlTaskId || stored?.taskId || null;
    const effectiveTaskTitle = urlTaskTitle || stored?.taskTitle || null;
    const shouldOpenManage = urlSection === 'manage' || Boolean(effectiveTaskId || effectiveTaskTitle);

    if (shouldOpenManage) {
      // Wait until createdTasks loaded if matching by title
      if (!effectiveTaskId && effectiveTaskTitle && createdTasks.length === 0 && !uid) {
        return;
      }
      applyManageTarget({ taskId: effectiveTaskId, taskTitle: effectiveTaskTitle });
      try {
        localStorage.removeItem(PENDING_MANAGE_TASK_STORAGE_KEY);
        if (urlTaskId || urlTaskTitle || urlSection) {
          params.delete('manageTask');
          params.delete('manageTaskTitle');
          params.delete('taskSection');
          const qs = params.toString();
          window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  }, [createdTasks, uid]);

  useEffect(() => {
    const onManageEvent = (e: any) => {
      const detail = e?.detail || {};
      applyManageTarget({ taskId: detail.taskId, taskTitle: detail.taskTitle });
      try {
        localStorage.removeItem(PENDING_MANAGE_TASK_STORAGE_KEY);
      } catch {}
    };
    window.addEventListener('ggd-manage-task', onManageEvent);
    return () => window.removeEventListener('ggd-manage-task', onManageEvent);
  }, [createdTasks]);

  return (
    <div className="space-y-4">
      {/* Slides at top of task feed */}
      {isEnabled('slides') && <SlideCarousel />}

      {/* Earn summary header */}
      <div className="rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 text-white p-3.5 flex flex-wrap items-center justify-between gap-2.5 shadow-lg shadow-orange-500/20">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center">
            <Wallet className="h-4 w-4" />
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold tracking-wider opacity-80">Your Credits</p>
            <p className="text-lg font-black leading-tight tabular-nums">{credits.toLocaleString()}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowTaskWithdrawal((prev) => !prev)}
            className="bg-black/25 hover:bg-black/40 text-white border border-white/25 text-xs rounded-full px-3.5 font-bold"
          >
            <Wallet className="h-3 w-3 mr-1.5" />
            {showTaskWithdrawal ? 'Hide Cashout' : 'Withdraw Credits'}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (!requireActivation('create credit task adverts')) return;
              setShowCreate((prev) => !prev);
              setSelectedTaskType(null);
              setTargetScope('all');
              setTargetStates([]);
            }}
            className="bg-white text-orange-600 hover:bg-white/90 text-xs rounded-full px-4 font-bold shadow-md cursor-pointer"
          >
            <Plus className="h-3 w-3 mr-1" />New Task
          </Button>
        </div>
      </div>

      {/* Daily Task Credit Withdrawal Drawer/Card */}
      {showTaskWithdrawal && (
        <TaskCreditWithdrawal
          credits={credits}
          onCreditsUpdate={onCreditsUpdate}
          onNavigate={onNavigate}
        />
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Gift className="h-5 w-5 text-orange-500" />Credit Tasks (Community Promotion)
        </h2>
        {profileStateLoaded && userProfileState && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground bg-muted/40 border border-border/50 px-2.5 py-1 rounded-lg">
            <MapPin className="h-3 w-3 text-orange-500" />
            Showing tasks for {userProfileState} &amp; All States
          </span>
        )}
      </div>

      {profileStateLoaded && !userProfileState && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 min-w-0">
            <MapPin className="h-4 w-4 text-amber-500 shrink-0" />
            <span>
              Add your Nigerian state in Profile Settings to also see Daily Tasks targeted specifically to your state.
            </span>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="font-bold text-amber-600 dark:text-amber-200 underline underline-offset-2 shrink-0"
            >
              Update Profile State
            </button>
          )}
        </div>
      )}

      {/* Task Performance Analytics & Section Switcher */}
      <TaskPerformancePanel
        stats={performanceStats}
        exchangeRate={exchangeRate}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
      />

      {/* Category Filter Bar for Daily Task Discovery */}
      {activeSection !== 'manage' && (
        <div className="space-y-2" aria-label="Filter Daily Tasks by category">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 sm:flex-wrap sm:overflow-visible">
            {(() => {
              const AllIcon = ALL_TASKS_CATEGORY_META.icon;
              const isAllActive = selectedCategory === 'all';
              return (
                <button
                  type="button"
                  aria-pressed={isAllActive}
                  onClick={() => setSelectedCategory('all')}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all min-h-[36px] ${
                    isAllActive
                      ? 'bg-gradient-to-r from-orange-500 to-amber-600 text-white border-transparent shadow-sm shadow-orange-500/20'
                      : 'bg-card hover:bg-muted/60 text-foreground border-border/70'
                  }`}
                >
                  <AllIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>{ALL_TASKS_CATEGORY_META.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-md tabular-nums ${
                      isAllActive ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {categoryCounts.all}
                  </span>
                </button>
              );
            })()}

            {discoveryCategories.map((catRecord) => {
              const cat = toTaskCategoryDefinition(catRecord);
              const CatIcon = cat.icon;
              const isActive = effectiveSelectedCategory === cat.key;
              const count = categoryCounts[cat.key] || 0;
              return (
                <button
                  key={cat.key}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedCategory(isActive ? 'all' : cat.key)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all min-h-[36px] ${
                    isActive
                      ? `${cat.chipActiveClassName} shadow-sm`
                      : 'bg-card hover:bg-muted/60 text-foreground border-border/70'
                  }`}
                >
                  <CatIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>{cat.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-md tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {effectiveSelectedCategory !== 'all' && (() => {
            const activeMeta = getTaskCategoryMeta(effectiveSelectedCategory, liveCategories, liveTaskTypes);
            const ActiveIcon = activeMeta.icon;
            return (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <ActiveIcon className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                  <span className="font-semibold text-foreground truncate">
                    Showing {displayedTasks.length} {activeMeta.label} task{displayedTasks.length === 1 ? '' : 's'}
                    {sectionTotalCount > displayedTasks.length ? ` of ${sectionTotalCount}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="text-[11px] font-bold text-orange-500 hover:underline shrink-0"
                >
                  Clear filter
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* Task Creation Modal Pop-up */}
      <Dialog open={showCreate} onOpenChange={(open) => { setShowCreate(open); if (!open) { setSelectedTaskType(null); setTargetScope('all'); setTargetStates([]); } }}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 border border-orange-500/30 bg-card shadow-2xl">
          <DialogHeader className="space-y-1 pb-3 border-b border-border/40">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-base font-extrabold flex items-center gap-2 text-foreground">
                <Gift className="h-5 w-5 text-orange-500" />
                {selectedTaskType ? (
                  selectedTaskType === 'flyer_link' ? 'Create Main Flyer & Link Task' :
                  selectedTaskType === 'description' ? 'Create Description & Copy Task' :
                  isYouTubeGoal(selectedTaskType) ? `Create ${findTaskTypeMeta(selectedTaskType)?.label || 'YouTube Video'} Task` :
                  findTaskTypeMeta(selectedTaskType) ? `Create ${findTaskTypeMeta(selectedTaskType)!.label} Task` :
                  'Create Full Promo Campaign'
                ) : 'Create Community Credit Task'}
              </DialogTitle>
              {selectedTaskType && (
                <Button variant="ghost" size="sm" onClick={() => setSelectedTaskType(null)} className="h-7 text-xs text-muted-foreground rounded-full px-2.5">
                  Change Type
                </Button>
              )}
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              {selectedTaskType ? 'Configure task details, reach, and reward budget below.' : 'Choose how community members will promote your campaign for GGD Credits.'}
            </DialogDescription>
          </DialogHeader>

          {/* Task Type Selector / Creator Options */}
          {!selectedTaskType && (
            <div className="space-y-3 py-3">
              {creationGoals.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/10 p-5 text-center space-y-2">
                  <AlertCircle className="h-8 w-8 text-amber-500 mx-auto" />
                  <p className="text-sm font-bold text-foreground">Task Creation Currently Unavailable</p>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    All Daily Task types are temporarily paused by the administrator. Existing active tasks remain available to perform.
                  </p>
                </div>
              ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {creationGoals.map((g) => {
                  const Icon = g.icon;
                  const isYt = g.youtube;
                  const catMeta = getTaskCategoryMeta(g.categoryKey, liveCategories, liveTaskTypes);
                  return (
                    <Card
                      key={g.key}
                      className={`border cursor-pointer transition-all hover:shadow-md overflow-hidden group p-1 ${
                        isYt
                          ? 'border-red-500/30 hover:border-red-500/60 bg-gradient-to-br from-red-500/5 to-transparent'
                          : 'border-border/80 hover:border-orange-500/60 bg-gradient-to-br from-card to-muted/20'
                      }`}
                      onClick={() => setSelectedTaskType(g.key)}
                    >
                      <CardContent className="p-3.5 flex items-start gap-3">
                        <div className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                          isYt ? 'bg-red-500/15 text-red-600' : 'bg-orange-500/15 text-orange-600'
                        }`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="text-xs font-bold text-foreground">{g.label}</h4>
                            <span className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded-full border ${catMeta.badgeClassName}`}>
                              {catMeta.shortLabel}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-tight">{g.hint}</p>
                          <div className="flex items-center gap-2 mt-1 text-[9.5px] text-muted-foreground">
                            <span><Coins className="h-2.5 w-2.5 inline mr-0.5 text-orange-500" />From 5 cr</span>
                            {g.timed && <span>• Timed watch</span>}
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-orange-500 transition-colors shrink-0 mt-1" />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
              )}

              <Button variant="outline" onClick={() => setShowCreate(false)} className="w-full text-xs text-muted-foreground h-10 rounded-xl mt-2 cursor-pointer">
                Cancel
              </Button>
            </div>
          )}

          {/* Create Task Form — Same Flow for all options */}
          {selectedTaskType && (() => {
            const isYtSelected = isYouTubeGoal(selectedTaskType) || Boolean(findTaskTypeMeta(selectedTaskType)?.youtube);
            const selectedGoalMeta = findTaskTypeMeta(selectedTaskType);
            const selectedCatMeta = getTaskCategoryMeta({ task_type: selectedTaskType }, liveCategories, liveTaskTypes);
            const SelectedCatIcon = selectedCatMeta.icon;
            return (
        <Card className={`border overflow-hidden animate-in fade-in slide-in-from-right-4 duration-300 ${
          selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit'
            ? 'border-blue-500/30 bg-gradient-to-b from-blue-500/5 to-transparent'
            : selectedTaskType === 'description'
            ? 'border-purple-500/30 bg-gradient-to-b from-purple-500/5 to-transparent'
            : isYtSelected
            ? 'border-red-500/30 bg-gradient-to-b from-red-500/5 to-transparent'
            : selectedTaskType === 'app_promo'
            ? 'border-emerald-500/30 bg-gradient-to-b from-emerald-500/5 to-transparent'
            : 'border-orange-500/30 bg-gradient-to-b from-orange-500/5 to-transparent'
        }`}>
          <CardContent className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                {selectedTaskType === 'flyer_link' ? (
                  <><ImageIcon className="h-4 w-4 text-blue-500" />Create Main Flyer & Link Task</>
                ) : selectedTaskType === 'description' ? (
                  <><FileText className="h-4 w-4 text-purple-500" />Create Description & Text Copy Task</>
                ) : isYtSelected ? (
                  <><YouTubeLogo className="h-4 w-4" />{selectedGoalMeta?.label || 'Create YouTube Video Task'}</>
                ) : (
                  <><SelectedCatIcon className="h-4 w-4 text-orange-500" />{selectedGoalMeta ? `Create ${selectedGoalMeta.label} Task` : 'Create Full Promo Campaign'}</>
                )}
              </h3>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" onClick={() => setSelectedTaskType(null)} className="h-7 text-[10px] text-muted-foreground rounded-full px-2">
                  Change type
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setShowCreate(false); setSelectedTaskType(null); }} className="h-7 w-7 p-0 rounded-full">
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Credit wallet info */}
            <div className={`flex items-center gap-2 rounded-xl px-3 py-2.5 ${
              selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit'
                ? 'bg-blue-500/10'
                : selectedTaskType === 'description'
                ? 'bg-purple-500/10'
                : isYtSelected
                ? 'bg-red-500/10'
                : selectedTaskType === 'app_promo'
                ? 'bg-emerald-500/10'
                : 'bg-orange-500/10'
            }`}>
              <Wallet className={`h-4 w-4 ${
                selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit' ? 'text-blue-500' : selectedTaskType === 'description' ? 'text-purple-500' : isYtSelected ? 'text-red-500' : selectedTaskType === 'app_promo' ? 'text-emerald-500' : 'text-orange-500'
              }`} />
              <span className="text-xs text-muted-foreground">Your balance:</span>
              <span className={`text-sm font-bold ${
                selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit' ? 'text-blue-500' : selectedTaskType === 'description' ? 'text-purple-500' : isYtSelected ? 'text-red-500' : selectedTaskType === 'app_promo' ? 'text-emerald-500' : 'text-orange-500'
              }`}>{credits} credits</span>
            </div>

            {/* Task Title */}
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block font-semibold uppercase tracking-wider">Task Title *</Label>
              <Input
                placeholder={
                  selectedTaskType === 'flyer_link' ? 'e.g., Share 50% Off Promo Flyer on WhatsApp & Facebook' :
                  selectedTaskType === 'description' ? 'e.g., Copy & Post New App Launch Caption' :
                  selectedTaskType === 'website_visit' ? 'e.g., Visit Our New Storefront & Screenshot Landing Page' :
                  selectedTaskType === 'app_promo' ? 'e.g., Download & Sign Up on Our Mobile App' :
                  isYtSelected ? 'e.g., Watch GGD Product Demo Video' :
                  'e.g., Share Special Offer on Social Media'
                }
                value={newTask.title}
                onChange={e => setNewTask({ ...newTask, title: e.target.value })}
                className="h-11 text-sm rounded-2xl border-border/40 bg-muted/30 font-medium"
              />
            </div>

            {/* Flyer / Image Upload */}
            {!isYtSelected && (
              <div>
                <Label className="text-[10px] text-muted-foreground mb-1 block font-semibold uppercase tracking-wider">
                  {selectedTaskType === 'flyer_link' ? 'Main Promotional Flyer * (Required)' :
                   selectedTaskType === 'share' ? 'Task Flyer / Banner Image *' :
                   'Optional Flyer / Image Attachment'}
                </Label>
                <input type="file" id="taskFlyerInput" accept="image/*" onChange={handleFlyerSelect} className="hidden" />
                {flyerPreview ? (
                  <div className="relative rounded-2xl overflow-hidden border border-border/40">
                    <img loading="lazy" src={flyerPreview} alt="Flyer preview" className="w-full h-40 object-cover" />
                    <Button variant="ghost" size="sm" onClick={() => { setFlyerFile(null); setFlyerPreview(null); }} className="absolute top-2 right-2 h-7 w-7 p-0 rounded-full bg-black/60 hover:bg-black/80 text-white">
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => document.getElementById('taskFlyerInput')?.click()}
                    className="w-full h-24 rounded-2xl border-dashed border-2 border-border/40 bg-muted/20 hover:bg-muted/30 flex flex-col items-center justify-center gap-1.5"
                  >
                    <ImageIcon className="h-6 w-6 text-muted-foreground" />
                    <span className="text-[11px] text-muted-foreground font-medium">
                      {selectedTaskType === 'flyer_link' ? 'Upload Main Flyer Image (Required)' : 'Upload flyer or promotional image'}
                    </span>
                  </Button>
                )}
              </div>
            )}

            {/* Description / Copywriting Text */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label className="text-[10px] text-muted-foreground block font-semibold uppercase tracking-wider">
                  {selectedTaskType === 'description' ? 'Marketing Description & Text Copy * (What users will copy)' :
                   selectedTaskType === 'share' ? 'Description & Ad Copy *' :
                   'Description & Instructions (Optional)'}
                </Label>
                {newTask.description && (
                  <span className="text-[9px] text-muted-foreground">{newTask.description.length} chars</span>
                )}
              </div>
              <Textarea
                placeholder={
                  selectedTaskType === 'description'
                    ? 'Paste your exact marketing text, sales pitch, or social media caption here. Community members will 1-click copy this exact text to broadcast.'
                    : 'Describe what needs to be done or provide additional promotional context...'
                }
                value={newTask.description}
                onChange={e => setNewTask({ ...newTask, description: e.target.value })}
                rows={selectedTaskType === 'description' ? 4 : 2}
                className="text-sm rounded-2xl border-border/40 bg-muted/30 resize-none"
              />
            </div>

            {/* YouTube Boost Creator Enhancements */}
            {isYtSelected && (
              <div className="space-y-3 bg-red-500/5 border border-red-500/20 rounded-2xl p-3">
                <div className="flex items-center gap-3">
                  <img
                    loading="lazy"
                    src={flyerYtBoost}
                    alt="YouTube Video Boost Engine"
                    className="w-16 h-16 rounded-xl object-cover border border-red-500/30 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-1">
                      <YouTubeLogo className="h-3.5 w-3.5" />
                      YouTube Monetization Growth Engine
                    </h4>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      Boost 4,000 Watch Hours, Views & Subscribers with verified community engagement.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <Label className="text-[9.5px] text-muted-foreground mb-1 block font-semibold uppercase">Campaign Goal</Label>
                    <Select value={ytObjective} onValueChange={(v: any) => setYtObjective(v)}>
                      <SelectTrigger className="h-9 rounded-xl bg-background border-border/50 text-xs font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="combo" className="text-xs">🚀 Full Combo (Watch + Sub)</SelectItem>
                        <SelectItem value="subscribers" className="text-xs">🔔 Boost Subscribers</SelectItem>
                        <SelectItem value="views" className="text-xs">🎬 Boost Watch Time & Views</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-[9.5px] text-muted-foreground mb-1 block font-semibold uppercase">Min Watch Time</Label>
                    <Select value={ytRequiredWatchSeconds} onValueChange={setYtRequiredWatchSeconds}>
                      <SelectTrigger className="h-9 rounded-xl bg-background border-border/50 text-xs font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="30" className="text-xs">30 Seconds</SelectItem>
                        <SelectItem value="60" className="text-xs">60 Seconds</SelectItem>
                        <SelectItem value="120" className="text-xs">2 Minutes (120s)</SelectItem>
                        <SelectItem value="300" className="text-xs">5 Minutes (300s)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            {/* Destination Link / Mode Switch */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-[10px] text-muted-foreground mb-1 block font-semibold uppercase tracking-wider">Credits/Person</Label>
                <div className="relative">
                  <Coins className={`absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${
                    selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit' ? 'text-blue-500' : selectedTaskType === 'description' ? 'text-purple-500' : isYtSelected ? 'text-red-500' : selectedTaskType === 'app_promo' ? 'text-emerald-500' : 'text-orange-500'
                  }`} />
                  <Input
                    type="number"
                    min={1}
                    value={newTask.reward_credits}
                    onChange={e => setNewTask({ ...newTask, reward_credits: e.target.value })}
                    className="h-11 text-sm pl-9 rounded-2xl border-border/40 bg-muted/30 font-medium"
                  />
                </div>
              </div>

              <div>
                <Label className="text-[10px] text-muted-foreground mb-1 block font-semibold uppercase tracking-wider">Max People</Label>
                <div className="relative">
                  <Users className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    type="number"
                    min={1}
                    value={newTask.max_completions}
                    onChange={e => setNewTask({ ...newTask, max_completions: e.target.value })}
                    className="h-11 text-sm pl-9 rounded-2xl border-border/40 bg-muted/30 font-medium"
                  />
                </div>
              </div>

              <div>
                <Label className="text-[10px] text-muted-foreground mb-1 block font-semibold uppercase tracking-wider">
                  {isYtSelected ? 'YouTube URL *' : selectedTaskType === 'description' ? 'Destination Link (Optional)' : 'Destination Link *'}
                </Label>
                {!isYtSelected && (
                  <div className="flex gap-1 mb-1">
                    <button type="button" onClick={() => setShareLinkMode('manual')} className={`flex-1 text-[9px] py-0.5 rounded-md font-semibold ${shareLinkMode === 'manual' ? 'bg-orange-500 text-white' : 'bg-muted text-muted-foreground'}`}>URL</button>
                    <button type="button" onClick={() => setShareLinkMode('smart')} className={`flex-1 text-[9px] py-0.5 rounded-md font-semibold ${shareLinkMode === 'smart' ? 'bg-orange-500 text-white' : 'bg-muted text-muted-foreground'}`}>Smart Links</button>
                  </div>
                )}
                {shareLinkMode === 'manual' || isYtSelected ? (
                  <Input
                    placeholder={isYtSelected ? 'https://youtube.com/watch?v=...' : 'https://...'}
                    value={newTask.share_url}
                    onChange={e => setNewTask({ ...newTask, share_url: e.target.value })}
                    className="h-11 text-sm rounded-2xl border-border/40 bg-muted/30"
                  />
                ) : myShortLinks.length > 0 ? (
                  <Select value={newTask.share_url} onValueChange={v => setNewTask({ ...newTask, share_url: v })}>
                    <SelectTrigger className="h-11 rounded-2xl bg-muted/30 border-border/40 text-xs"><SelectValue placeholder="Pick smart link" /></SelectTrigger>
                    <SelectContent>
                      {myShortLinks.map((sl: any) => (
                        <SelectItem key={sl.id} value={`${window.location.origin}/r/${sl.slug}`} className="text-xs">
                          {sl.title || sl.slug} ({sl.clicks} clicks)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="text-[9px] text-muted-foreground bg-muted/30 rounded-xl p-2">No smart links yet.</p>
                )}
              </div>
            </div>

            {!isYtSelected && shareLinkMode === 'manual' && (
              <label className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={trackWithSmartLink}
                  onChange={(e) => setTrackWithSmartLink(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-orange-500"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">
                    Track website clicks with GGD Smart Link
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Automatically wraps your website URL in a dedicated /r/ short link so you can measure total clicks, unique visitors, and repeat clicks separately from task completions.
                  </p>
                </div>
              </label>
            )}

            {/* State-based Targeting */}
            <DailyTaskStateTargetSelector
              scope={targetScope}
              selectedStates={targetStates}
              onChange={(nextScope, nextStates) => {
                setTargetScope(nextScope);
                setTargetStates(nextStates);
              }}
            />

            {/* Cost Summary */}
            <div className={`rounded-xl px-3 py-2.5 border ${
              selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit' ? 'bg-blue-500/5 border-blue-500/20' :
              selectedTaskType === 'description' ? 'bg-purple-500/5 border-purple-500/20' :
              isYtSelected ? 'bg-red-500/5 border-red-500/20' :
              selectedTaskType === 'app_promo' ? 'bg-emerald-500/5 border-emerald-500/20' :
              'bg-orange-500/5 border-orange-500/20'
            }`}>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Credits per person</span>
                <span className="font-semibold text-foreground">{parseInt(newTask.reward_credits) || 5}</span>
              </div>
              <div className="flex justify-between items-center text-xs mt-1">
                <span className="text-muted-foreground">Number of people</span>
                <span className="font-semibold text-foreground">× {parseInt(newTask.max_completions) || 1}</span>
              </div>
              <div className="border-t border-border/30 my-1.5" />
              <div className="flex justify-between items-center text-sm">
                <span className="font-bold text-foreground">Total Cost</span>
                <span className={`font-black ${
                  selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit' ? 'text-blue-600' :
                  selectedTaskType === 'description' ? 'text-purple-600' :
                  isYtSelected ? 'text-red-600' :
                  selectedTaskType === 'app_promo' ? 'text-emerald-600' :
                  'text-orange-600'
                }`}>{totalCost} credits</span>
              </div>
            </div>

            {totalCost > credits && (
              <div className="flex items-center gap-2 bg-red-500/10 rounded-xl px-3 py-2">
                <Zap className="h-3.5 w-3.5 text-red-500" />
                <p className="text-xs text-red-500 font-medium">Not enough credits. You need {totalCost} but have {credits}.</p>
              </div>
            )}

            <Button
              onClick={createTask}
              disabled={totalCost > credits || uploadingFlyer}
              className={`w-full text-white text-sm h-12 rounded-2xl font-bold shadow-lg transition-all ${
                selectedTaskType === 'flyer_link' || selectedTaskType === 'website_visit'
                  ? 'bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 shadow-blue-500/25'
                  : selectedTaskType === 'description'
                  ? 'bg-gradient-to-r from-purple-500 to-pink-600 hover:from-purple-600 hover:to-pink-700 shadow-purple-500/25'
                  : isYtSelected
                  ? 'bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 shadow-red-500/25'
                  : selectedTaskType === 'app_promo'
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 shadow-emerald-500/25'
                  : 'bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 shadow-orange-500/25'
              }`}
            >
              {uploadingFlyer ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Uploading Image...</> : (
                <><Wallet className="h-4 w-4 mr-2" />Fund & Create — {totalCost} credits</>
              )}
            </Button>
          </CardContent>
        </Card>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Dedicated YouTube Player & 1-Click Subscription Modal */}
      <Dialog open={!!ytActiveTask} onOpenChange={o => { if (!o) setYtActiveTask(null); }}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-3xl border border-red-500/30 bg-card shadow-2xl">
          {ytActiveTask && (() => {
            const ytId = extractYouTubeId(ytActiveTask.share_url);
            const reqSeconds = parseInt(ytActiveTask.required_watch_seconds || ytActiveTask.description?.match(/(\d+)\s*sec/i)?.[1] || '30', 10);
            const isWatchComplete = ytElapsed >= reqSeconds;
            const canClaim = isWatchComplete || ytHasSubscribed;
            const progressPercent = Math.min(100, Math.round((ytElapsed / reqSeconds) * 100));

            return (
              <div className="flex flex-col">
                {/* Header */}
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

                {/* Player Container */}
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
                        onClick={() => window.open(ytActiveTask.share_url, '_blank')}
                        className="mt-2 text-xs h-8 gap-1.5 text-white bg-white/10 hover:bg-white/20"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open on YouTube
                      </Button>
                    </div>
                  )}
                </div>

                {/* Interactive Progress & Actions */}
                <div className="p-4 space-y-3.5 bg-card">
                  {/* Progress Watch bar */}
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

                  {/* Direct 1-Click Subscribe Button & Like Action */}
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

                  {/* Claim Reward Button */}
                  <Button
                    disabled={!canClaim || ytClaiming}
                    onClick={claimYouTubeReward}
                    className={`w-full h-12 rounded-2xl font-bold text-sm shadow-md transition-all ${
                      canClaim
                        ? 'bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white shadow-emerald-500/25 animate-pulse'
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

      {/* Share Platform Picker Dialog */}
      <Dialog open={!!shareTarget} onOpenChange={o => { if (!o) setShareTarget(null); }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Share2 className="h-4 w-4 text-orange-500" /> Share & Earn Credits
            </DialogTitle>
          </DialogHeader>
          {shareTarget?.task && (
            <div className="space-y-3">
              {shareTarget.task.flyer_url && (
                <img loading="lazy" src={shareTarget.task.flyer_url} alt="" className="w-full h-32 object-cover rounded-xl" />
              )}
              <div className="bg-muted/40 rounded-xl p-3 space-y-1.5">
                <p className="text-sm font-bold text-foreground">{shareTarget.task.title}</p>
                {shareTarget.task.description && (
                  <p className="text-[11px] text-muted-foreground whitespace-pre-wrap">{shareTarget.task.description}</p>
                )}
                {shareTarget.task.share_url && (
                  <p className="text-[10px] text-blue-500 truncate">{shareTarget.task.share_url}</p>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full h-7 text-[10px] rounded-lg mt-1 font-semibold"
                  onClick={() => copyTaskDescription(shareTarget.task)}
                >
                  <Copy className="h-3 w-3 mr-1.5" />
                  {copiedTaskId === shareTarget.task.id ? 'Copied to Clipboard!' : 'Copy Caption & Link'}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground text-center">Select platform to share this campaign:</p>
              <div className="grid grid-cols-3 gap-2">
                {SHARE_PLATFORMS.map(p => {
                  const Icon = p.icon;
                  return (
                    <button
                      key={p.key}
                      onClick={() => startVerification(shareTarget.task, p.key)}
                      className={`${p.color} text-white rounded-2xl p-3 flex flex-col items-center gap-1.5 hover:opacity-90 active:scale-95 transition`}
                    >
                      <Icon className="h-5 w-5" />
                      <span className="text-[10px] font-semibold">{p.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-orange-500 text-center font-medium">{shareTarget.task.is_official ? "⏳ You'll earn credits 15s after sharing." : "📸 After sharing, upload a screenshot as proof to earn."}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dedicated Job Workstation Modal */}
      <TaskWorkstationModal
        task={workstationTask}
        isOpen={!!workstationTask}
        onClose={() => setWorkstationTask(null)}
        onSubmitProof={handleOpenProofFromWorkstation}
        onShare={handleWorkstationShare}
        exchangeRate={exchangeRate}
        taskState={workstationTask ? acceptedTasks[workstationTask.id] : undefined}
        creatorActor={workstationTask ? creatorActors[workstationTask.creator_id] : null}
      />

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
          if (uid) {
            persistAcceptedTask(uid, id, {
              status: 'submitted',
              submittedAt: nowIso,
              rejectionReason: undefined,
            });
          }
          notifyTaskWorkflowUpdated(id);
          fetchTasks();
        }}
      />
      <Dialog open={!!reviewTask} onOpenChange={(o) => { if (!o) { setReviewTask(null); fetchTasks(); } }}>
        <DialogContent className="max-w-lg rounded-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">Proofs for "{reviewTask?.title}"</DialogTitle>
            <DialogDescription className="text-xs">Approve to pay the earner. Proofs not reviewed within 48 hours are approved automatically.</DialogDescription>
          </DialogHeader>
          {reviewTask && <TaskProofReviewList taskId={reviewTask.id} />}
        </DialogContent>
      </Dialog>

      {/* Task Creator Management Portal */}
      {activeSection === 'manage' ? (
        <TaskCreatorManager
          createdTasks={createdTasks}
          exchangeRate={exchangeRate}
          selectedTaskId={selectedManageTaskId}
          onSelectTask={setSelectedManageTaskId}
          onToggleActive={toggleTaskActive}
          onDeleteTask={deleteTask}
          onOpenCreate={() => {
            setShowCreate(true);
            setSelectedTaskType(null);
          }}
          onRefreshParent={fetchTasks}
          onPendingCountChange={setCreatorPendingCount}
        />
      ) : (
        <>
          {/* Contextual Section Header for Filtered Views */}
          {activeSection !== 'all' && (
            <div
              className={`rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs ${
                activeSection === 'uncompleted'
                  ? 'border-orange-500/30 bg-orange-500/10 text-orange-300'
                  : activeSection === 'pending_review'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {activeSection === 'uncompleted' ? (
                  <Briefcase className="h-4 w-4 text-orange-400 shrink-0" />
                ) : activeSection === 'pending_review' ? (
                  <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                ) : (
                  <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                )}
                <p className="font-semibold truncate">
                  {activeSection === 'uncompleted'
                    ? 'Pending Uncompleted — Finish posting & upload proof to earn'
                    : activeSection === 'pending_review'
                    ? 'Completed Pending Review — Clears automatically within 48h'
                    : 'Completed & Paid Tasks — Credits added to your wallet'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('all')}
                className="text-[11px] font-bold underline underline-offset-2 shrink-0 opacity-90 hover:opacity-100"
              >
                View All
              </button>
            </div>
          )}

          {/* Community & Advertiser Tasks Feed */}
          <div className="space-y-2.5">
        {displayedTasks.map(task => {
          const proofInfo = myProofs[task.id];
          const completed = completions.includes(task.id) || proofInfo?.status === 'approved';
          const proofStatus = proofInfo?.status;
          const acceptedRecord = acceptedTasks[task.id];
          const isPendingReview = !completed && proofStatus === 'pending';
          const isRejected = !completed && proofStatus === 'rejected';
          const isInProgress = !completed && !isPendingReview && !isRejected && acceptedRecord?.status === 'in_progress';
          const categoryMeta = getTaskCategoryMeta(task, liveCategories, liveTaskTypes);
          const CategoryIcon = categoryMeta.icon;
          const goalMeta = findTaskTypeMeta(task.task_type);
          const isYouTube = categoryMeta.key === 'youtube_video';
          const isVerifying = verifyingTaskId === task.id;
          const spotsLeft = getTaskSpotsRemaining(task);
          const isOwner = !!uid && task.creator_id === uid;
          const hoursUntilAutoApprove = getHoursUntilAutoApprove(proofInfo?.expiresAt);
          const completedDateIso = completedAtMap[task.id] || proofInfo?.reviewedAt || null;

          return (
            <Card key={task.id} className={`transition-all bg-card border-border ${completed && !isOwner && activeSection === 'all' ? 'opacity-80' : 'hover:shadow-md'} ${
              isOwner ? 'border-blue-500/40 ring-1 ring-blue-500/15' :
              completed ? 'border-emerald-500/30' :
              isRejected ? 'border-red-500/40' :
              isInProgress ? 'border-amber-500/40' :
              isPendingReview ? 'border-amber-500/35' :
              categoryMeta.key === 'website_visit' ? 'border-blue-500/20' :
              categoryMeta.key === 'content_copy' ? 'border-purple-500/20' :
              categoryMeta.key === 'youtube_video' ? 'border-red-500/20' :
              categoryMeta.key === 'app_promo' ? 'border-emerald-500/20' : ''
            }`}>
              <CardContent className="p-3.5 space-y-3">
                <TaskViewBeacon taskId={task.id} disabled={isOwner} />
                {!task.is_official && task.creator_id && (
                  <div className="pb-2 border-b border-border/50">
                    <TaskCreatorIdentityChip
                      actor={creatorActors[task.creator_id]}
                      compact
                      prefix="Created by"
                    />
                  </div>
                )}
                <div className="flex items-start gap-3">
                  <div className={`p-2.5 rounded-2xl shrink-0 ${
                    completed
                      ? 'bg-emerald-500/15'
                      : isRejected
                        ? 'bg-red-500/15'
                        : isInProgress || isPendingReview
                        ? 'bg-amber-500/15'
                        : categoryMeta.key === 'website_visit'
                        ? 'bg-blue-500/15'
                        : categoryMeta.key === 'content_copy'
                        ? 'bg-purple-500/15'
                        : categoryMeta.key === 'youtube_video'
                        ? 'bg-red-500/15'
                        : categoryMeta.key === 'app_promo'
                        ? 'bg-emerald-500/15'
                        : 'bg-gradient-to-br from-orange-500/20 to-amber-600/20'
                  }`}>
                    {completed ? <CheckCircle className="h-4 w-4 text-emerald-500" /> :
                     isRejected ? <AlertCircle className="h-4 w-4 text-red-500" /> :
                     isInProgress || isPendingReview ? <Briefcase className="h-4 w-4 text-amber-500" /> :
                     isYouTube ? <YouTubeLogo className="h-4 w-4" /> :
                     <CategoryIcon className="h-4 w-4 text-orange-500" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs sm:text-sm font-bold text-foreground leading-tight break-words">{task.title}</p>
                      <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${categoryMeta.badgeClassName}`}>
                        {isYouTube ? <YouTubeLogo className="h-2.5 w-2.5 inline shrink-0" /> : <CategoryIcon className="h-2.5 w-2.5 shrink-0" />}
                        {categoryMeta.label}
                      </span>
                      {goalMeta && goalMeta.label !== categoryMeta.label && (
                        <span className="text-[9px] font-semibold bg-muted text-muted-foreground px-1.5 py-0.5 rounded-md">
                          {goalMeta.label}
                        </span>
                      )}
                      {(() => {
                        const targetBadge = formatTaskTargetBadge(task);
                        return (
                          <span
                            title={targetBadge.fullList}
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 ${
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
                      {isOwner && <span className="text-[9px] font-bold bg-blue-500 text-white px-1.5 py-0.5 rounded-full">CREATED BY YOU</span>}
                      {isOwner && !task.is_active && <span className="text-[9px] font-bold bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">PAUSED</span>}
                    </div>

                    <div className="flex items-center flex-wrap gap-2 mt-1.5">
                      <div className="flex items-center gap-1 tabular-nums">
                        <Coins className="h-3.5 w-3.5 text-emerald-500" />
                        <p className="text-[11px] text-emerald-500 font-bold">
                          +{task.reward_credits} credits
                          <span className="text-muted-foreground font-medium ml-1">
                            (₦{((task.reward_credits || 5) * exchangeRate).toLocaleString()})
                          </span>
                        </p>
                      </div>
                      {spotsLeft !== null && !completed && !isPendingReview && (
                        <span className="text-[10px] text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-full tabular-nums">
                          {spotsLeft} spot{spotsLeft !== 1 ? 's' : ''} left
                        </span>
                      )}
                    </div>
                  </div>

                  {isOwner ? (
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="text-[10px] font-bold text-blue-500 bg-blue-500/10 px-2.5 py-1 rounded-full tabular-nums">
                        {task.completions_count || 0}/{task.max_completions || '∞'} done
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs rounded-full border-orange-500/40 text-orange-400 hover:bg-orange-500/10"
                        onClick={() => {
                          setSelectedManageTaskId(task.id);
                          setActiveSection('manage');
                        }}
                      >
                        Manage &amp; Performers
                      </Button>
                    </div>
                  ) : isVerifying ? (
                    <div className="flex items-center gap-1.5 bg-amber-500/10 px-2.5 py-1 rounded-full shrink-0">
                      <Timer className="h-3 w-3 text-amber-500 animate-pulse" />
                      <span className="text-[10px] text-amber-500 font-medium">Verifying...</span>
                    </div>
                  ) : completed ? (
                    <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20 shrink-0 text-[11px] font-semibold">
                      Done ✓
                    </Badge>
                  ) : isPendingReview ? (
                    <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30 hover:bg-amber-500/20 shrink-0 text-[11px] font-semibold">
                      Under review ⏳
                    </Badge>
                  ) : isInProgress ? (
                    <Badge className="bg-amber-500/15 text-amber-500 border-amber-500/30 hover:bg-amber-500/20 shrink-0 text-[11px] font-semibold">
                      ⏳ In Progress
                    </Badge>
                  ) : null}
                </div>

                {/* Completed Verification Ledger Bar */}
                {!isOwner && completed && (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 text-emerald-400 font-semibold tabular-nums">
                      <CheckCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        +{task.reward_credits} cr (₦{((task.reward_credits || 5) * exchangeRate).toLocaleString()}) credited
                        {proofInfo?.autoApproved ? ' · Auto-approved (48h)' : ' · Verified'}
                      </span>
                    </div>
                    {completedDateIso && (
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {new Date(completedDateIso).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                )}

                {/* Persistent Earner Workflow Action Machine */}
                {!isOwner && !completed && !isVerifying && (
                  <>
                    {isRejected ? (
                      <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 space-y-2.5">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                          <div className="text-xs text-red-300 leading-relaxed min-w-0">
                            <p className="font-bold text-red-400">Proof Rejected</p>
                            <p className="mt-0.5 break-words">
                              {proofInfo?.reason || 'Not valid. Please share again and submit a clearer screenshot.'}
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            onClick={() => {
                              if (!requireActivation('submit credit task proofs')) return;
                              setProofTask(task);
                            }}
                            className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-red-500 to-orange-600 hover:from-red-600 hover:to-orange-700 text-white font-bold text-xs shadow-md"
                          >
                            🔄 Re-submit Proof
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setWorkstationTask(task)}
                            className="w-full min-h-[42px] rounded-xl border-border text-xs font-semibold"
                          >
                            <Briefcase className="h-3.5 w-3.5 mr-1.5 text-orange-400 shrink-0" />
                            Open Workstation
                          </Button>
                        </div>
                      </div>
                    ) : isInProgress ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            if (!requireActivation('submit credit task proofs')) return;
                            setProofTask(task);
                          }}
                          className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-xs shadow-md shadow-orange-500/20"
                        >
                          📸 Submit Proof
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setWorkstationTask(task)}
                          className="w-full min-h-[44px] rounded-xl border-border bg-muted/30 hover:bg-muted text-foreground font-semibold text-xs"
                        >
                          <Briefcase className="h-3.5 w-3.5 mr-1.5 text-orange-400 shrink-0" />
                          Open Workstation
                        </Button>
                      </div>
                    ) : isPendingReview ? (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 text-amber-300 font-semibold min-w-0">
                            <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                            <span className="truncate">
                              {hoursUntilAutoApprove !== null
                                ? `Awaiting review · Auto-approves in ${hoursUntilAutoApprove}h`
                                : 'Proof submitted — awaiting creator or 48h auto-approval'}
                            </span>
                          </div>
                          <span className="text-[10.5px] font-bold text-amber-400 tabular-nums shrink-0">
                            +{task.reward_credits} cr (₦{((task.reward_credits || 5) * exchangeRate).toLocaleString()}) clearing
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-amber-500/20">
                          <div className="flex items-center gap-2 min-w-0">
                            {proofInfo?.proofUrl && (
                              <a
                                href={proofInfo.proofUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-200 hover:text-white underline underline-offset-2 shrink-0"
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
                            onClick={() => setWorkstationTask(task)}
                            className="text-[11px] text-orange-400 hover:underline font-semibold shrink-0"
                          >
                            View Kit
                          </button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        disabled={spotsLeft !== null && spotsLeft <= 0}
                        onClick={() => acceptTask(task)}
                        className={`w-full min-h-[44px] rounded-xl text-white font-bold text-xs shadow-md transition ${
                          isYouTube
                            ? 'bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 shadow-red-500/20'
                            : 'bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 shadow-orange-500/20'
                        }`}
                      >
                        {isYouTube ? (
                          <span className="flex items-center gap-1.5">
                            <YouTubeLogo className="h-3.5 w-3.5" />
                            Watch & Subscribe
                          </span>
                        ) : (
                          <>👉 Accept Task</>
                        )}
                      </Button>
                    )}
                  </>
                )}
                {/* Description Text Box with 1-Click Copy */}
                {task.description && (
                  <div className="bg-muted/40 rounded-xl p-2.5 border border-border/40 space-y-1.5">
                    <ExpandablePostText
                      text={task.description}
                      itemKey={`task-list-${task.id}`}
                      maxChars={200}
                      maxLines={4}
                      className="text-[11.5px] text-foreground leading-relaxed"
                    />
                    <div className="flex items-center justify-between pt-1 border-t border-border/30">
                      <span className="text-[9.5px] text-muted-foreground">Promotion text copy</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 text-[10px] px-2 text-purple-600 hover:text-purple-700 bg-purple-500/10 hover:bg-purple-500/20 rounded-md font-semibold"
                        onClick={(e) => {
                          e.stopPropagation();
                          copyTaskDescription(task);
                        }}
                      >
                        {copiedTaskId === task.id ? <Check className="h-3 w-3 mr-1 text-green-600" /> : <Copy className="h-3 w-3 mr-1" />}
                        {copiedTaskId === task.id ? 'Copied!' : 'Copy Text'}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Task flyer image */}
                {task.flyer_url && (
                  <div className="rounded-xl overflow-hidden border border-border/30">
                    <img loading="lazy" src={task.flyer_url} alt={task.title} className="w-full h-36 object-cover" />
                  </div>
                )}

                {/* Owner controls / preview */}
                {isOwner ? (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <Button size="sm" variant="outline" className="h-8 text-[11px] rounded-xl" onClick={() => toggleTaskActive(task)}>
                      {task.is_active ? 'Pause' : 'Resume'}
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 text-[11px] rounded-xl" onClick={async () => {
                      const u = await getOrCreateTaskShareUrl(task.id);
                      if (u) window.open(`/s/${u.split('/').pop()?.split('?')[0]}?preview=1`, '_blank');
                    }}>
                      <Eye className="h-3 w-3 mr-1" />View
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 text-[11px] rounded-xl text-red-600 border-red-500/30 hover:bg-red-500/10" onClick={() => deleteTask(task)}>
                      Delete
                    </Button>
                  </div>
                ) : task.share_url ? (
                  <Button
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
                ) : null}
              </CardContent>
            </Card>
          );
        })}

        {displayedTasks.length === 0 && (
          <Card className="border border-dashed border-border bg-card/50">
            <CardContent className="text-center py-10 px-4 text-muted-foreground space-y-2.5">
              {effectiveSelectedCategory !== 'all' ? (
                (() => {
                  const activeCat = getTaskCategoryMeta(effectiveSelectedCategory, liveCategories, liveTaskTypes);
                  const ActiveCatIcon = activeCat.icon;
                  return (
                    <>
                      <ActiveCatIcon className="h-10 w-10 mx-auto text-orange-400/60" />
                      <p className="text-sm font-bold text-foreground">
                        No {activeCat.label} tasks available right now
                      </p>
                      <p className="text-xs max-w-xs mx-auto">
                        Try another category or view all eligible Daily Tasks for your area.
                      </p>
                      <Button
                        size="sm"
                        onClick={() => setSelectedCategory('all')}
                        className="mt-1 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 text-white text-xs font-bold"
                      >
                        Show All Tasks
                      </Button>
                    </>
                  );
                })()
              ) : activeSection === 'uncompleted' ? (
                <>
                  <Briefcase className="h-10 w-10 mx-auto text-orange-400/50" />
                  <p className="text-sm font-bold text-foreground">No pending uncompleted tasks</p>
                  <p className="text-xs max-w-xs mx-auto">
                    Accept a promotional task to download the flyer, copy the caption, and save your progress here.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => setActiveSection('all')}
                    className="mt-1 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 text-white text-xs font-bold"
                  >
                    Browse Available Tasks
                  </Button>
                </>
              ) : activeSection === 'pending_review' ? (
                <>
                  <Clock className="h-10 w-10 mx-auto text-amber-400/50" />
                  <p className="text-sm font-bold text-foreground">No tasks awaiting review</p>
                  <p className="text-xs max-w-xs mx-auto">
                    Once you upload a screenshot proof for an accepted task, it appears here until approved (or auto-approved in 48 hours).
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveSection('all')}
                    className="mt-1 rounded-xl text-xs font-semibold"
                  >
                    Browse Available Tasks
                  </Button>
                </>
              ) : activeSection === 'completed' ? (
                <>
                  <CheckCircle className="h-10 w-10 mx-auto text-emerald-400/50" />
                  <p className="text-sm font-bold text-foreground">No completed tasks yet</p>
                  <p className="text-xs max-w-xs mx-auto">
                    Complete your first task and submit proof to track your verified GGD credit and Naira earnings here.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => setActiveSection('all')}
                    className="mt-1 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 text-white text-xs font-bold"
                  >
                    Start Earning Now
                  </Button>
                </>
              ) : (
                <>
                  <Gift className="h-12 w-12 mx-auto opacity-20" />
                  <p className="text-sm font-medium text-foreground">No tasks available yet</p>
                  <p className="text-xs opacity-70">Create one or check back later!</p>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
        </>
      )}
    </div>
  );
};

export default TaskList;
