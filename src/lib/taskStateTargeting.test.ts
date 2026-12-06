import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatTaskTargetBadge,
  formatTaskTargetStatesList,
  getEffectiveTaskTargeting,
  isUserEligibleForTaskByState,
  normalizeTaskStateName,
  normalizeTaskTargetStates,
  resolveTaskTargetConfig,
} from './taskStateTargeting';

describe('normalizeTaskStateName and normalizeTaskTargetStates', () => {
  it('normalizes canonical Nigerian states, aliases, and formatting variations', () => {
    expect(normalizeTaskStateName('Lagos')).toBe('Lagos');
    expect(normalizeTaskStateName('lagos state')).toBe('Lagos');
    expect(normalizeTaskStateName('Abuja')).toBe('FCT Abuja');
    expect(normalizeTaskStateName('FCT')).toBe('FCT Abuja');
    expect(normalizeTaskStateName('Federal Capital Territory')).toBe('FCT Abuja');
    expect(normalizeTaskStateName('Akwa-Ibom State')).toBe('Akwa Ibom');
    expect(normalizeTaskStateName('Cross-River')).toBe('Cross River');
    expect(normalizeTaskStateName('Niger State')).toBe('Niger');
  });

  it('never falsely normalizes "Nigeria" to "Niger"', () => {
    expect(normalizeTaskStateName('Nigeria')).toBe('');
    expect(normalizeTaskStateName('Federal Republic of Nigeria')).toBe('');
    expect(normalizeTaskStateName('NG')).toBe('');
    expect(normalizeTaskStateName(null)).toBe('');
    expect(normalizeTaskStateName('')).toBe('');
  });

  it('deduplicates and filters invalid entries in target state lists', () => {
    expect(
      normalizeTaskTargetStates(['Lagos', 'lagos state', 'Nigeria', 'Abuja', 'Rivers', 'Abuja']),
    ).toEqual(['Lagos', 'FCT Abuja', 'Rivers']);
    expect(normalizeTaskTargetStates(null)).toEqual([]);
  });
});

describe('resolveTaskTargetConfig for ordinary Daily Task creators', () => {
  it('resolves All States cleanly with an empty target_states array', () => {
    expect(
      resolveTaskTargetConfig({
        scope: 'all',
        states: ['Lagos', 'Ogun'],
      }),
    ).toEqual({
      valid: true,
      target_state_scope: 'all',
      target_states: [],
    });
  });

  it('requires exactly one valid Nigerian state for Specific State scope', () => {
    const emptyRes = resolveTaskTargetConfig({ scope: 'specific', states: [] });
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.error).toContain('specific Nigerian state');

    const multiRes = resolveTaskTargetConfig({ scope: 'specific', states: ['Lagos', 'Ogun'] });
    expect(multiRes.valid).toBe(false);

    const okRes = resolveTaskTargetConfig({ scope: 'specific', states: ['lagos state'] });
    expect(okRes).toEqual({
      valid: true,
      target_state_scope: 'specific',
      target_states: ['Lagos'],
    });
  });

  it('supports multiple selected states and rejects empty selections', () => {
    const emptyMulti = resolveTaskTargetConfig({ scope: 'multiple', states: [] });
    expect(emptyMulti.valid).toBe(false);
    expect(emptyMulti.error).toContain('at least one Nigerian state');

    const validMulti = resolveTaskTargetConfig({
      scope: 'multiple',
      states: ['Lagos', 'Ogun', 'FCT Abuja', 'lagos'],
    });
    expect(validMulti).toEqual({
      valid: true,
      target_state_scope: 'multiple',
      target_states: ['Lagos', 'Ogun', 'FCT Abuja'],
    });
  });
});

