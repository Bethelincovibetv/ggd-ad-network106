import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock3, Wallet, Landmark, RefreshCw, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { callRpc } from "@/lib/supabaseRpc";

type WithdrawalRow = {
  id: string;
  amount: number;
  credits_held: number | null;
  status: string;
  scheduled_payout_date: string | null;
  created_at: string;
  processed_at: string | null;
};

const lagosDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

const nextPayoutDate = () => {
  const now = new Date();
  const today = lagosDate(now);
  const [year, month, day] = today.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Lagos", weekday: "short" }).format(now);
  const dayNumber: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const currentDay = dayNumber[weekday] ?? 0;
  const offset = currentDay <= 5 ? 5 - currentDay : 0;
  utcDate.setUTCDate(utcDate.getUTCDate() + offset);
  return utcDate.toISOString().slice(0, 10);
};

const formatDate = (value: string | null) => {
  if (!value) return "Awaiting schedule";
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric",
  }).format(new Date(value + "T12:00:00+01:00"));
};

const statusLabel = (status: string) => {
  if (["completed", "paid", "success"].includes(status)) return "Paid";
  if (["processing", "approved"].includes(status)) return "Processing";
  if (["rejected", "failed", "cancelled"].includes(status)) return status === "rejected" ? "Rejected" : "Failed";
  return "Pending";
};

interface Props {
  credits: number;
  exchangeRate: number;
  onCreditsUpdate: (credits: number) => void;
}

