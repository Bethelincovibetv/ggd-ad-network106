import { NIGERIAN_STATES } from '@/utils/nigerianStates';
import { normalizeNigerianState } from '@/utils/nigerianLgas';

export type TaskTargetScope = 'all' | 'specific' | 'multiple';

export interface TaskTargetInput {
  scope: TaskTargetScope;
  states: string[];
}

export interface ResolvedTaskTargetConfig {
  valid: boolean;
  target_state_scope: TaskTargetScope;
  target_states: string[];
  error?: string;
}

export interface EffectiveTaskTargeting {
  scope: TaskTargetScope;
  states: string[];
  isTargeted: boolean;
}

export type TaskEligibilityReason =
  | 'owner'
  | 'official'
  | 'all_states'
  | 'matched_state'
  | 'missing_profile_state'
  | 'state_mismatch';

export interface TaskStateEligibilityResult {
  eligible: boolean;
  reason: TaskEligibilityReason;
  isRestricted: boolean;
  targetStates: string[];
  userState: string;
  message?: string;
}

const VALID_STATE_SET = new Set(NIGERIAN_STATES);

/**
 * Safely normalizes any Nigerian state input to its canonical name in NIGERIAN_STATES.
 * Guards against false positives like "Nigeria" -> "Niger".
 */
export function normalizeTaskStateName(rawState?: string | null): string {
  const trimmed = String(rawState || '').trim();
  if (!trimmed) return '';

  const exact = NIGERIAN_STATES.find(
    (s) => s.toLowerCase() === trimmed.toLowerCase(),
  );
  if (exact) return exact;

  const cleaned = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    cleaned === 'nigeria' ||
    cleaned === 'federal republic of nigeria' ||
    cleaned === 'ng'
  ) {
    return '';
  }

  // Avoid matching "nigeria" as "niger" inside normalizeNigerianState
  const withoutNigeria = cleaned.replace(/\bnigeria\b/g, '').trim();
  if (!withoutNigeria) return '';

  const normalized = normalizeNigerianState(trimmed);
  if (normalized === 'Niger' && !/\bniger\b/i.test(trimmed)) {
    return '';
  }

  return VALID_STATE_SET.has(normalized) ? normalized : '';
}

/**
 * Deduplicates and normalizes a list of state names into canonical Nigerian state names.
 */
export function normalizeTaskTargetStates(states?: unknown): string[] {
  if (!Array.isArray(states)) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of states) {
    if (typeof item !== 'string') continue;
    const norm = normalizeTaskStateName(item);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }

  return out;
}

/**
 * Normalizes and validates creator-selected Daily Task targeting configuration.
 * Independent of the creator's own registered state.
 */
export function resolveTaskTargetConfig(
  input: TaskTargetInput,
): ResolvedTaskTargetConfig {
  const scope: TaskTargetScope =
    input.scope === 'specific' || input.scope === 'multiple'
      ? input.scope
      : 'all';

  if (scope === 'all') {
    return {
      valid: true,
      target_state_scope: 'all',
      target_states: [],
    };
  }

  const normalizedStates = normalizeTaskTargetStates(input.states);

  if (scope === 'specific') {
    if (normalizedStates.length !== 1) {
      return {
        valid: false,
        target_state_scope: 'specific',
        target_states: normalizedStates.slice(0, 1),
        error: 'Please select a specific Nigerian state for this task.',
      };
    }
    return {
      valid: true,
      target_state_scope: 'specific',
      target_states: normalizedStates,
    };
  }

  // scope === 'multiple'
  if (normalizedStates.length === 0) {
    return {
      valid: false,
      target_state_scope: 'multiple',
      target_states: [],
      error: 'Please select at least one Nigerian state for this task.',
    };
  }

  return {
    valid: true,
    target_state_scope: 'multiple',
    target_states: normalizedStates,
  };
}

/**
 * Reads targeting configuration from a task record safely.
 * Legacy/null/empty tasks cleanly resolve to All States so backward compatibility is preserved.
 */
