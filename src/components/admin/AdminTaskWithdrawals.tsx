import React, { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle,
  Clock,
  Coins,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  User,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { callRpc } from '@/lib/supabaseRpc';
import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import {
  extractScheduledFridayFromWithdrawal,
  formatScheduledFridayLabel,
  getTaskWithdrawalActionState,
  getWithdrawalScheduleSummary,
  isSupabaseMissingSchemaError,
  isTaskCreditWithdrawalRow,
  isTerminalWithdrawalStatus,
  normalizeWithdrawalStatusMeta,
} from '@/lib/withdrawalSchedule';
import { notifyWalletCreditPush } from '@/services/pushNotificationService';
import CopyAccountNumberButton from '@/components/admin/CopyAccountNumberButton';

type StatusFilter = 'pending' | 'processing' | 'completed' | 'rejected' | 'all';

const PRESET_REJECT_REASONS = [
  'Bank account number or bank name could not be confirmed',
  'Account holder name mismatch with profile details',
  'Task proof activity requires re-verification before payout',
  'Duplicate or invalid withdrawal submission details',
];

const AdminTaskWithdrawals: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Dialog states (never window.alert / window.confirm)
  const [approveTarget, setApproveTarget] = useState<any | null>(null);
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');

  const fetchWithdrawals = async () => {
    setLoading(true);
    try {
      const [wdRes, profRes] = await Promise.all([
        supabase
          .from('withdrawal_requests')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('profiles')
          .select('user_id, display_name, email'),
      ]);

      if (wdRes.error) throw wdRes.error;

      const profileMap: Record<string, { display_name?: string | null; email?: string | null }> = {};
      (profRes.data || []).forEach((p: any) => {
        profileMap[p.user_id] = p;
      });

      const mergedById = new Map<string, any>();
      (wdRes.data || [])
        .filter((w: any) => isTaskCreditWithdrawalRow(w))
        .forEach((w: any) => {
          mergedById.set(w.id, {
            ...w,
            scheduled_payout_date: extractScheduledFridayFromWithdrawal(w),
            _profile: profileMap[w.user_id] || null,
          });
        });

      try {
        const authHeaders = await getSupabaseAuthHeaders();
        const srvRes = await fetch('/api/admin/task-withdrawals', { headers: authHeaders });
        if (srvRes.ok) {
          const srvJson = await srvRes.json();
          for (const row of srvJson?.withdrawals || []) {
            const existing = mergedById.get(row.id);
            const uid = row.user_id || existing?.user_id;
            mergedById.set(row.id, {
              ...(existing || {}),
              ...row,
              scheduled_payout_date: extractScheduledFridayFromWithdrawal(row),
              _profile: profileMap[uid] || existing?._profile || null,
            });
          }
        }
      } catch {
        // Non-blocking fallback merge
      }

      const taskOnly = Array.from(mergedById.values()).sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || '')),
      );
      setWithdrawals(taskOnly);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Daily Task Credit withdrawals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchWithdrawals();
  }, []);

  const schedule = getWithdrawalScheduleSummary();

  const pendingRows = withdrawals.filter((w) =>
    ['pending', 'pending_admin', 'pending_automatic'].includes(
      String(w.status || 'pending').toLowerCase(),
    ),
  );
  const processingRows = withdrawals.filter(
    (w) => String(w.status || '').toLowerCase() === 'processing',
  );
  const completedRows = withdrawals.filter((w) =>
    ['completed', 'paid', 'success'].includes(String(w.status || '').toLowerCase()),
  );
  const rejectedRows = withdrawals.filter((w) =>
    ['rejected', 'failed', 'cancelled'].includes(String(w.status || '').toLowerCase()),
  );

  const sumNaira = (rows: any[]) =>
    rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  const filtered = withdrawals.filter((w) => {
    const s = String(w.status || 'pending').toLowerCase();
    if (
      statusFilter === 'pending' &&
      !['pending', 'pending_admin', 'pending_automatic'].includes(s)
    ) {
      return false;
    }
    if (statusFilter === 'processing' && s !== 'processing') return false;
    if (statusFilter === 'completed' && !['completed', 'paid', 'success'].includes(s)) {
      return false;
    }
    if (statusFilter === 'rejected' && !['rejected', 'failed', 'cancelled'].includes(s)) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const memberName = String(w._profile?.display_name || '').toLowerCase();
      const email = String(w._profile?.email || '').toLowerCase();
      const bank = String(w.bank_name || '').toLowerCase();
      const accNum = String(w.account_number || '').toLowerCase();
      const accName = String(w.account_name || '').toLowerCase();
      if (
        !memberName.includes(q) &&
        !email.includes(q) &&
        !bank.includes(q) &&
        !accNum.includes(q) &&
        !accName.includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const handleConfirmManualPaid = async () => {
    if (!approveTarget) return;
    const actionState = getTaskWithdrawalActionState(approveTarget.scheduled_payout_date);
    if (!actionState.canMarkPaid) {
      toast.error(actionState.disabledLabel);
      setApproveTarget(null);
      return;
    }
    if (isTerminalWithdrawalStatus(approveTarget.status)) {
      toast.error('This withdrawal request is already finalized.');
      setApproveTarget(null);
      return;
    }

    setProcessingId(approveTarget.id);
    try {
      const { data: rpcData, error: rpcError } = await callRpc<any>(
        'admin_process_task_credit_withdrawal',
        {
          p_request_id: approveTarget.id,
          p_approve: true,
          p_reject_reason: null,
        },
      );

      if (rpcError && isSupabaseMissingSchemaError(rpcError)) {
        const authHeaders = await getSupabaseAuthHeaders();
        const srvRes = await fetch('/api/admin/task-withdrawals/process', {
          method: 'POST',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            request_id: approveTarget.id,
            approve: true,
            reject_reason: null,
          }),
        });
        const srvJson = await srvRes.json().catch(() => ({}));
        if (!srvRes.ok || !srvJson?.success) {
          throw new Error(srvJson?.error || 'Failed to mark withdrawal paid');
        }
      } else if (rpcError || !rpcData?.success) {
        throw new Error(rpcData?.error || rpcError?.message || 'Failed to mark withdrawal paid');
      }

      if (approveTarget.user_id) {
        notifyWalletCreditPush({
          userId: approveTarget.user_id,
          title: '✅ Task Credit Withdrawal Paid',
          description: `Your cashout of ₦${Number(approveTarget.amount || 0).toLocaleString()} has been manually transferred to ${approveTarget.bank_name || 'your bank'}.`,
          type: 'wallet_credit',
          url: '/?tab=tasks',
        }).catch(() => {});
      }

      toast.success(
        `Marked ₦${Number(approveTarget.amount || 0).toLocaleString()} as paid manually!`,
      );
      setApproveTarget(null);
      await fetchWithdrawals();
    } catch (err: any) {
      toast.error(err?.message || 'Could not process manual payout');
    } finally {
      setProcessingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    const cleanReason = rejectReason.trim();
    if (!cleanReason) {
      toast.error('Please enter a rejection reason.');
      return;
    }
    if (isTerminalWithdrawalStatus(rejectTarget.status)) {
      toast.error('This withdrawal request is already finalized.');
      setRejectTarget(null);
      return;
    }

    setProcessingId(rejectTarget.id);
    try {
      let data: any = null;
      const { data: rpcData, error: rpcError } = await callRpc<any>(
        'admin_process_task_credit_withdrawal',
        {
          p_request_id: rejectTarget.id,
          p_approve: false,
          p_reject_reason: cleanReason,
        },
      );

      if (rpcError && isSupabaseMissingSchemaError(rpcError)) {
        const authHeaders = await getSupabaseAuthHeaders();
        const srvRes = await fetch('/api/admin/task-withdrawals/process', {
          method: 'POST',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            request_id: rejectTarget.id,
            approve: false,
            reject_reason: cleanReason,
          }),
        });
        const srvJson = await srvRes.json().catch(() => ({}));
        if (!srvRes.ok || !srvJson?.success) {
          throw new Error(srvJson?.error || 'Failed to reject withdrawal');
        }
        data = srvJson;
      } else if (rpcError || !rpcData?.success) {
        throw new Error(rpcData?.error || rpcError?.message || 'Failed to reject withdrawal');
      } else {
        data = rpcData;
      }

      toast.success(
        `Withdrawal rejected and ${Number(data.refunded_credits ?? rejectTarget.credits_held ?? 0).toLocaleString()} GGG credits refunded.`,
      );
      setRejectTarget(null);
      setRejectReason('');
      await fetchWithdrawals();
    } catch (err: any) {
      toast.error(err?.message || 'Could not reject withdrawal');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Lagos Friday / Saturday Payout Window Banner */}
      <Card
        className={`rounded-2xl border ${
          schedule.isPayoutWindowOpen
            ? 'border-emerald-500/40 bg-emerald-500/10'
            : 'border-amber-500/35 bg-amber-500/10'
        }`}
      >
        <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <Calendar
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                schedule.isPayoutWindowOpen ? 'text-emerald-500' : 'text-amber-500'
              }`}
            />
            <div className="space-y-0.5">
              <div className="text-xs font-black text-foreground flex flex-wrap items-center gap-2">
                <span>Daily Task Cashouts · Manual Bank Payouts Only</span>
                <Badge
                  className={`text-[10px] border-0 ${
                    schedule.isPayoutWindowOpen
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {schedule.isPayoutWindowOpen
                    ? `Lagos (${schedule.lagosWeekday}) · Payout Window OPEN`
                    : `Lagos (${schedule.lagosWeekday}) · Payouts Locked Until Friday`}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {schedule.isPayoutWindowOpen
                  ? 'Friday/Saturday payout window is active (Africa/Lagos). You can Mark Paid Manually or Reject requests below.'
                  : 'Review and Reject (with automatic credit refund) are available 24/7. Manual payout approval unlocks strictly on Fridays & Saturdays (Africa/Lagos).'}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void fetchWithdrawals()}
            className="h-8 rounded-xl text-xs font-bold shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh
          </Button>
        </CardContent>
      </Card>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Card className="rounded-2xl border border-amber-500/30 bg-amber-500/5">
          <CardContent className="p-3">
            <p className="text-[10px] uppercase font-bold text-amber-500">Pending</p>
            <p className="text-lg font-black text-foreground tabular-nums">
              ₦{sumNaira(pendingRows).toLocaleString()}
            </p>
            <p className="text-[10px] text-muted-foreground">{pendingRows.length} request(s)</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-cyan-500/30 bg-cyan-500/5">
          <CardContent className="p-3">
            <p className="text-[10px] uppercase font-bold text-cyan-500">Processing</p>
            <p className="text-lg font-black text-foreground tabular-nums">
              ₦{sumNaira(processingRows).toLocaleString()}
            </p>
            <p className="text-[10px] text-muted-foreground">{processingRows.length} request(s)</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5">
          <CardContent className="p-3">
            <p className="text-[10px] uppercase font-bold text-emerald-500">Completed / Paid</p>
            <p className="text-lg font-black text-emerald-500 tabular-nums">
              ₦{sumNaira(completedRows).toLocaleString()}
            </p>
            <p className="text-[10px] text-muted-foreground">{completedRows.length} paid manually</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-red-500/30 bg-red-500/5">
          <CardContent className="p-3">
            <p className="text-[10px] uppercase font-bold text-red-500">Rejected</p>
            <p className="text-lg font-black text-red-500 tabular-nums">
              ₦{sumNaira(rejectedRows).toLocaleString()}
            </p>
            <p className="text-[10px] text-muted-foreground">{rejectedRows.length} refunded</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-secondary/40 p-1 rounded-xl">
          {(
            [
              { key: 'pending', label: `Pending (${pendingRows.length})` },
              { key: 'processing', label: `Processing (${processingRows.length})` },
              { key: 'completed', label: `Completed/Paid (${completedRows.length})` },
              { key: 'rejected', label: `Rejected (${rejectedRows.length})` },
              { key: 'all', label: `All (${withdrawals.length})` },
            ] as { key: StatusFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`text-xs px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                statusFilter === f.key
                  ? 'bg-[#e67e22] text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:max-w-xs">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search member, email, bank, account..."
            className="pl-9 h-9 text-xs rounded-xl"
          />
        </div>
      </div>

      {/* Queue List */}
      {loading ? (
        <div className="flex items-center justify-center py-14">
          <Loader2 className="h-7 w-7 animate-spin text-[#e67e22]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-14 rounded-2xl border border-dashed border-border/70 bg-secondary/10 space-y-1.5">
          <Wallet className="h-9 w-9 mx-auto text-muted-foreground/50" />
          <p className="text-xs font-bold text-foreground">No Task Credit withdrawals in this filter</p>
          <p className="text-[11px] text-muted-foreground">
            Daily task cashout requests appear here completely separate from Syndicate payouts.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((w) => {
            const statusMeta = normalizeWithdrawalStatusMeta(w.status);
            const actionState = getTaskWithdrawalActionState(w.scheduled_payout_date);
            const isProcessing = processingId === w.id;
            const isTerminal = statusMeta.isTerminal;
            const memberName = w._profile?.display_name || w.account_name || 'Earner';
            const memberEmail = w._profile?.email || '—';
            const scheduledDateLabel = formatScheduledFridayLabel(w.scheduled_payout_date);
            const submittedAtLabel = w.created_at
              ? new Date(w.created_at).toLocaleString()
              : '—';
            const reasonMsg =
              w.rejection_reason ||
              (statusMeta.normalized === 'rejected' ? w.admin_notes || w.failure_reason : null);

            return (
              <Card
                key={w.id}
                className="border border-border/70 rounded-2xl overflow-hidden bg-card shadow-xs"
              >
                <CardContent className="p-0">
                  <div
                    className={`p-3.5 sm:p-4 text-white ${
                      statusMeta.normalized === 'completed'
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-700'
                        : statusMeta.normalized === 'rejected' || statusMeta.normalized === 'failed'
                          ? 'bg-gradient-to-r from-red-600 to-rose-700'
                          : statusMeta.normalized === 'processing'
                            ? 'bg-gradient-to-r from-cyan-600 to-blue-700'
                            : 'bg-gradient-to-r from-[#e67e22] to-orange-600'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] uppercase font-bold tracking-wider opacity-90">
                          Daily Task Credit Cashout · Manual Bank Transfer
                        </p>
                        <p className="text-2xl font-black mt-0.5 tabular-nums">
                          ₦{Number(w.amount || 0).toLocaleString()}
                        </p>
                        <p className="text-xs font-semibold opacity-95 flex items-center gap-1.5 mt-0.5">
                          <Coins className="h-3.5 w-3.5" />
                          <span>{Number(w.credits_held || 0).toLocaleString()} GGG Credits Held</span>
                        </p>
                      </div>
                      <Badge className="bg-white/25 text-white border-0 text-[10px] font-bold">
                        {statusMeta.label}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-4 space-y-3 text-xs">
                    {/* All 10 Required Audit Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 bg-secondary/35 rounded-xl p-3 border border-border/50">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                          <User className="h-3 w-3" /> Member Name
                        </span>
                        <p className="font-bold text-foreground mt-0.5 truncate">{memberName}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                          <Mail className="h-3 w-3" /> Email
                        </span>
                        <p className="font-medium text-foreground mt-0.5 truncate">{memberEmail}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1">
                          <Building2 className="h-3 w-3" /> Bank Name
                        </span>
                        <p className="font-bold text-foreground mt-0.5 truncate">{w.bank_name || '—'}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground">
                          Account Number
                        </span>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          <p className="font-mono font-bold text-foreground">
                            {w.account_number || '—'}
                          </p>
                          <CopyAccountNumberButton
                            accountNumber={w.account_number}
                            recipientLabel={w.account_name || memberName}
                            compact
                          />
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground">
                          Verified Account Name
                        </span>
                        <p className="font-bold text-foreground mt-0.5 truncate">
                          {w.account_name || '—'}
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground">
                          Scheduled Payout Date
                        </span>
                        <p className="font-bold text-[#e67e22] mt-0.5">
                          Friday {scheduledDateLabel}
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground">
                          Submission Date
                        </span>
                        <p className="text-muted-foreground mt-0.5">{submittedAtLabel}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground">
                          Withdrawal Status
                        </span>
                        <p className="font-bold text-foreground mt-0.5">{statusMeta.label}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-muted-foreground">
                          Processed At
                        </span>
                        <p className="text-muted-foreground mt-0.5">
                          {w.processed_at ? new Date(w.processed_at).toLocaleString() : 'Awaiting payout'}
                        </p>
                      </div>
                    </div>

                    {reasonMsg && (
                      <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-2.5 text-xs text-red-400 font-semibold flex items-start gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>Rejection Reason: {reasonMsg} (Credits refunded)</span>
                      </div>
                    )}

                    {/* Action Controls (Manual Payout Fri/Sat ONLY; Reject 24/7) */}
                    {!isTerminal && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          disabled={!actionState.canMarkPaid || isProcessing}
                          onClick={() => setApproveTarget(w)}
                          className={`flex-1 h-10 rounded-xl text-xs font-bold ${
                            actionState.canMarkPaid
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-muted text-muted-foreground cursor-not-allowed'
                          }`}
                        >
                          {isProcessing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                          ) : actionState.canMarkPaid ? (
                            <CheckCircle className="h-3.5 w-3.5 mr-1.5" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 mr-1.5" />
                          )}
                          {actionState.canMarkPaid
                            ? 'Mark Paid Manually'
                            : actionState.disabledLabel}
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={isProcessing}
                          onClick={() => {
                            setRejectTarget(w);
                            setRejectReason(PRESET_REJECT_REASONS[0]);
                          }}
                          className="sm:w-40 h-10 rounded-xl text-xs font-bold"
                        >
                          <XCircle className="h-3.5 w-3.5 mr-1.5" /> Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Confirm Manual Bank Payout Dialog (Friday/Saturday only) */}
      <Dialog
        open={!!approveTarget}
        onOpenChange={(open) => !open && !processingId && setApproveTarget(null)}
      >
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-emerald-500 flex items-center gap-2">
              <CheckCircle className="h-5 w-5" /> Confirm Manual Task Payout
            </DialogTitle>
            <DialogDescription className="text-xs">
              Verify that you have manually transferred the Naira payout to this earner&apos;s bank account before marking complete.
            </DialogDescription>
          </DialogHeader>

          {approveTarget && (
            <div className="rounded-xl bg-secondary/40 border border-border p-3 space-y-1.5 text-xs">
              <p className="font-black text-base text-foreground">
                ₦{Number(approveTarget.amount || 0).toLocaleString()}{' '}
                <span className="text-xs font-semibold text-muted-foreground">
                  ({Number(approveTarget.credits_held || 0).toLocaleString()} GGG credits)
                </span>
              </p>
              <p className="font-bold text-foreground">{approveTarget.account_name}</p>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="font-mono text-muted-foreground">
                  {approveTarget.bank_name} · {approveTarget.account_number}
                </p>
                <CopyAccountNumberButton
                  accountNumber={approveTarget.account_number}
                  recipientLabel={approveTarget.account_name}
                  compact
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              disabled={!!processingId}
              onClick={() => setApproveTarget(null)}
              className="h-9 rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!!processingId}
              onClick={() => void handleConfirmManualPaid()}
              className="h-9 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {processingId ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
              Confirm Paid Manually
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject & Refund Dialog (24/7) */}
      <Dialog
        open={!!rejectTarget}
        onOpenChange={(open) => !open && !processingId && setRejectTarget(null)}
      >
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-destructive flex items-center gap-2">
              <XCircle className="h-5 w-5" /> Reject Task Withdrawal
            </DialogTitle>
            <DialogDescription className="text-xs">
              {rejectTarget
                ? `${Number(rejectTarget.credits_held || 0).toLocaleString()} GGG credits will be automatically refunded back to the member's balance.`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 py-1 text-xs">
            <p className="text-[11px] font-bold uppercase text-muted-foreground">Quick Reasons</p>
            <div className="space-y-1">
              {PRESET_REJECT_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectReason(preset)}
                  className={`w-full text-left p-2 rounded-xl border text-[11px] transition cursor-pointer ${
                    rejectReason === preset
                      ? 'border-destructive bg-destructive/10 font-semibold text-destructive'
                      : 'border-border/60 bg-muted/20 hover:bg-muted/40'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase text-muted-foreground mb-1">
                Rejection Reason (Required)
              </p>
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why this withdrawal was rejected..."
                className="h-20 text-xs rounded-xl resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              disabled={!!processingId}
              onClick={() => setRejectTarget(null)}
              className="h-9 rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!!processingId || !rejectReason.trim()}
              onClick={() => void handleConfirmReject()}
              className="h-9 rounded-xl text-xs font-bold"
            >
              {processingId ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
              Reject &amp; Refund Credits
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminTaskWithdrawals;
