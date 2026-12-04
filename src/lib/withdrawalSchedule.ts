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

const LAGOS_DATE_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Lagos',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * Returns the YYYY-MM-DD calendar date string in Africa/Lagos (WAT, UTC+1).
 */
export function getLagosDateKey(date: Date = new Date()): string {
  try {
    const parts = LAGOS_DATE_KEY_FORMATTER.formatToParts(date);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to fixed WAT offset (UTC+1)
  }
  const wat = new Date(date.getTime() + 60 * 60 * 1000);
  return wat.toISOString().slice(0, 10);
}

/**
 * Returns the upcoming Friday YYYY-MM-DD in Africa/Lagos.
 * - Mon–Thu -> upcoming Friday (+1..4 days)
 * - Fri     -> today Friday (+0 days)
 * - Sat     -> next Friday (+6 days)
 * - Sun     -> upcoming Friday (+5 days)
 */
export function getNextLagosFridayDate(date: Date = new Date()): string {
  const todayKey = getLagosDateKey(date);
  const [y, m, d] = todayKey.split('-').map(Number);
  const lagosMidnightUtc = new Date(Date.UTC(y, m - 1, d));
  const dow = lagosMidnightUtc.getUTCDay(); // 0=Sun..5=Fri..6=Sat
  const offsetDays = dow <= 5 ? 5 - dow : 6;
  lagosMidnightUtc.setUTCDate(lagosMidnightUtc.getUTCDate() + offsetDays);
  return lagosMidnightUtc.toISOString().slice(0, 10);
}

export function formatScheduledFridayLabel(dateInput?: string | Date | null): string {
  if (!dateInput) {
    return formatScheduledFridayLabel(getNextLagosFridayDate());
  }
  if (typeof dateInput === 'string') {
    const match = dateInput.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
      return SHORT_DATE_FORMATTER.format(utc);
    }
    const parsed = new Date(dateInput);
    if (!Number.isNaN(parsed.getTime())) {
      return SHORT_DATE_FORMATTER.format(parsed);
    }
    return dateInput;
  }
  return SHORT_DATE_FORMATTER.format(dateInput);
}

export interface EligibleTaskCreditsBreakdown {
  totalCredits: number;
  loginBonusCredits: number;
  eligibleCredits: number;
}

export function calculateEligibleTaskCredits(
  totalCredits?: number | null,
  loginBonusCredits?: number | null,
): EligibleTaskCreditsBreakdown {
  const total = Math.max(0, Math.floor(Number(totalCredits || 0)));
  const bonus = Math.max(0, Math.floor(Number(loginBonusCredits || 0)));
  const eligible = Math.max(0, total - bonus);
  return {
    totalCredits: total,
    loginBonusCredits: bonus,
    eligibleCredits: eligible,
  };
}

export interface TaskWithdrawalActionState {
  isPayoutDay: boolean;
  canMarkPaid: boolean;
  canReject: true;
  lagosWeekday: string;
  nextFridayIso: string;
  nextFridayLabel: string;
  buttonLabel: string;
  disabledLabel: string;
}

/**
 * Evaluates Admin action availability for Daily Task Credit Withdrawals:
 * - Review & Reject: enabled 24/7 (Sun-Sat)
 * - Mark Paid Manually: enabled strictly Friday & Saturday (Africa/Lagos);
 *   on Sun-Thu disabled with label "Scheduled for Friday [Date]".
 */
export function getTaskWithdrawalActionState(
  scheduledPayoutDate?: string | null,
  now: Date = new Date(),
): TaskWithdrawalActionState {
  const lagosWeekday = getLagosWeekday(now);
  const isPayoutDay = lagosWeekday === 'Fri' || lagosWeekday === 'Sat';
  const nextFridayIso = getNextLagosFridayDate(now);
  const targetIso = scheduledPayoutDate && /^\d{4}-\d{2}-\d{2}/.test(scheduledPayoutDate)
    ? scheduledPayoutDate.slice(0, 10)
    : nextFridayIso;
  const nextFridayLabel = formatScheduledFridayLabel(targetIso);
  const disabledLabel = `Scheduled for Friday ${nextFridayLabel}`;

  return {
    isPayoutDay,
    canMarkPaid: isPayoutDay,
    canReject: true,
    lagosWeekday,
    nextFridayIso: targetIso,
    nextFridayLabel,
    buttonLabel: isPayoutDay ? 'Mark Paid Manually' : disabledLabel,
    disabledLabel,
  };
}

/**
 * Identifies Daily Task Credit withdrawal rows across both migrated DB schemas
 * (`withdrawal_source = 'task_credits'`) and legacy pre-migration fallback rows
 * (`payout_mode = 'manual_task_credit'` or `paystack_reference` starting with `TASKCR-`).
 */
export function isTaskCreditWithdrawalRow(row: any): boolean {
  if (!row || typeof row !== 'object') return false;
  if (row.withdrawal_source === 'task_credits') return true;
  if (row.payout_mode === 'manual_task_credit') return true;
  if (typeof row.paystack_reference === 'string' && row.paystack_reference.startsWith('TASKCR-')) {
    return true;
  }
  return false;
}

/**
 * Extracts scheduled payout Friday YYYY-MM-DD from `scheduled_payout_date`,
 * fallback `TASKCR-YYYY-MM-DD-...` reference, or creation timestamp.
 */
export function extractScheduledFridayFromWithdrawal(row: any): string {
  const direct = row?.scheduled_payout_date;
  if (typeof direct === 'string' && /^\d{4}-\d{2}-\d{2}/.test(direct)) {
    return direct.slice(0, 10);
  }
  const ref = row?.paystack_reference;
  if (typeof ref === 'string') {
    const match = ref.match(/^TASKCR-(\d{4}-\d{2}-\d{2})-/);
    if (match) return match[1];
  }
  const created = row?.created_at ? new Date(row.created_at) : new Date();
  return getNextLagosFridayDate(Number.isNaN(created.getTime()) ? new Date() : created);
}

/**
 * Detects PostgREST / PostgreSQL missing column or RPC errors when a migration
 * has not yet been applied to the connected Supabase schema cache.
 */
export function isSupabaseMissingSchemaError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || err.details || err.error || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === 'PGRST202' ||
    code === '42703' ||
    code === '42883' ||
    msg.includes('schema cache') ||
    msg.includes('could not find the') ||
    msg.includes('does not exist')
  );
}