describe('isUserEligibleForTaskByState — automatic distribution & creator-state independence', () => {
  it('allows all users (including null-state profiles) to see legacy and All States tasks', () => {
    const legacyTask = { id: 't-legacy', creator_id: 'creator-imo', is_active: true };
    const explicitAllTask = {
      id: 't-all',
      creator_id: 'creator-imo',
      target_state_scope: 'all',
      target_states: [],
      is_active: true,
    };

    expect(getEffectiveTaskTargeting(legacyTask)).toEqual({
      scope: 'all',
      states: [],
      isTargeted: false,
    });

    expect(isUserEligibleForTaskByState(legacyTask, null, 'user-any').eligible).toBe(true);
    expect(isUserEligibleForTaskByState(explicitAllTask, 'Rivers', 'user-rivers')).toMatchObject({
      eligible: true,
      reason: 'all_states',
      isRestricted: false,
    });
  });

  it('distributes strictly by target states, completely independent of the creator state', () => {
    // Creator is registered in Imo State, but targets Lagos ONLY
    const imoCreatorLagosTask = {
      id: 't-lagos-only',
      creator_id: 'creator-in-imo',
      target_state_scope: 'specific',
      target_states: ['Lagos'],
    };

    // 1. User in Lagos sees and can perform it
    expect(isUserEligibleForTaskByState(imoCreatorLagosTask, 'Lagos', 'performer-lagos')).toMatchObject({
      eligible: true,
      reason: 'matched_state',
      isRestricted: true,
      targetStates: ['Lagos'],
      userState: 'Lagos',
    });

    // 2. Non-owner user in Imo (same state as creator!) does NOT match Lagos target
    const imoPerformer = isUserEligibleForTaskByState(imoCreatorLagosTask, 'Imo', 'performer-imo');
    expect(imoPerformer.eligible).toBe(false);
    expect(imoPerformer.reason).toBe('state_mismatch');
    expect(imoPerformer.message).toContain('Lagos');

    // 3. Non-owner user in Abuja or Rivers does NOT see or perform it
    expect(isUserEligibleForTaskByState(imoCreatorLagosTask, 'Abuja', 'performer-fct').eligible).toBe(false);
    expect(isUserEligibleForTaskByState(imoCreatorLagosTask, 'Rivers', 'performer-ph').eligible).toBe(false);

    // 4. User without a registered state is blocked with Profile Settings prompt
    const missingStateUser = isUserEligibleForTaskByState(imoCreatorLagosTask, null, 'performer-no-state');
    expect(missingStateUser.eligible).toBe(false);
    expect(missingStateUser.reason).toBe('missing_profile_state');
    expect(missingStateUser.message).toContain('Profile Settings');

    // 5. Creator in Imo can still view/manage their own task in Manage view
    expect(isUserEligibleForTaskByState(imoCreatorLagosTask, 'Imo', 'creator-in-imo')).toMatchObject({
      eligible: true,
      reason: 'owner',
      isRestricted: true,
    });
  });

  it('matches multi-state targeted tasks across normalized state variants', () => {
    const multiTask = {
      id: 't-multi',
      creator_id: 'creator-1',
      target_state_scope: 'multiple',
      target_states: ['Lagos', 'Ogun', 'FCT Abuja'],
    };

    expect(isUserEligibleForTaskByState(multiTask, 'Lagos State', 'u1').eligible).toBe(true);
    expect(isUserEligibleForTaskByState(multiTask, 'Ogun', 'u2').eligible).toBe(true);
    expect(isUserEligibleForTaskByState(multiTask, 'Abuja', 'u3').eligible).toBe(true);
    expect(isUserEligibleForTaskByState(multiTask, 'Oyo', 'u4').eligible).toBe(false);
    expect(isUserEligibleForTaskByState(multiTask, 'Enugu', 'u5').eligible).toBe(false);
  });

  it('blocks direct-access attempts to restricted tasks for out-of-state users', () => {
    const restrictedTask = {
      id: 't-rivers',
      creator_id: 'creator-2',
      target_state_scope: 'specific',
      target_states: ['Rivers'],
    };
    const attempt = isUserEligibleForTaskByState(restrictedTask, 'Kano', 'outsider-kano');
    expect(attempt.eligible).toBe(false);
    expect(attempt.reason).toBe('state_mismatch');
    expect(attempt.message).toContain('Rivers');
    expect(attempt.message).toContain('Kano');
  });
});

describe('formatTaskTargetBadge and formatTaskTargetStatesList', () => {
  it('formats badges cleanly for All States, single state, two states, and 3+ states', () => {
    expect(formatTaskTargetBadge({ target_state_scope: 'all', target_states: [] })).toMatchObject({
      label: 'All States',
      isTargeted: false,
    });
    expect(
      formatTaskTargetBadge({ target_state_scope: 'specific', target_states: ['Lagos'] }),
    ).toMatchObject({
      label: 'Lagos Only',
      isTargeted: true,
    });
    expect(
      formatTaskTargetBadge({ target_state_scope: 'multiple', target_states: ['Lagos', 'Ogun'] }),
    ).toMatchObject({
      label: 'Lagos & Ogun',
      isTargeted: true,
    });
    expect(
      formatTaskTargetBadge({
        target_state_scope: 'multiple',
        target_states: ['Lagos', 'Ogun', 'FCT Abuja', 'Rivers'],
      }),
    ).toMatchObject({
      label: 'Lagos, Ogun +2 more',
      isTargeted: true,
    });
    expect(formatTaskTargetStatesList([])).toBe('All States');
  });
});

describe('database migration contract sanity check', () => {
  it('defines state targeting columns, RLS, triggers, and RPC enforcement without invalid columns', () => {
    const migrationPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261208000000_daily_tasks_state_targeting.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toContain('target_state_scope');
    expect(sql).toContain('target_states');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.user_matches_task_state');
    expect(sql).toContain('CREATE POLICY "Users can view eligible tasks"');
    expect(sql).toContain('CREATE POLICY "Users can insert own eligible completions"');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.submit_task_proof');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.complete_credit_task');
    expect(sql).not.toContain('is_official');
  });
});