const TaskCreditWithdrawal: React.FC<Props> = ({ credits, exchangeRate, onCreditsUpdate }) => {
  const [loginBonus, setLoginBonus] = useState(0);
  const [hasLinkedBank, setHasLinkedBank] = useState(false);
  const [history, setHistory] = useState<WithdrawalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const eligibleCredits = Math.max(0, Number(credits || 0) - loginBonus);
  const estimatedNaira = eligibleCredits * (Number(exchangeRate) || 100);
  const payoutDate = useMemo(() => nextPayoutDate(), []);
  const daysUntilPayout = useMemo(() => {
    const today = lagosDate(new Date());
    const start = new Date(today + "T00:00:00Z").getTime();
    const target = new Date(payoutDate + "T00:00:00Z").getTime();
    return Math.max(0, Math.round((target - start) / 86400000));
  }, [payoutDate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [profileRes, syndicateRes, promoterRes, historyRes] = await Promise.all([
        supabase.from("profiles").select("login_bonus_credits").eq("user_id", user.id).maybeSingle(),
        (supabase.from as any)("syndicate_profiles").select("bank_name, account_number, account_name").eq("user_id", user.id).maybeSingle(),
        (supabase.from as any)("promoter_profiles").select("bank_name, account_number, account_name").eq("user_id", user.id).maybeSingle(),
        (supabase.from as any)("withdrawal_requests")
          .select("id, amount, credits_held, status, scheduled_payout_date, created_at, processed_at")
          .eq("user_id", user.id).eq("withdrawal_source", "task_credits")
          .order("created_at", { ascending: false }).limit(8),
      ]);

      setLoginBonus(Number(profileRes.data?.login_bonus_credits || 0));
      const linked = [syndicateRes.data, promoterRes.data].some((bank: any) =>
        !!bank?.bank_name && !!bank?.account_number && !!bank?.account_name
      );
      setHasLinkedBank(linked);
      setHistory((historyRes.data || []) as WithdrawalRow[]);
    } catch (error: any) {
      toast.error(error.message || "Could not load withdrawal information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const requestWithdrawal = async () => {
    if (submitting || eligibleCredits <= 0) return;
    setSubmitting(true);
    try {
      const { data, error } = await callRpc<any>("request_task_credit_withdrawal", {});
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Withdrawal request could not be submitted.");
      if (typeof data.new_credits === "number") onCreditsUpdate(data.new_credits);
      toast.success("Withdrawal request submitted. It is queued for manual payout.");
      await loadData();
    } catch (error: any) {
      toast.error(error.message || "Withdrawal request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="overflow-hidden border-orange-500/25 bg-gradient-to-br from-card via-card to-orange-500/[0.06]">
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-orange-500">
              <Wallet className="h-4 w-4" />
              <p className="text-[11px] font-bold uppercase tracking-wider">GGG Credits Withdrawal</p>
            </div>
            <h3 className="mt-1 text-lg font-black">Withdraw your eligible earnings</h3>
            <p className="mt-1 text-xs text-muted-foreground">Withdrawal requests remain open every day. Payouts are handled manually on Fridays and Saturdays.</p>
          </div>
          <Badge variant="outline" className="border-emerald-500/40 text-emerald-600">Manual payouts</Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-border bg-background/70 p-3">
            <p className="text-[10px] font-semibold uppercase text-muted-foreground">Eligible GGG Credits</p>
            <p className="mt-1 text-2xl font-black tabular-nums">{eligibleCredits.toLocaleString()}</p>
            <p className="text-[11px] text-muted-foreground">Login bonus credits are excluded</p>
          </div>
          <div className="rounded-xl border border-border bg-background/70 p-3">
            <p className="text-[10px] font-semibold uppercase text-muted-foreground">Estimated withdrawal value</p>
            <p className="mt-1 text-2xl font-black tabular-nums">₦{estimatedNaira.toLocaleString("en-NG", { maximumFractionDigits: 2 })}</p>
            <p className="text-[11px] text-muted-foreground">Using the current platform exchange rate</p>
          </div>
        </div>

        <div className="rounded-xl border border-orange-500/25 bg-orange-500/[0.06] p-3 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-orange-500" />
            <p className="text-xs font-bold">Weekly payout schedule</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-background/80 p-2.5">
              <p className="text-[10px] text-muted-foreground">Friday</p>
              <p className="text-sm font-bold">Payout processing</p>
            </div>
            <div className="rounded-lg bg-background/80 p-2.5">
              <p className="text-[10px] text-muted-foreground">Saturday</p>
              <p className="text-sm font-bold">Payout processing</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Next scheduled payout date</span>
            <strong>{formatDate(payoutDate)}</strong>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Payout date countdown</span>
            <strong>{daysUntilPayout === 0 ? "Scheduled for today" : `In ${daysUntilPayout} day${daysUntilPayout === 1 ? "" : "s"}`}</strong>
          </div>
          <p className="text-[10px] text-muted-foreground">All dates and payout days follow Nigeria time (Africa/Lagos). Your request can be submitted on any day.</p>
        </div>

        {!hasLinkedBank && !loading && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>No complete bank account is linked to this profile yet. Link your bank details in your existing account setup before requesting a payout.</span>
          </div>
        )}

        <Button className="w-full h-11 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 font-bold text-white hover:opacity-90"
          disabled={loading || submitting || !hasLinkedBank || eligibleCredits <= 0}
          onClick={requestWithdrawal}>
          {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Landmark className="mr-2 h-4 w-4" />}
          {submitting ? "Submitting request..." : `Request full eligible balance · ₦${estimatedNaira.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`}
        </Button>
        <p className="text-[10px] text-muted-foreground text-center">The full eligible balance is held when you submit. A new request can be made after the current request is settled.</p>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold">Recent withdrawal requests</h4>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[10px]" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw className={`mr-1 h-3 w-3 ${loading ? "animate-spin" : ""}`} />Refresh
            </Button>
          </div>
          {history.length === 0 ? (
            <p className="rounded-lg bg-muted/40 p-3 text-center text-[11px] text-muted-foreground">No GGG Credits withdrawal requests yet.</p>
          ) : history.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 p-3">
              <div>
                <p className="text-sm font-bold">₦{Number(item.amount || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 })}</p>
                <p className="text-[10px] text-muted-foreground">{Number(item.credits_held || 0).toLocaleString()} GGG · Requested {formatDate(item.created_at.slice(0, 10))}</p>
                <p className="text-[10px] text-muted-foreground">Scheduled payout: {formatDate(item.scheduled_payout_date)}</p>
              </div>
              <Badge variant="outline" className={
                ["completed", "paid", "success"].includes(item.status) ? "border-emerald-500/40 text-emerald-600" :
                ["rejected", "failed", "cancelled"].includes(item.status) ? "border-red-500/40 text-red-600" :
                "border-amber-500/40 text-amber-600"
              }>
                {["completed", "paid", "success"].includes(item.status) && <CheckCircle2 className="mr-1 h-3 w-3" />}
                {statusLabel(item.status)}
              </Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default TaskCreditWithdrawal;
