import { describe, expect, it } from 'vitest';
import {
  buildWorkstationShareUrl,
  computeSafeCreditAddition,
  computeSafeCreditDeduction,
  extractYouTubeVideoId,
  getHoursUntilAutoApprove,
  getTaskSpotsRemaining,
  getTaskWorkflowPhase,
  getYouTubeSubscribeUrl,
  isYouTubeCreditTask,
  mergeAcceptedTaskRecord,
  reconcileAcceptedTasks,
  safeNonNegativeInt,
  type AcceptedTaskRecord,
  type MyProofInfo,
} from './taskWorkflow';

describe('safeNonNegativeInt and credit guards', () => {
  it('coerces null, undefined, NaN, Infinity, and negative values safely', () => {
    expect(safeNonNegativeInt(null, 0)).toBe(0);
    expect(safeNonNegativeInt(undefined, 0)).toBe(0);
    expect(safeNonNegativeInt(Number.NaN, 0)).toBe(0);
    expect(safeNonNegativeInt(Number.POSITIVE_INFINITY, 10)).toBe(10);
    expect(safeNonNegativeInt('not-a-number', 5)).toBe(5);
    expect(safeNonNegativeInt(-25, 0)).toBe(0);
    expect(safeNonNegativeInt('42.9', 0)).toBe(42);
    expect(safeNonNegativeInt(0, 10)).toBe(0);
  });

  it('prevents NaN or null deductions from producing null credits', () => {
    expect(computeSafeCreditDeduction(100, Number.NaN)).toEqual({
      ok: false,
      reason: 'Invalid credit amount.',
    });
    expect(computeSafeCreditDeduction(Number.NaN, 10)).toEqual({
      ok: false,
      reason: 'Invalid credit balance.',
    });
    expect(computeSafeCreditDeduction(15, 20)).toEqual({
      ok: false,
      reason: 'Insufficient credits! You need 20 credits but have 15.',
    });
    expect(computeSafeCreditDeduction(50, 15)).toEqual({
      ok: true,
      current: 50,
      cost: 15,
      nextCredits: 35,
    });
  });

  it('computes safe integer credit additions without NaN', () => {
    expect(computeSafeCreditAddition(null, 5)).toEqual({
      ok: true,
      current: 0,
      delta: 5,
      nextCredits: 5,
    });
    expect(computeSafeCreditAddition(20, Number.NaN)).toEqual({
      ok: false,
      reason: 'Invalid credit reward amount.',
    });
    expect(computeSafeCreditAddition(20, 8)).toEqual({
      ok: true,
      current: 20,
      delta: 8,
      nextCredits: 28,
    });
  });
});

