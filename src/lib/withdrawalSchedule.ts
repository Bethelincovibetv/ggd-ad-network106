export type NormalizedWithdrawalStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'rejected'
  | 'failed'
  | 'cancelled';

export interface WithdrawalStatusMeta {
  normalized: NormalizedWithdrawalStatus;
  raw: string;
  label: string;
  isTerminal: boolean;
  tone: 'amber' | 'cyan' | 'emerald' | 'red' | 'slate';
}

export interface WithdrawalScheduleSummary {
  canSubmitToday: true;
  isPayoutWindowOpen: boolean;
  lagosWeekday: string;
  submissionWindowLabel: string;
  payoutScheduleLabel: string;
  userNotice: string;
  adminNotice: string;
}

const LAGOS_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Lagos',
  weekday: 'short',
});

export function getLagosWeekday(date: Date = new Date()): string {
  try {
    return LAGOS_WEEKDAY_FORMATTER.format(date);
  } catch {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const wat = new Date(date.getTime() + 60 * 60 * 1000);
    return days[wat.getUTCDay()] || 'Mon';
  }
}

/**
 * Users can ALWAYS submit withdrawal requests continuously 7 days a week (Sunday - Saturday).
 * Submissions must never be blocked based on day of week.
 */
export function canSubmitWithdrawalDaily(): boolean {
  return true;
}

/**
 * Payout processing / disbursement days are strictly Fridays and Saturdays (WAT).
 */
export function isPayoutProcessingDay(date: Date = new Date()): boolean {
  const day = getLagosWeekday(date);
  return day === 'Fri' || day === 'Sat';
}

export function getWithdrawalScheduleSummary(date: Date = new Date()): WithdrawalScheduleSummary {
  const lagosWeekday = getLagosWeekday(date);
  const isPayoutWindowOpen = lagosWeekday === 'Fri' || lagosWeekday === 'Sat';

  return {
    canSubmitToday: true,
    isPayoutWindowOpen,
    lagosWeekday,
    submissionWindowLabel: 'Open 24/7 (Sunday – Saturday)',
    payoutScheduleLabel: 'Fridays & Saturdays',
    userNotice: isPayoutWindowOpen
      ? 'Withdrawal requests are accepted 7 days a week (Sun–Sat). Today is a scheduled Friday/Saturday payout processing day.'
      : 'Withdrawal requests are accepted 7 days a week (Sun–Sat) — submit anytime. Approved payouts are processed every Friday & Saturday.',
    adminNotice: isPayoutWindowOpen
      ? 'Today is an active Friday/Saturday payout processing window. Review and disburse eligible requests below (user submissions remain open 7 days/week).'
      : 'Scheduled payout disbursement days are Fridays & Saturdays. Users can submit withdrawal requests continuously 7 days a week (Sun–Sat).',
  };
}

export function normalizeWithdrawalStatusMeta(status?: string | null): WithdrawalStatusMeta {
  const raw = String(status || 'pending').trim().toLowerCase();

  if (raw === 'completed' || raw === 'paid' || raw === 'success') {
    return {
      normalized: 'completed',
      raw,
      label: 'Paid',
      isTerminal: true,
      tone: 'emerald',
    };
  }

  if (raw === 'rejected') {
    return {
      normalized: 'rejected',
      raw,
      label: 'Rejected (Refunded)',
      isTerminal: true,
      tone: 'red',
    };
  }

  if (raw === 'failed') {
    return {
      normalized: 'failed',
      raw,
      label: 'Failed',
      isTerminal: true,
      tone: 'red',
    };
  }

  if (raw === 'cancelled') {
    return {
      normalized: 'cancelled',
      raw,
      label: 'Cancelled',
      isTerminal: true,
      tone: 'slate',
    };
  }

  if (raw === 'processing') {
    return {
      normalized: 'processing',
      raw,
      label: 'Processing',
      isTerminal: false,
      tone: 'cyan',
    };
  }

  if (raw === 'pending_automatic') {
    return {
      normalized: 'pending',
      raw,
      label: 'Pending Auto-Payout',
      isTerminal: false,
      tone: 'amber',
    };
  }

  if (raw === 'pending_admin') {
    return {
      normalized: 'pending',
      raw,
      label: 'Pending Admin Review',
      isTerminal: false,
      tone: 'amber',
    };
  }

  return {
    normalized: 'pending',
    raw: raw || 'pending',
    label: 'Pending Review',
    isTerminal: false,
    tone: 'amber',
  };
}

export function isTerminalWithdrawalStatus(status?: string | null): boolean {
  return normalizeWithdrawalStatusMeta(status).isTerminal;
}