export function getEffectiveTaskTargeting(task: any): EffectiveTaskTargeting {
  if (!task || task.is_official) {
    return { scope: 'all', states: [], isTargeted: false };
  }

  const rawScope = task.target_state_scope;
  const states = normalizeTaskTargetStates(task.target_states);

  if (rawScope === 'all' || states.length === 0) {
    return { scope: 'all', states: [], isTargeted: false };
  }

  const scope: TaskTargetScope =
    rawScope === 'specific' && states.length === 1
      ? 'specific'
      : 'multiple';

  return {
    scope,
    states,
    isTargeted: true,
  };
}

/**
 * Determines if a user is eligible to view/perform a Daily Task based ONLY on
 * the task's target states and the user's registered profile state (`profiles.state`).
 * Task creators can always view/manage their own tasks (`owner`), while task eligibility
 * for performers depends strictly on the task's target states—never the creator's state.
 */
export function isUserEligibleForTaskByState(
  task: any,
  userProfileState?: string | null,
  userId?: string | null,
): TaskStateEligibilityResult {
  const targeting = getEffectiveTaskTargeting(task);
  const normalizedUserState = normalizeTaskStateName(userProfileState);

  if (userId && task?.creator_id && task.creator_id === userId && !task?.is_official) {
    return {
      eligible: true,
      reason: 'owner',
      isRestricted: targeting.isTargeted,
      targetStates: targeting.states,
      userState: normalizedUserState,
    };
  }

  if (task?.is_official) {
    return {
      eligible: true,
      reason: 'official',
      isRestricted: false,
      targetStates: [],
      userState: normalizedUserState,
    };
  }

  if (!targeting.isTargeted) {
    return {
      eligible: true,
      reason: 'all_states',
      isRestricted: false,
      targetStates: [],
      userState: normalizedUserState,
    };
  }

  if (!normalizedUserState) {
    const label = formatTaskTargetStatesList(targeting.states);
    return {
      eligible: false,
      reason: 'missing_profile_state',
      isRestricted: true,
      targetStates: targeting.states,
      userState: '',
      message: `This task is targeted to ${label}. Set your Nigerian state in Profile Settings to unlock state-targeted tasks in your area.`,
    };
  }

  const matched = targeting.states.includes(normalizedUserState);
  if (!matched) {
    const label = formatTaskTargetStatesList(targeting.states);
    return {
      eligible: false,
      reason: 'state_mismatch',
      isRestricted: true,
      targetStates: targeting.states,
      userState: normalizedUserState,
      message: `This task is restricted to users in ${label}. Your profile state is ${normalizedUserState}.`,
    };
  }

  return {
    eligible: true,
    reason: 'matched_state',
    isRestricted: true,
    targetStates: targeting.states,
    userState: normalizedUserState,
  };
}

export function formatTaskTargetStatesList(states: string[]): string {
  if (!states || states.length === 0) return 'All States';
  if (states.length === 1) return states[0];
  if (states.length === 2) return `${states[0]} & ${states[1]}`;
  return `${states.slice(0, 2).join(', ')} +${states.length - 2} more`;
}

export function formatTaskTargetBadge(task: any): {
  label: string;
  fullList: string;
  isTargeted: boolean;
} {
  const targeting = getEffectiveTaskTargeting(task);
  if (!targeting.isTargeted) {
    return {
      label: 'All States',
      fullList: 'Visible to eligible users across all Nigerian states',
      isTargeted: false,
    };
  }

  if (targeting.states.length === 1) {
    return {
      label: `${targeting.states[0]} Only`,
      fullList: `Targeted to ${targeting.states[0]} State`,
      isTargeted: true,
    };
  }

  return {
    label: formatTaskTargetStatesList(targeting.states),
    fullList: `Targeted to: ${targeting.states.join(', ')}`,
    isTargeted: true,
  };
}
