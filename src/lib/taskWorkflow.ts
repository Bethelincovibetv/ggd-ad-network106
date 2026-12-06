import { toast } from 'sonner';
import { getOrCreateTaskShareUrl } from '@/lib/taskShare';
import type { AcceptedTaskRecord, AcceptedTaskStatus } from '@/components/TaskWorkstationModal';

export type { AcceptedTaskRecord, AcceptedTaskStatus };

export interface MyProofInfo {
  status: string;
  reason?: string | null;
  proofUrl?: string | null;
  proofText?: string | null;
  createdAt?: string;
  expiresAt?: string;
  reviewedAt?: string | null;
  autoApproved?: boolean;
}

export type TaskWorkflowPhase =
  | 'owner'
  | 'completed'
  | 'pending_review'
  | 'rejected'
  | 'in_progress'
  | 'available';

export const TASK_WORKFLOW_UPDATED_EVENT = 'ggd-task-workflow-updated';

/**
 * Safely coerces an unknown numeric value into a finite non-negative integer.
 * Prevents `NaN`, `Infinity`, `null`, or `undefined` from reaching Postgres NOT NULL integer columns.
 */
export function safeNonNegativeInt(value: unknown, fallback = 0): number {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback) && fallback >= 0
      ? Math.trunc(fallback)
      : 0;
  if (value === null || value === undefined || value === '') return safeFallback;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return safeFallback;
  return Math.max(0, Math.trunc(parsed));
}

export function computeSafeCreditDeduction(
  currentCredits: unknown,
  cost: unknown,
): { ok: true; current: number; cost: number; nextCredits: number } | { ok: false; reason: string } {
  const currentNum = typeof currentCredits === 'number' ? currentCredits : Number(currentCredits);
  const costNum = typeof cost === 'number' ? cost : Number(cost);

  if (!Number.isFinite(currentNum) || currentNum < 0) {
    return { ok: false, reason: 'Invalid credit balance.' };
  }
  if (!Number.isFinite(costNum) || costNum <= 0) {
    return { ok: false, reason: 'Invalid credit amount.' };
  }

  const current = Math.trunc(currentNum);
  const safeCost = Math.trunc(costNum);
  if (safeCost <= 0) {
    return { ok: false, reason: 'Credit amount must be greater than zero.' };
  }
  if (current < safeCost) {
    return {
      ok: false,
      reason: `Insufficient credits! You need ${safeCost} credits but have ${current}.`,
    };
  }

  return {
    ok: true,
    current,
    cost: safeCost,
    nextCredits: Math.max(0, current - safeCost),
  };
}

export function computeSafeCreditAddition(
  currentCredits: unknown,
  delta: unknown,
): { ok: true; current: number; delta: number; nextCredits: number } | { ok: false; reason: string } {
  const currentNum =
    currentCredits === null || currentCredits === undefined ? 0 : Number(currentCredits);
  const deltaNum = typeof delta === 'number' ? delta : Number(delta);

  if (!Number.isFinite(currentNum) || currentNum < 0) {
    return { ok: false, reason: 'Invalid credit balance.' };
  }
  if (!Number.isFinite(deltaNum) || deltaNum <= 0) {
    return { ok: false, reason: 'Invalid credit reward amount.' };
  }

  const current = Math.trunc(currentNum);
  const safeDelta = Math.trunc(deltaNum);
  if (safeDelta <= 0) {
    return { ok: false, reason: 'Credit reward must be greater than zero.' };
  }

  return {
    ok: true,
    current,
    delta: safeDelta,
    nextCredits: current + safeDelta,
  };
}

export function getAcceptedTasksStorageKey(userId: string): string {
  return `ggd_accepted_tasks_${userId}`;
}

export function loadAcceptedTasksFromStorage(
  userId: string,
): Record<string, AcceptedTaskRecord> {
  if (typeof window === 'undefined' || !userId) return {};
  try {
    const raw = window.localStorage.getItem(getAcceptedTasksStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, AcceptedTaskRecord>) : {};
  } catch {
    return {};
  }
}

export function saveAcceptedTasksToStorage(
  userId: string,
  records: Record<string, AcceptedTaskRecord>,
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(getAcceptedTasksStorageKey(userId), JSON.stringify(records));
  } catch (err) {
    console.warn('Failed to save accepted task state:', err);
  }
}

export function mergeAcceptedTaskRecord(
  prev: Record<string, AcceptedTaskRecord>,
  taskId: string,
  patch: Partial<AcceptedTaskRecord>,
): Record<string, AcceptedTaskRecord> {
  const existing = prev[taskId];
  const nextRecord: AcceptedTaskRecord = {
    status: existing?.status || 'in_progress',
    acceptedAt: existing?.acceptedAt || new Date().toISOString(),
    ...existing,
    ...patch,
  };
  return { ...prev, [taskId]: nextRecord };
}

export function reconcileAcceptedTasks(
  localAccepted: Record<string, AcceptedTaskRecord>,
  completedIds: string[],
  proofsByTaskId: Record<string, MyProofInfo>,
): { synced: Record<string, AcceptedTaskRecord>; changed: boolean } {
  const synced: Record<string, AcceptedTaskRecord> = { ...localAccepted };
  let changed = false;

  completedIds.forEach((cid) => {
    if (!cid) return;
    if (synced[cid]?.status !== 'completed') {
      synced[cid] = {
        ...(synced[cid] || { acceptedAt: new Date().toISOString() }),
        status: 'completed',
      };
      changed = true;
    }
  });

  Object.entries(proofsByTaskId).forEach(([tid, info]) => {
    if (!tid || !info) return;
    if (info.status === 'approved' && synced[tid]?.status !== 'completed') {
      synced[tid] = {
        ...(synced[tid] || { acceptedAt: new Date().toISOString() }),
        status: 'completed',
      };
      changed = true;
    } else if (info.status === 'pending' && synced[tid]?.status !== 'submitted') {
      synced[tid] = {
        ...(synced[tid] || { acceptedAt: new Date().toISOString() }),
        status: 'submitted',
      };
      changed = true;
    } else if (
      info.status === 'rejected' &&
      (synced[tid]?.status !== 'rejected' || synced[tid]?.rejectionReason !== info.reason)
    ) {
      synced[tid] = {
        ...(synced[tid] || { acceptedAt: new Date().toISOString() }),
        status: 'rejected',
        rejectionReason: info.reason || undefined,
      };
      changed = true;
    }
  });

  return { synced, changed };
}

