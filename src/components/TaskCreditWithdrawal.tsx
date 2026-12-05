import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle,
  Clock,
  Coins,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { callRpc } from '@/lib/supabaseRpc';
import { getConversionRates } from '@/utils/conversionRates';
import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import {
  calculateEligibleTaskCredits,
  extractScheduledFridayFromWithdrawal,
  formatScheduledFridayLabel,
  getNextLagosFridayDate,
  getWithdrawalScheduleSummary,
  isSupabaseMissingSchemaError,
  isTaskCreditWithdrawalRow,
  normalizeWithdrawalStatusMeta,
} from '@/lib/withdrawalSchedule';
import { notifyAdminsSystemUpdate } from '@/services/adminNotificationHelper';

interface TaskCreditWithdrawalProps {
  credits: number;
  onCreditsUpdate: (newCredits: number) => void;
  onNavigate?: (tab: string) => void;
}

interface VerifiedBankInfo {
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  verifiedAt?: string | null;
  source: 'profile';
}

const ACTIVE_REQUEST_STATUSES = new Set([
  'pending',
  'pending_admin',
  'pending_automatic',
  'processing',
]);

const maskAccountNumber = (acc?: string | null) => {
  if (!acc) return '—';
  const clean = String(acc).trim();
  if (clean.length <= 4) return clean;
  return `•••• ${clean.slice(-4)}`;
};

