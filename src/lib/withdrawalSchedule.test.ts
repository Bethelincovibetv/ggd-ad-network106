import { describe, it, expect } from 'vitest';
import {
  getLagosWeekday,
  canSubmitWithdrawalDaily,
  isPayoutProcessingDay,
  getWithdrawalScheduleSummary,
  normalizeWithdrawalStatusMeta,
  isTerminalWithdrawalStatus,
  getLagosDateKey,
  getNextLagosFridayDate,
  formatScheduledFridayLabel,
  calculateEligibleTaskCredits,
  getTaskWithdrawalActionState,
  isTaskCreditWithdrawalRow,
  extractScheduledFridayFromWithdrawal,
  isSupabaseMissingSchemaError,
} from './withdrawalSchedule';

// Noon UTC corresponds to 13:00 WAT (Africa/Lagos, UTC+1), cleanly same calendar weekday
const WEEK_DATES_2026: Record<string, Date> = {
  Sun: new Date('2026-11-29T12:00:00Z'),
  Mon: new Date('2026-11-30T12:00:00Z'),
  Tue: new Date('2026-12-01T12:00:00Z'),
  Wed: new Date('2026-12-02T12:00:00Z'),
  Thu: new Date('2026-12-03T12:00:00Z'),
  Fri: new Date('2026-12-04T12:00:00Z'),
  Sat: new Date('2026-12-05T12:00:00Z'),
};

