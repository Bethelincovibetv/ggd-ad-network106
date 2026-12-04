import { describe, it, expect } from 'vitest';
import {
  getLagosWeekday,
  canSubmitWithdrawalDaily,
  isPayoutProcessingDay,
  getWithdrawalScheduleSummary,
  normalizeWithdrawalStatusMeta,
  isTerminalWithdrawalStatus,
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
});