const TaskCreditWithdrawal: React.FC<TaskCreditWithdrawalProps> = ({
  credits,
  onCreditsUpdate,
  onNavigate,
}) => {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [totalCredits, setTotalCredits] = useState<number>(credits);
  const [loginBonusCredits, setLoginBonusCredits] = useState<number>(0);
  const [exchangeRate, setExchangeRate] = useState<number>(0.48);
  const [bankInfo, setBankInfo] = useState<VerifiedBankInfo | null>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [amountInput, setAmountInput] = useState<string>('');
  const [userProfileMeta, setUserProfileMeta] = useState<{
    userId: string;
    displayName?: string | null;
    email?: string | null;
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        return;
      }

      const [profRes, reqRes, rates] = await Promise.all([
        supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
        supabase
          .from('withdrawal_requests')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        getConversionRates(true),
      ]);

      const prof: any = profRes.data || {};
      const nextTotal = Number(prof.credits ?? credits ?? 0);
      const nextBonus = Number(prof.login_bonus_credits ?? 0);

      setTotalCredits(nextTotal);
      setLoginBonusCredits(nextBonus);
      setExchangeRate(rates.creditExchangeRate || 0.48);
      setUserProfileMeta({
        userId: user.id,
        displayName: prof.display_name || null,
        email: prof.email || user.email || null,
      });

      // Task withdrawals read only the member's Profile bank details.
      // Syndicate and promoter bank records are deliberately not used here.
      if (prof.bank_name && prof.account_number && prof.account_name && prof.bank_verified_at) {
        setBankInfo({
          bankName: prof.bank_name,
          bankCode: prof.bank_code || '',
          accountNumber: prof.account_number,
          accountName: prof.account_name,
          verifiedAt: prof.bank_verified_at,
          source: 'profile',
        });
      } else {
        try {
          const authHeaders = await getSupabaseAuthHeaders();
          const bankRes = await fetch('/api/profile/bank-details', { headers: authHeaders });
          const bankJson = bankRes.ok ? await bankRes.json() : null;
          const b = bankJson?.bank;
          if (b?.bank_name && b?.account_number && b?.account_name && b?.bank_verified_at) {
            setBankInfo({
              bankName: b.bank_name,
              bankCode: b.bank_code || '',
              accountNumber: b.account_number,
              accountName: b.account_name,
              verifiedAt: b.bank_verified_at,
              source: 'profile',
            });
          } else {
            setBankInfo(null);
          }
        } catch {
          setBankInfo(null);
        }
      }

      const mergedById = new Map<string, any>();
      (reqRes.data || [])
        .filter((w: any) => isTaskCreditWithdrawalRow(w))
        .forEach((w: any) => {
          mergedById.set(w.id, {
            ...w,
            scheduled_payout_date: extractScheduledFridayFromWithdrawal(w),
          });
        });

      try {
        const authHeaders = await getSupabaseAuthHeaders();
        const srvHistRes = await fetch('/api/task-withdrawals/my', { headers: authHeaders });
        if (srvHistRes.ok) {
          const srvHistJson = await srvHistRes.json();
          for (const row of srvHistJson?.withdrawals || []) {
            const existing = mergedById.get(row.id);
            mergedById.set(row.id, {
              ...(existing || {}),
              ...row,
              scheduled_payout_date: extractScheduledFridayFromWithdrawal(row),
            });
          }
        }
      } catch {
        // Non-blocking
      }

      const taskRequests = Array.from(mergedById.values()).sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || '')),
      );
      setRequests(taskRequests);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Task Credit Withdrawal details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    setTotalCredits(credits);
  }, [credits]);

  const breakdown = calculateEligibleTaskCredits(totalCredits, loginBonusCredits);
  const schedule = getWithdrawalScheduleSummary();
  const nextFridayIso = getNextLagosFridayDate();
  const nextFridayLabel = formatScheduledFridayLabel(nextFridayIso);

  const activeRequest = requests.find((r) =>
    ACTIVE_REQUEST_STATUSES.has(String(r.status || 'pending').toLowerCase()),
  );

  const parsedCredits = Math.floor(Number(amountInput) || 0);
  const previewNaira = Number((Math.max(0, parsedCredits) * exchangeRate).toFixed(2));
  const hasVerifiedBank = Boolean(
    bankInfo?.bankName && bankInfo?.accountNumber && bankInfo?.accountName,
  );

  const canSubmit =
    !loading &&
    !submitting &&
    !activeRequest &&
    hasVerifiedBank &&
    parsedCredits > 0 &&
    parsedCredits <= breakdown.eligibleCredits &&
    previewNaira > 0;

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasVerifiedBank || !bankInfo) {
      toast.error('Verify your bank account in your Profile before withdrawing.');
      return;
    }
    if (activeRequest) {
      toast.error('You already have an active Task Credit withdrawal request pending.');
      return;
    }
    if (parsedCredits <= 0) {
      toast.error('Enter a valid GGG Credit amount greater than 0.');
      return;
    }
    if (parsedCredits > breakdown.eligibleCredits) {
      toast.error(
        `You can only withdraw up to ${breakdown.eligibleCredits.toLocaleString()} earned GGG credits (${breakdown.loginBonusCredits.toLocaleString()} bonus credits are non-withdrawable).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      let data: any = null;
      const { data: rpcData, error: rpcError } = await callRpc<any>('request_task_credit_withdrawal', {
        p_amount_credits: parsedCredits,
        p_bank_name: bankInfo.bankName,
        p_account_number: bankInfo.accountNumber,
        p_account_name: bankInfo.accountName,
      });

      if (rpcError && isSupabaseMissingSchemaError(rpcError)) {
        const authHeaders = await getSupabaseAuthHeaders();
        const srvRes = await fetch('/api/task-withdrawals/request', {
          method: 'POST',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount_credits: parsedCredits,
            bank_name: bankInfo.bankName,
            account_number: bankInfo.accountNumber,
            account_name: bankInfo.accountName,
          }),
        });
        const srvJson = await srvRes.json().catch(() => ({}));
        if (!srvRes.ok || !srvJson?.success) {
          toast.error(
            srvJson?.error || 'Could not submit withdrawal request. Please try again.',
          );
          return;
        }
        data = srvJson;
      } else if (rpcError || !rpcData?.success) {
        toast.error(
          rpcData?.error ||
            rpcError?.message ||
            'Could not submit withdrawal request. Please try again.',
        );
        return;
      } else {
        data = rpcData;
      }

      const nextBalance = Number(data.new_credits ?? totalCredits - parsedCredits);
      setTotalCredits(nextBalance);
      onCreditsUpdate(nextBalance);
      setAmountInput('');

      const nairaValue = Number(data.amount ?? previewNaira);
      const scheduledLabel = formatScheduledFridayLabel(
        data.scheduled_payout_date || nextFridayIso,
      );

      void notifyAdminsSystemUpdate({
        title: `Task Credit Cashout: ₦${nairaValue.toLocaleString()}`,
        summary: `${userProfileMeta?.displayName || userProfileMeta?.email || 'Earner'} requested ${parsedCredits.toLocaleString()} GGG credits (₦${nairaValue.toLocaleString()}) to ${bankInfo.bankName} (${maskAccountNumber(bankInfo.accountNumber)}). Scheduled Friday ${scheduledLabel}.`,
        category: 'task_withdrawal',
        section: 'task-withdrawals',
        userId: userProfileMeta?.userId,
        actionLabel: 'Review Task Payout',
        actorName: userProfileMeta?.displayName || bankInfo.accountName,
        actorEmail: userProfileMeta?.email || undefined,
        urgent: true,
      }).catch(() => {});

      toast.success(
        `Withdrawal of ${parsedCredits.toLocaleString()} credits (₦${nairaValue.toLocaleString()}) queued for Friday ${scheduledLabel}!`,
      );
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Withdrawal request failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Card className="border border-orange-500/30 bg-card rounded-2xl">
        <CardContent className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin text-[#e67e22]" />
          <span>Loading your Daily Task withdrawal balance...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Main Withdrawal Request Card */}
      <Card className="border border-[#e67e22]/25 bg-card rounded-3xl overflow-hidden shadow-xl shadow-black/20">
        <CardHeader className="pb-4 bg-gradient-to-r from-[#e67e22]/15 via-[#e67e22]/5 to-transparent border-b border-[#e67e22]/15">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2.5 text-foreground">
              <Wallet className="h-4 w-4 text-[#e67e22]" />
              Daily Task Credit Cashout
            </CardTitle>
            <div className="flex items-center gap-1.5">
              <Badge className="bg-[#e67e22]/20 text-orange-400 border border-orange-500/30 text-[10px] font-bold">
                1 Cr = ₦{exchangeRate}
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => void loadData()}
                className="h-7 w-7 rounded-lg"
                title="Refresh withdrawal balance"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-4">
          {/* Credit Balance Breakdown (with Login Bonus Excluded) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-muted/35 border border-border/70 p-3.5 sm:p-4">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">
                Total Balance
              </p>
              <p className="text-xl sm:text-2xl font-black tracking-tight text-foreground tabular-nums mt-1">
                {breakdown.totalCredits.toLocaleString()} <span className="text-[10px] font-semibold">cr</span>
              </p>
            </div>
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-3.5 sm:p-4">
              <p className="text-[10px] uppercase font-bold text-amber-400">
                Bonus Locked
              </p>
              <p className="text-xl sm:text-2xl font-black tracking-tight text-amber-300 tabular-nums mt-1">
                {breakdown.loginBonusCredits.toLocaleString()} <span className="text-[10px] font-semibold">cr</span>
              </p>
            </div>
            <div className="rounded-2xl bg-[#e67e22]/10 border border-[#e67e22]/35 p-3.5 sm:p-4 shadow-inner shadow-[#e67e22]/5">
              <p className="text-[10px] uppercase tracking-[0.14em] font-extrabold text-[#e67e22]">
                Withdrawable
              </p>
              <p className="text-xl sm:text-2xl font-black tracking-tight text-[#ffad55] tabular-nums mt-1">
                {breakdown.eligibleCredits.toLocaleString()} <span className="text-[10px] font-semibold">cr</span>
              </p>
            </div>
          </div>

          {/* 24/7 Request + Friday/Saturday Payout Window Banner */}
          <div className="rounded-xl border border-orange-500/30 bg-[#e67e22]/10 p-3 text-xs flex items-start gap-2.5">
            <Calendar className="h-4 w-4 text-[#e67e22] shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-bold text-foreground">
                Submit 24/7 · Manual Payouts Every Friday &amp; Saturday (Africa/Lagos)
              </p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {schedule.isPayoutWindowOpen
                  ? `Today (${schedule.lagosWeekday}) is an active Friday/Saturday payout processing day. Requests submitted now are scheduled for Friday ${nextFridayLabel}.`
                  : `You can submit anytime today (${schedule.lagosWeekday}). Next scheduled payout Friday: ${nextFridayLabel}.`}
              </p>
            </div>
          </div>

          {/* Verified Bank Summary or Profile Prompt */}
          {hasVerifiedBank && bankInfo ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <Building2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0 text-xs">
                  <p className="text-[10px] font-bold uppercase text-emerald-400 flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3" /> Verified Payout Bank
                  </p>
                  <p className="font-bold text-foreground truncate">{bankInfo.accountName}</p>
                  <p className="text-[11px] text-muted-foreground font-mono truncate">
                    {bankInfo.bankName} · {bankInfo.accountNumber}
                  </p>
                </div>
              </div>
              {onNavigate && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigate('profile')}
                  className="shrink-0 h-8 text-[11px] font-semibold rounded-lg border-emerald-500/40"
                >
                  Change
                </Button>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-red-300">Bank Account Verification Required</p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Add and verify your 10-digit Nigerian bank account in your Profile before requesting a Daily Task Credit withdrawal.
                  </p>
                </div>
              </div>
              {onNavigate && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onNavigate('profile')}
                  className="w-full h-9 rounded-xl bg-[#e67e22] hover:bg-orange-600 text-white font-bold text-xs"
                >
                  Verify Bank Details in Profile
                  <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </Button>
              )}
            </div>
          )}

          {/* Active Request Lock Banner or Withdrawal Form */}
          {activeRequest ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-amber-300 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" /> Active Request In Queue
                </p>
                <Badge className="bg-amber-500/20 text-amber-300 border-0 text-[10px] font-bold">
                  {normalizeWithdrawalStatusMeta(activeRequest.status).label}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                You already have an active withdrawal of{' '}
                <strong className="text-foreground">
                  {Number(activeRequest.credits_held || 0).toLocaleString()} credits (₦
                  {Number(activeRequest.amount || 0).toLocaleString()})
                </strong>{' '}
                scheduled for Friday{' '}
                <strong className="text-foreground">
                  {formatScheduledFridayLabel(activeRequest.scheduled_payout_date)}
                </strong>
                . New requests unlock once this payout completes or is reviewed.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitWithdrawal} className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="task-withdraw-credits" className="text-xs font-bold text-foreground">
                    GGG Credits to Withdraw
                  </Label>
                  {breakdown.eligibleCredits > 0 && (
                    <div className="flex items-center gap-1">
                      {[
                        { label: '25%', val: Math.max(1, Math.floor(breakdown.eligibleCredits * 0.25)) },
                        { label: '50%', val: Math.max(1, Math.floor(breakdown.eligibleCredits * 0.5)) },
                        { label: 'Max', val: breakdown.eligibleCredits },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => setAmountInput(String(chip.val))}
                          className="text-[10px] font-extrabold px-3 py-1.5 rounded-full border border-border/70 bg-muted/70 hover:bg-[#e67e22]/15 hover:border-[#e67e22]/40 hover:text-[#ffad55] transition-all cursor-pointer"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="relative">
                  <Coins className="h-4 w-4 text-[#e67e22] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="task-withdraw-credits"
                    type="number"
                    min={1}
                    max={Math.max(1, breakdown.eligibleCredits)}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder={
                      breakdown.eligibleCredits > 0
                        ? `Enter credits (up to ${breakdown.eligibleCredits.toLocaleString()})`
                        : 'Earn daily task credits to withdraw'
                    }
                    disabled={!hasVerifiedBank || breakdown.eligibleCredits <= 0}
                    className="pl-10 h-14 text-lg sm:text-xl font-extrabold tracking-wide tabular-nums rounded-2xl border-border/80 focus-visible:ring-[#e67e22]/40"
                  />
                </div>
              </div>

              {/* Live Naira Conversion Summary */}
              <div className="rounded-2xl border border-[#e67e22]/35 bg-gradient-to-br from-[#e67e22]/15 via-card to-card p-4 sm:p-5 flex items-center justify-between gap-3 shadow-lg shadow-[#e67e22]/5">
                <div className="text-xs">
                  <p className="text-muted-foreground font-medium">Estimated Bank Payout</p>
                  <p className="text-[10px] text-muted-foreground">
                    Rate: ₦{exchangeRate} per credit · Scheduled Friday {nextFridayLabel}
                  </p>
                </div>
                <p className="text-2xl sm:text-3xl font-black tracking-tight text-[#ffad55] tabular-nums">
                  ₦{previewNaira.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>

              {parsedCredits > breakdown.eligibleCredits && (
                <p className="text-[11px] text-red-400 font-semibold">
                  Amount exceeds your withdrawable earned balance ({breakdown.eligibleCredits.toLocaleString()} credits).
                </p>
              )}

              <Button
                type="submit"
                disabled={!canSubmit}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#e67e22] to-orange-600 hover:from-orange-500 hover:to-amber-600 text-white font-bold text-xs shadow-md disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Submitting Request...
                  </>
                ) : (
                  <>
                    <ArrowRight className="h-4 w-4 mr-2" />
                    Request Task Credit Withdrawal
                  </>
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Task Credit Withdrawal History */}
      <Card className="border border-border/70 bg-card rounded-3xl overflow-hidden shadow-lg shadow-black/10">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[#e67e22]" />
              Task Withdrawal History
            </span>
            <span className="text-[11px] font-semibold text-muted-foreground">
              {requests.length} total
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-1">
          {requests.length === 0 ? (
            <div className="text-center py-6 text-xs text-muted-foreground border border-dashed border-border/60 rounded-xl">
              No Daily Task Credit withdrawal requests yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {requests.map((req) => {
                const statusMeta = normalizeWithdrawalStatusMeta(req.status);
                const reasonText =
                  req.rejection_reason ||
                  (statusMeta.normalized === 'rejected' ? req.admin_notes || req.failure_reason : null);

                return (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-border/70 bg-muted/25 p-4 space-y-2 text-xs hover:border-[#e67e22]/25 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-black text-sm text-foreground tabular-nums">
                          ₦{Number(req.amount || 0).toLocaleString()}
                          <span className="text-[11px] font-semibold text-muted-foreground ml-1.5">
                            ({Number(req.credits_held || 0).toLocaleString()} cr)
                          </span>
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {req.bank_name} · {maskAccountNumber(req.account_number)}
                        </p>
                      </div>
                      <Badge
                        className={`text-[10px] font-bold border-0 ${
                          statusMeta.normalized === 'completed'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : statusMeta.normalized === 'rejected' || statusMeta.normalized === 'failed'
                              ? 'bg-red-500/20 text-red-400'
                              : statusMeta.normalized === 'processing'
                                ? 'bg-cyan-500/20 text-cyan-400'
                                : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {statusMeta.normalized === 'completed' && (
                          <CheckCircle className="h-3 w-3 mr-1" />
                        )}
                        {statusMeta.normalized === 'rejected' && (
                          <XCircle className="h-3 w-3 mr-1" />
                        )}
                        {statusMeta.label}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground pt-1 border-t border-border/40">
                      <span>
                        Submitted: {req.created_at ? new Date(req.created_at).toLocaleDateString() : '—'}
                      </span>
                      <span>
                        Scheduled Friday: {formatScheduledFridayLabel(req.scheduled_payout_date)}
                      </span>
                    </div>

                    {reasonText && (
                      <p className="text-[11px] text-red-400 font-semibold pt-1">
                        Rejection Reason: {reasonText} (Credits refunded)
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default TaskCreditWithdrawal;