describe('withdrawalSchedule', () => {
  it('allows daily withdrawal submissions 7 days a week (Sunday through Saturday)', () => {
    expect(canSubmitWithdrawalDaily()).toBe(true);
    for (const [day, date] of Object.entries(WEEK_DATES_2026)) {
      const summary = getWithdrawalScheduleSummary(date);
      expect(summary.lagosWeekday).toBe(day);
      expect(summary.canSubmitToday).toBe(true);
      expect(summary.submissionWindowLabel).toContain('Sunday – Saturday');
    }
  });

  it('marks only Friday and Saturday (WAT) as payout processing days', () => {
    expect(getLagosWeekday(WEEK_DATES_2026.Fri)).toBe('Fri');
    expect(getLagosWeekday(WEEK_DATES_2026.Sat)).toBe('Sat');

    expect(isPayoutProcessingDay(WEEK_DATES_2026.Sun)).toBe(false);
    expect(isPayoutProcessingDay(WEEK_DATES_2026.Mon)).toBe(false);
    expect(isPayoutProcessingDay(WEEK_DATES_2026.Tue)).toBe(false);
    expect(isPayoutProcessingDay(WEEK_DATES_2026.Wed)).toBe(false);
    expect(isPayoutProcessingDay(WEEK_DATES_2026.Thu)).toBe(false);
    expect(isPayoutProcessingDay(WEEK_DATES_2026.Fri)).toBe(true);
    expect(isPayoutProcessingDay(WEEK_DATES_2026.Sat)).toBe(true);
  });

  it('handles UTC+1 midnight rollover into Friday payout window in Africa/Lagos', () => {
    // Thursday 23:30 UTC == Friday 00:30 WAT
    const thursdayLateUtc = new Date('2026-12-03T23:30:00Z');
    expect(getLagosWeekday(thursdayLateUtc)).toBe('Fri');
    expect(isPayoutProcessingDay(thursdayLateUtc)).toBe(true);
    expect(getWithdrawalScheduleSummary(thursdayLateUtc).isPayoutWindowOpen).toBe(true);

    // Saturday 23:30 UTC == Sunday 00:30 WAT
    const saturdayLateUtc = new Date('2026-12-05T23:30:00Z');
    expect(getLagosWeekday(saturdayLateUtc)).toBe('Sun');
    expect(isPayoutProcessingDay(saturdayLateUtc)).toBe(false);
  });

  it('normalizes pending, processing, completed/paid, rejected, failed, and cancelled statuses', () => {
    expect(normalizeWithdrawalStatusMeta('pending')).toMatchObject({
      normalized: 'pending',
      isTerminal: false,
      label: 'Pending Review',
    });
    expect(normalizeWithdrawalStatusMeta('pending_admin')).toMatchObject({
      normalized: 'pending',
      isTerminal: false,
      label: 'Pending Admin Review',
    });
    expect(normalizeWithdrawalStatusMeta('pending_automatic')).toMatchObject({
      normalized: 'pending',
      isTerminal: false,
      label: 'Pending Auto-Payout',
    });
    expect(normalizeWithdrawalStatusMeta('processing')).toMatchObject({
      normalized: 'processing',
      isTerminal: false,
      label: 'Processing',
    });
    expect(normalizeWithdrawalStatusMeta('completed')).toMatchObject({
      normalized: 'completed',
      isTerminal: true,
      label: 'Paid',
    });
    expect(normalizeWithdrawalStatusMeta('paid')).toMatchObject({
      normalized: 'completed',
      isTerminal: true,
      label: 'Paid',
    });
    expect(normalizeWithdrawalStatusMeta('rejected')).toMatchObject({
      normalized: 'rejected',
      isTerminal: true,
      label: 'Rejected (Refunded)',
    });
    expect(normalizeWithdrawalStatusMeta('failed')).toMatchObject({
      normalized: 'failed',
      isTerminal: true,
      label: 'Failed',
    });
    expect(normalizeWithdrawalStatusMeta('cancelled')).toMatchObject({
      normalized: 'cancelled',
      isTerminal: true,
      label: 'Cancelled',
    });
  });

  it('correctly identifies terminal statuses to prevent duplicate payouts', () => {
    expect(isTerminalWithdrawalStatus('completed')).toBe(true);
    expect(isTerminalWithdrawalStatus('paid')).toBe(true);
    expect(isTerminalWithdrawalStatus('rejected')).toBe(true);
    expect(isTerminalWithdrawalStatus('failed')).toBe(true);
    expect(isTerminalWithdrawalStatus('cancelled')).toBe(true);

    expect(isTerminalWithdrawalStatus('pending')).toBe(false);
    expect(isTerminalWithdrawalStatus('pending_admin')).toBe(false);
    expect(isTerminalWithdrawalStatus('pending_automatic')).toBe(false);
    expect(isTerminalWithdrawalStatus('processing')).toBe(false);
    expect(isTerminalWithdrawalStatus(null)).toBe(false);
  });

  it('computes Lagos date key and upcoming Friday across all weekdays and UTC rollover', () => {
    expect(getLagosDateKey(new Date('2026-12-03T23:30:00Z'))).toBe('2026-12-04'); // Fri WAT
    expect(getLagosDateKey(new Date('2026-12-05T23:30:00Z'))).toBe('2026-12-06'); // Sun WAT

    expect(getNextLagosFridayDate(WEEK_DATES_2026.Sun)).toBe('2026-12-04'); // +5d
    expect(getNextLagosFridayDate(WEEK_DATES_2026.Mon)).toBe('2026-12-04'); // +4d
    expect(getNextLagosFridayDate(WEEK_DATES_2026.Tue)).toBe('2026-12-04'); // +3d
    expect(getNextLagosFridayDate(WEEK_DATES_2026.Wed)).toBe('2026-12-04'); // +2d
    expect(getNextLagosFridayDate(WEEK_DATES_2026.Thu)).toBe('2026-12-04'); // +1d
    expect(getNextLagosFridayDate(WEEK_DATES_2026.Fri)).toBe('2026-12-04'); // +0d
    expect(getNextLagosFridayDate(WEEK_DATES_2026.Sat)).toBe('2026-12-11'); // +6d

    expect(formatScheduledFridayLabel('2026-12-04')).toBe('Dec 4, 2026');
  });

  it('excludes login_bonus_credits from eligible task credits and clamps to zero', () => {
    expect(calculateEligibleTaskCredits(1500, 300)).toEqual({
      totalCredits: 1500,
      loginBonusCredits: 300,
      eligibleCredits: 1200,
    });
    expect(calculateEligibleTaskCredits(250, 400)).toEqual({
      totalCredits: 250,
      loginBonusCredits: 400,
      eligibleCredits: 0,
    });
    expect(calculateEligibleTaskCredits(null, undefined)).toEqual({
      totalCredits: 0,
      loginBonusCredits: 0,
      eligibleCredits: 0,
    });
  });

  it('enables manual task payout only on Fridays and Saturdays (WAT) while keeping reject open 24/7', () => {
    for (const day of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'] as const) {
      const state = getTaskWithdrawalActionState('2026-12-04', WEEK_DATES_2026[day]);
      expect(state.isPayoutDay).toBe(false);
      expect(state.canMarkPaid).toBe(false);
      expect(state.canReject).toBe(true);
      expect(state.buttonLabel).toBe('Scheduled for Friday Dec 4, 2026');
      expect(state.disabledLabel).toBe('Scheduled for Friday Dec 4, 2026');
    }

    for (const day of ['Fri', 'Sat'] as const) {
      const state = getTaskWithdrawalActionState('2026-12-04', WEEK_DATES_2026[day]);
      expect(state.isPayoutDay).toBe(true);
      expect(state.canMarkPaid).toBe(true);
      expect(state.canReject).toBe(true);
      expect(state.buttonLabel).toBe('Mark Paid Manually');
    }
  });

  it('distinguishes task credit withdrawals from Syndicate rows across migrated and fallback schemas', () => {
    expect(isTaskCreditWithdrawalRow({ withdrawal_source: 'task_credits' })).toBe(true);
    expect(isTaskCreditWithdrawalRow({ payout_mode: 'manual_task_credit' })).toBe(true);
    expect(isTaskCreditWithdrawalRow({ paystack_reference: 'TASKCR-2026-12-04-abc123' })).toBe(true);
    expect(isTaskCreditWithdrawalRow({ withdrawal_source: 'syndicate', payout_mode: 'manual' })).toBe(false);
    expect(isTaskCreditWithdrawalRow({ payout_mode: 'automatic', paystack_reference: 'SYN-123' })).toBe(false);

    expect(extractScheduledFridayFromWithdrawal({ scheduled_payout_date: '2026-12-11' })).toBe('2026-12-11');
    expect(extractScheduledFridayFromWithdrawal({ paystack_reference: 'TASKCR-2026-12-18-abcd1234' })).toBe('2026-12-18');
  });

  it('detects PostgREST PGRST204 / PGRST202 missing schema cache errors cleanly', () => {
    expect(
      isSupabaseMissingSchemaError({
        code: 'PGRST204',
        message: "Could not find the 'account_name' column of 'profiles' in the schema cache",
      }),
    ).toBe(true);
    expect(
      isSupabaseMissingSchemaError({
        code: 'PGRST202',
        message: 'Could not find the function public.request_task_credit_withdrawal in the schema cache',
      }),
    ).toBe(true);
    expect(isSupabaseMissingSchemaError({ code: '23505', message: 'duplicate key value' })).toBe(false);
  });
});