export function extractYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const match = String(url).match(
    /(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/,
  );
  return match ? match[1] : null;
}

export function isYouTubeCreditTask(task: any): boolean {
  if (!task) return false;
  const taskType = typeof task.task_type === 'string' ? task.task_type : '';
  const shareUrl = typeof task.share_url === 'string' ? task.share_url : '';
  return (
    taskType === 'youtube' ||
    taskType.startsWith('youtube') ||
    shareUrl.includes('youtube.com') ||
    shareUrl.includes('youtu.be')
  );
}

export function getYouTubeSubscribeUrl(url?: string | null, channelUrl?: string | null): string {
  const target = channelUrl?.trim() || url?.trim() || 'https://www.youtube.com';
  return target.includes('?') ? `${target}&sub_confirmation=1` : `${target}?sub_confirmation=1`;
}

export function getTaskSpotsRemaining(task: any): number | null {
  if (!task || !task.max_completions) return null;
  return Math.max(0, Number(task.max_completions) - Number(task.completions_count || 0));
}

export function getHoursUntilAutoApprove(expiresAt?: string | null, nowMs = Date.now()): number | null {
  if (!expiresAt) return null;
  const targetMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.round((targetMs - nowMs) / 36e5));
}

export function getTaskWorkflowPhase(
  task: any,
  userId: string | null,
  completedIds: string[],
  proofsByTaskId: Record<string, MyProofInfo>,
  acceptedTasks: Record<string, AcceptedTaskRecord>,
): TaskWorkflowPhase {
  if (userId && !task?.is_official && task?.creator_id === userId) {
    return 'owner';
  }
  const proofInfo = task?.id ? proofsByTaskId[task.id] : undefined;
  const completed = Boolean(
    task?.id && (completedIds.includes(task.id) || proofInfo?.status === 'approved'),
  );
  if (completed) return 'completed';
  if (proofInfo?.status === 'pending') return 'pending_review';
  if (proofInfo?.status === 'rejected') return 'rejected';
  if (task?.id && acceptedTasks[task.id]?.status === 'in_progress') return 'in_progress';
  return 'available';
}

export function notifyTaskWorkflowUpdated(taskId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(TASK_WORKFLOW_UPDATED_EVENT, { detail: { taskId: taskId || null } }),
  );
}

export function buildWorkstationShareUrl(
  platformKey: string,
  text: string,
  smartUrl: string,
  flyerUrl?: string | null,
): string | null {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const targetUrl = smartUrl || origin;
  switch (platformKey) {
    case 'whatsapp':
    case 'whatsapp_status':
      return `https://wa.me/?text=${encodeURIComponent(smartUrl ? `${text}\n${smartUrl}` : text)}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(targetUrl)}&quote=${encodeURIComponent(text)}`;
    case 'telegram':
      return `https://t.me/share/url?url=${encodeURIComponent(targetUrl)}&text=${encodeURIComponent(text)}`;
    case 'twitter':
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}${smartUrl ? `&url=${encodeURIComponent(smartUrl)}` : ''}`;
    case 'pinterest':
      return `https://pinterest.com/pin/create/button/?url=${encodeURIComponent(targetUrl)}&description=${encodeURIComponent(text)}${flyerUrl ? `&media=${encodeURIComponent(flyerUrl)}` : ''}`;
    default:
      return null;
  }
}

export async function performWorkstationShare(
  task: any,
  platformKey: string,
  onPersistPlatform?: (taskId: string, platformKey: string) => void,
): Promise<void> {
  if (!task) return;
  let smartUrl = task.share_url || '';
  if (task.id && task.share_url) {
    smartUrl = (await getOrCreateTaskShareUrl(task.id)) || task.share_url;
  }
  const text = [task.title, task.description].filter(Boolean).join('\n\n');
  const fullPayload = smartUrl ? `${text}\n\n${smartUrl}` : text;

  if (task.id) {
    onPersistPlatform?.(task.id, platformKey);
  }

  if (platformKey === 'whatsapp_status' || platformKey === 'whatsapp') {
    try {
      await navigator.clipboard.writeText(fullPayload);
    } catch {
      // Optional clipboard copy
    }
    const waDeepLink = `whatsapp://send?text=${encodeURIComponent(fullPayload)}`;
    const link = document.createElement('a');
    link.href = waDeepLink;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('📲 Opening WhatsApp! Caption & link copied to clipboard for your Status.');
    return;
  }

  if (platformKey === 'instagram') {
    try {
      await navigator.clipboard.writeText(fullPayload);
    } catch {
      // Ignore clipboard failure
    }
    toast.success('Caption & link copied! Open Instagram to paste.');
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
    return;
  }

  const shareHref = buildWorkstationShareUrl(platformKey, text, smartUrl, task.flyer_url);
  if (shareHref) {
    window.open(shareHref, '_blank', 'noopener,noreferrer');
  }
}