describe('shared Task Page & Community Feed workflow state', () => {
  it('reconciles accepted task records against completions and proofs', () => {
    const initial: Record<string, AcceptedTaskRecord> = {
      'task-pending': { status: 'in_progress', acceptedAt: '2026-12-01T10:00:00Z' },
      'task-rejected': { status: 'submitted', acceptedAt: '2026-12-01T10:00:00Z' },
    };
    const proofs: Record<string, MyProofInfo> = {
      'task-pending': { status: 'pending' },
      'task-rejected': { status: 'rejected', reason: 'Blur screenshot' },
    };

    const { synced, changed } = reconcileAcceptedTasks(initial, ['task-done'], proofs);
    expect(changed).toBe(true);
    expect(synced['task-done'].status).toBe('completed');
    expect(synced['task-pending'].status).toBe('submitted');
    expect(synced['task-rejected'].status).toBe('rejected');
    expect(synced['task-rejected'].rejectionReason).toBe('Blur screenshot');

    const secondPass = reconcileAcceptedTasks(synced, ['task-done'], proofs);
    expect(secondPass.changed).toBe(false);
  });

  it('merges accepted task records while keeping initial acceptedAt', () => {
    const first = mergeAcceptedTaskRecord({}, 't1', {
      status: 'in_progress',
      acceptedAt: '2026-12-01T09:00:00Z',
    });
    const updated = mergeAcceptedTaskRecord(first, 't1', { platform: 'whatsapp_status' });
    expect(updated.t1.status).toBe('in_progress');
    expect(updated.t1.acceptedAt).toBe('2026-12-01T09:00:00Z');
    expect(updated.t1.platform).toBe('whatsapp_status');
  });

  it('derives consistent workflow phases across owner, completed, pending, rejected, in_progress, and available', () => {
    const task = { id: 't1', creator_id: 'creator-1', is_official: false };
    expect(getTaskWorkflowPhase(task, 'creator-1', [], {}, {})).toBe('owner');
    expect(
      getTaskWorkflowPhase({ ...task, is_official: true }, 'creator-1', [], {}, {}),
    ).toBe('available');
    expect(getTaskWorkflowPhase(task, 'user-2', ['t1'], {}, {})).toBe('completed');
    expect(
      getTaskWorkflowPhase(task, 'user-2', [], { t1: { status: 'approved' } }, {}),
    ).toBe('completed');
    expect(
      getTaskWorkflowPhase(task, 'user-2', [], { t1: { status: 'pending' } }, {}),
    ).toBe('pending_review');
    expect(
      getTaskWorkflowPhase(task, 'user-2', [], { t1: { status: 'rejected', reason: 'Crop' } }, {}),
    ).toBe('rejected');
    expect(
      getTaskWorkflowPhase(
        task,
        'user-2',
        [],
        {},
        { t1: { status: 'in_progress', acceptedAt: '2026-12-01T00:00:00Z' } },
      ),
    ).toBe('in_progress');
    expect(getTaskWorkflowPhase(task, 'user-2', [], {}, {})).toBe('available');
  });
});

describe('YouTube, spot counters, and workstation share helpers', () => {
  it('identifies YouTube credit tasks and parses video IDs', () => {
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(isYouTubeCreditTask({ task_type: 'youtube_subscribe' })).toBe(true);
    expect(isYouTubeCreditTask({ task_type: 'social_share', share_url: 'https://youtu.be/dQw4w9WgXcQ' })).toBe(true);
    expect(isYouTubeCreditTask({ task_type: 'social_share', share_url: 'https://example.com' })).toBe(false);
    expect(getYouTubeSubscribeUrl('https://youtube.com/@ggd')).toBe('https://youtube.com/@ggd?sub_confirmation=1');
    expect(getYouTubeSubscribeUrl('https://youtube.com/@ggd', 'https://youtube.com/channel/123?ab=1')).toBe(
      'https://youtube.com/channel/123?ab=1&sub_confirmation=1',
    );
  });

  it('calculates remaining spots and auto-approve hours', () => {
    expect(getTaskSpotsRemaining({ max_completions: 10, completions_count: 7 })).toBe(3);
    expect(getTaskSpotsRemaining({ max_completions: 5, completions_count: 8 })).toBe(0);
    expect(getTaskSpotsRemaining({ max_completions: null, completions_count: 2 })).toBeNull();
    expect(getHoursUntilAutoApprove('2026-12-05T12:00:00Z', new Date('2026-12-05T00:00:00Z').getTime())).toBe(12);
    expect(getHoursUntilAutoApprove('2026-12-04T12:00:00Z', new Date('2026-12-05T00:00:00Z').getTime())).toBe(0);
  });

  it('builds workstation share URLs for supported platforms', () => {
    const waUrl = buildWorkstationShareUrl('whatsapp_status', 'Promo caption', 'https://ggd.app/s/abc');
    expect(waUrl).toContain('https://wa.me/?text=');
    expect(decodeURIComponent(waUrl!)).toContain('Promo caption\nhttps://ggd.app/s/abc');
    expect(buildWorkstationShareUrl('telegram', 'Promo', 'https://ggd.app/s/abc')).toContain(
      'https://t.me/share/url?',
    );
    expect(buildWorkstationShareUrl('unknown', 'Promo', 'https://ggd.app/s/abc')).toBeNull();
  });
});
