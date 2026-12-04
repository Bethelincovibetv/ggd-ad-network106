import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, CircleDollarSign, Filter, Loader2, Plus, RefreshCw, RotateCcw, Save, ShieldCheck, WalletCards } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

type Allocation = {
  id: string; funding_source: string; campaign_reference: string; external_reference: string;
  funded_by: string; gross_amount_naira: number; user_pool_amount_naira: number;
  admin_revenue_amount_naira: number; user_pool_percentage: number; admin_revenue_percentage: number; created_at: string;
};
type TaskRow = { id: string; title: string; financial_allocation_id: string | null };
type Reward = {
  id: string; allocation_id: string; task_id: string; proof_submission_id: string | null;
  user_id: string; credits: number; naira_per_credit: number; naira_value: number;
  status: string; created_at: string; approved_at: string | null; reversed_at: string | null;
  reversal_reason: string | null;
};
const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value || 0));
const shortId = (value: string) => value ? `${value.slice(0, 8)}…${value.slice(-4)}` : "—";
const statusTone = (status: string) => status === "approved" ? "default" : status === "rejected" || status === "reversed" ? "destructive" : "secondary";

const AdminCampaignFinancials: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [savingShare, setSavingShare] = useState(false);
  const [recordingFunding, setRecordingFunding] = useState(false);
  const [reversing, setReversing] = useState(false);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [taskNames, setTaskNames] = useState<Record<string, string>>({});
  const [userNames, setUserNames] = useState<Record<string, string>>({});
  const [userPoolPct, setUserPoolPct] = useState("80");
  const [adminRevenuePct, setAdminRevenuePct] = useState("20");
  const [creditRate, setCreditRate] = useState(0.48);
  const [campaignFilter, setCampaignFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFundingForm, setShowFundingForm] = useState(false);
  const [fundingSource, setFundingSource] = useState("advertiser_campaign");
  const [campaignReference, setCampaignReference] = useState("");
  const [externalReference, setExternalReference] = useState("");
  const [advertiserUserId, setAdvertiserUserId] = useState("");
  const [grossAmount, setGrossAmount] = useState("");
  const [paymentVerified, setPaymentVerified] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<Reward | null>(null);
  const [reverseReason, setReverseReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, allocationsRes, rewardsRes, tasksRes] = await Promise.all([
        supabase.from("app_settings").select("key,value").in("key", ["revenue_share_user_pool_pct", "revenue_share_admin_pct", "credit_exchange_rate"]),
        (supabase.from as any)("campaign_financial_allocations").select("id,funding_source,campaign_reference,external_reference,funded_by,gross_amount_naira,user_pool_amount_naira,admin_revenue_amount_naira,user_pool_percentage,admin_revenue_percentage,created_at").order("created_at", { ascending: false }).limit(500),
        (supabase.from as any)("campaign_reward_ledger").select("id,allocation_id,task_id,proof_submission_id,user_id,credits,naira_per_credit,naira_value,status,created_at,approved_at,reversed_at,reversal_reason").order("created_at", { ascending: false }).limit(1000),
        (supabase.from as any)("tasks").select("id,title,financial_allocation_id").not("financial_allocation_id", "is", null).limit(2000),
      ]);
      if (settingsRes.error) throw settingsRes.error;
      if (allocationsRes.error) throw allocationsRes.error;
      if (rewardsRes.error) throw rewardsRes.error;
      if (tasksRes.error) throw tasksRes.error;
      const settings = Object.fromEntries((settingsRes.data || []).map((row: any) => [row.key, row.value]));
      setUserPoolPct(String(settings.revenue_share_user_pool_pct ?? "80"));
      setAdminRevenuePct(String(settings.revenue_share_admin_pct ?? "20"));
      const rate = Number(settings.credit_exchange_rate);
      setCreditRate(Number.isFinite(rate) && rate > 0 ? rate : 0.48);
      const allocationRows = (allocationsRes.data || []) as Allocation[];
      const rewardRows = (rewardsRes.data || []) as Reward[];
      const taskRows = (tasksRes.data || []) as TaskRow[];
      const taskMap = Object.fromEntries(taskRows.map((task) => [task.id, task]));
      setTaskNames(Object.fromEntries(taskRows.map((task) => [task.id, task.title || shortId(task.id)])));
      // Keep only ledger entries whose task is explicitly linked to the same funding allocation.
      setAllocations(allocationRows);
      setRewards(rewardRows.filter((reward) => taskMap[reward.task_id]?.financial_allocation_id === reward.allocation_id));
      const userIds = [...new Set(rewardRows.map((row) => row.user_id).filter(Boolean))];
      if (userIds.length) {
        const { data: profiles } = await (supabase.from as any)("profiles").select("user_id,display_name,business_name").in("user_id", userIds);
        setUserNames(Object.fromEntries((profiles || []).map((profile: any) => [profile.user_id, profile.display_name || profile.business_name || shortId(profile.user_id)])));
      } else setUserNames({});
    } catch (error: any) {
      toast.error(error?.message || "Could not load campaign financial records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const filteredAllocations = useMemo(() => allocations.filter((row) => {
    const campaignMatch = !campaignFilter || row.campaign_reference.toLowerCase().includes(campaignFilter.toLowerCase()) || row.external_reference.toLowerCase().includes(campaignFilter.toLowerCase());
    const sourceMatch = sourceFilter === "all" || row.funding_source === sourceFilter;
    const day = row.created_at.slice(0, 10);
    return campaignMatch && sourceMatch && (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
  }), [allocations, campaignFilter, sourceFilter, dateFrom, dateTo]);

  const filteredRewards = useMemo(() => {
    const allocationIds = new Set(filteredAllocations.map((row) => row.id));
    return rewards.filter((row) => allocationIds.has(row.allocation_id));
  }, [rewards, filteredAllocations]);

  const totals = useMemo(() => {
    const gross = filteredAllocations.reduce((sum, row) => sum + Number(row.gross_amount_naira || 0), 0);
    const pool = filteredAllocations.reduce((sum, row) => sum + Number(row.user_pool_amount_naira || 0), 0);
    const admin = filteredAllocations.reduce((sum, row) => sum + Number(row.admin_revenue_amount_naira || 0), 0);
    const approved = filteredRewards.filter((row) => row.status === "approved").reduce((sum, row) => sum + Number(row.naira_value || 0), 0);
    const pending = filteredRewards.filter((row) => row.status === "pending").reduce((sum, row) => sum + Number(row.naira_value || 0), 0);
    const committed = filteredRewards.filter((row) => row.status === "approved" || row.status === "pending").reduce((sum, row) => sum + Number(row.naira_value || 0), 0);
    return { gross, pool, admin, approved, pending, remaining: Math.max(0, pool - committed) };
  }, [filteredAllocations, filteredRewards]);

  const saveRevenueShare = async () => {
    const userPct = Number(userPoolPct);
    const adminPct = Number(adminRevenuePct);
    if (!Number.isFinite(userPct) || !Number.isFinite(adminPct) || userPct < 0 || adminPct < 0 || userPct + adminPct !== 100) {
      toast.error("The user reward pool and admin revenue percentages must total exactly 100%.");
      return;
    }
    setSavingShare(true);
    try {
      const { data, error } = await (supabase.rpc as any)("admin_set_revenue_share", { p_user_pool_pct: userPct, p_admin_revenue_pct: adminPct });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || "The backend rejected the revenue split.");
      toast.success("Revenue-sharing settings saved.");
      await loadData();
    } catch (error: any) {
      toast.error(error?.message || "Could not save revenue-sharing settings.");
    } finally { setSavingShare(false); }
  };

  const recordFunding = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentVerified) { toast.error("Confirm that payment has already been verified before recording funding."); return; }
    const amount = Number(grossAmount);
    if (!fundingSource.trim() || !campaignReference.trim() || !externalReference.trim() || !advertiserUserId.trim() || !Number.isFinite(amount) || amount <= 0) {
      toast.error("Complete every funding field with a valid amount.");
      return;
    }
    setRecordingFunding(true);
    try {
      const { data, error } = await (supabase.rpc as any)("admin_record_confirmed_campaign_funding", {
        p_funding_source: fundingSource.trim(),
        p_campaign_reference: campaignReference.trim(),
        p_external_reference: externalReference.trim(),
        p_funded_by: advertiserUserId.trim(),
        p_gross_amount_naira: amount,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || "The backend rejected the funding record.");
      toast.success("Verified campaign funding recorded and allocated.");
      setShowFundingForm(false);
      setFundingSource("advertiser_campaign"); setCampaignReference(""); setExternalReference(""); setAdvertiserUserId(""); setGrossAmount(""); setPaymentVerified(false);
      await loadData();
    } catch (error: any) {
      toast.error(error?.message || "Could not record confirmed funding.");
    } finally { setRecordingFunding(false); }
  };

  const reverseReward = async () => {
    if (!reverseTarget || !reverseReason.trim()) { toast.error("A reversal reason is required."); return; }
    setReversing(true);
    try {
      const { data, error } = await (supabase.rpc as any)("admin_reverse_campaign_reward", { p_reward_id: reverseTarget.id, p_reason: reverseReason.trim() });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || "The backend rejected the reward reversal.");
      toast.success("Approved reward reversed.");
      setReverseTarget(null); setReverseReason("");
      await loadData();
    } catch (error: any) {
      toast.error(error?.message || "Could not reverse this reward.");
    } finally { setReversing(false); }
  };

  const sources = [...new Set(allocations.map((row) => row.funding_source).filter(Boolean))];
  const cards = [
    { label: "Gross funding", value: money(totals.gross), detail: `${filteredAllocations.length} funding records`, icon: CircleDollarSign },
    { label: "User reward allocations", value: money(totals.pool), detail: `${userPoolPct}% of confirmed gross funding`, icon: WalletCards },
    { label: "Goodgift Digital revenue", value: money(totals.admin), detail: `${adminRevenuePct}% of confirmed gross funding`, icon: ShieldCheck },
    { label: "Approved rewards", value: money(totals.approved), detail: "Approved ledger value", icon: Check },
    { label: "Pending rewards", value: money(totals.pending), detail: "Awaiting proof review", icon: CalendarDays },
    { label: "Remaining user reward pool", value: money(totals.remaining), detail: "After approved and pending rewards", icon: CircleDollarSign },
  ];

  if (loading) return <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-black text-foreground">Campaign Financials</h2><p className="text-xs text-muted-foreground mt-1">Verified funding, reward allocation and Goodgift Digital revenue reconciliation.</p></div>
        <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => void loadData()}><RefreshCw className="h-4 w-4 mr-2" />Refresh</Button><Button size="sm" className="bg-orange-600 hover:bg-orange-700 text-white" onClick={() => setShowFundingForm(true)}><Plus className="h-4 w-4 mr-2" />Record verified funding</Button></div>
      </div>

      <Card className="border-orange-500/20">
        <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-orange-500" />Revenue split settings</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label>User Reward Pool (%)</Label><Input type="number" min="0" max="100" value={userPoolPct} onChange={(e) => setUserPoolPct(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Goodgift Digital revenue (%)</Label><Input type="number" min="0" max="100" value={adminRevenuePct} onChange={(e) => setAdminRevenuePct(e.target.value)} /></div>
            <div className="rounded-xl bg-muted/50 p-3 flex flex-col justify-center"><span className="text-xs text-muted-foreground">Current GGG reference rate</span><strong className="text-lg">{money(creditRate)} per GGG</strong><span className="text-[10px] text-muted-foreground">Read from app_settings · 125 GGG = 1 ECO</span></div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">The two percentages must total 100%. The backend validates and saves both values together.</p><Button onClick={saveRevenueShare} disabled={savingShare} className="bg-orange-600 hover:bg-orange-700 text-white">{savingShare ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}Save revenue split</Button></div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {cards.map((card) => <Card key={card.label}><CardContent className="p-4"><div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">{card.label}</span><card.icon className="h-4 w-4 text-orange-500" /></div><p className="text-xl font-black mt-2 tabular-nums">{card.value}</p><p className="text-[10px] text-muted-foreground mt-1">{card.detail}</p></CardContent></Card>)}
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Filter className="h-4 w-4" />Funding filters & records</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="space-y-1"><Label>Campaign / external reference</Label><Input value={campaignFilter} onChange={(e) => setCampaignFilter(e.target.value)} placeholder="Search campaign reference" /></div>
            <div className="space-y-1"><Label>Funding source</Label><Select value={sourceFilter} onValueChange={setSourceFilter}><SelectTrigger><SelectValue placeholder="All sources" /></SelectTrigger><SelectContent><SelectItem value="all">All sources</SelectItem>{sources.map((source) => <SelectItem key={source} value={source}>{source}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label>From date</Label><Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></div>
            <div className="space-y-1"><Label>To date</Label><Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></div>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{filteredAllocations.length} matching funding records</span><Button variant="ghost" size="sm" onClick={() => { setCampaignFilter(""); setSourceFilter("all"); setDateFrom(""); setDateTo(""); }}>Clear filters</Button></div>
          <div className="space-y-2">
            {filteredAllocations.length === 0 ? <p className="text-center text-sm text-muted-foreground py-8">No campaign funding records match these filters.</p> : filteredAllocations.map((row) => <div key={row.id} className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr_1fr_1fr] gap-2 rounded-xl border border-border p-3 text-xs">
              <div><p className="font-bold text-foreground">{row.campaign_reference}</p><p className="text-muted-foreground mt-1">{row.funding_source} · {new Date(row.created_at).toLocaleDateString("en-NG")}</p><p className="text-[10px] text-muted-foreground">External: {row.external_reference}</p></div>
              <div><p className="text-muted-foreground">Gross funding</p><strong>{money(row.gross_amount_naira)}</strong></div>
              <div><p className="text-muted-foreground">User pool ({row.user_pool_percentage}%)</p><strong>{money(row.user_pool_amount_naira)}</strong></div>
              <div><p className="text-muted-foreground">GGD revenue ({row.admin_revenue_percentage}%)</p><strong>{money(row.admin_revenue_amount_naira)}</strong><p className="text-[10px] text-muted-foreground">Funded by {shortId(row.funded_by)}</p></div>
            </div>)}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm">Funded-task reward history</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <div className="text-xs text-muted-foreground">{filteredRewards.length} reward ledger entries linked to the filtered funding records.</div>
          {filteredRewards.length === 0 ? <p className="text-center text-sm text-muted-foreground py-8">No funded-task rewards found for these filters.</p> : filteredRewards.map((row) => <div key={row.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border p-3">
            <div className="min-w-0"><p className="font-semibold text-sm">{taskNames[row.task_id] || `Task ${shortId(row.task_id)}`}</p><p className="text-[11px] text-muted-foreground mt-1">User: {userNames[row.user_id] || shortId(row.user_id)} · {new Date(row.created_at).toLocaleString("en-NG")}</p><p className="text-[11px] text-muted-foreground">{row.credits.toLocaleString()} GGG · {money(row.naira_value)} reference value</p>{row.reversal_reason && <p className="text-[11px] text-destructive mt-1">Reversal: {row.reversal_reason}</p>}</div>
            <div className="flex items-center gap-2 shrink-0"><Badge variant={statusTone(row.status) as any}>{row.status}</Badge>{row.status === "approved" && <Button size="sm" variant="outline" className="text-destructive border-destructive/30" onClick={() => { setReverseTarget(row); setReverseReason(""); }}><RotateCcw className="h-3.5 w-3.5 mr-1" />Reverse</Button>}</div>
          </div>)}
        </CardContent>
      </Card>

      <Dialog open={showFundingForm} onOpenChange={setShowFundingForm}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Record confirmed campaign funding</DialogTitle><DialogDescription>Administrator reconciliation only. Use this after the advertiser's payment has already been independently verified. This does not collect payment or verify a transaction.</DialogDescription></DialogHeader>
          <form onSubmit={recordFunding} className="space-y-3">
            <div className="space-y-1"><Label>Funding source</Label><Input value={fundingSource} onChange={(e) => setFundingSource(e.target.value)} placeholder="e.g. advertiser_campaign" required /></div>
            <div className="space-y-1"><Label>Campaign reference</Label><Input value={campaignReference} onChange={(e) => setCampaignReference(e.target.value)} required /></div>
            <div className="space-y-1"><Label>External payment reference</Label><Input value={externalReference} onChange={(e) => setExternalReference(e.target.value)} required /></div>
            <div className="space-y-1"><Label>Advertiser user ID</Label><Input value={advertiserUserId} onChange={(e) => setAdvertiserUserId(e.target.value)} placeholder="Supabase user UUID" required /></div>
            <div className="space-y-1"><Label>Verified gross amount (₦)</Label><Input type="number" min="0.01" step="0.01" value={grossAmount} onChange={(e) => setGrossAmount(e.target.value)} required /></div>
            <label className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs"><input type="checkbox" checked={paymentVerified} onChange={(e) => setPaymentVerified(e.target.checked)} className="mt-0.5" /><span>I confirm this payment has already been verified outside this form. I am recording it for financial reconciliation only.</span></label>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setShowFundingForm(false)}>Cancel</Button><Button type="submit" disabled={recordingFunding || !paymentVerified} className="bg-orange-600 hover:bg-orange-700 text-white">{recordingFunding ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}Record verified funding</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reverseTarget} onOpenChange={(open) => { if (!open) { setReverseTarget(null); setReverseReason(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Reverse approved reward</DialogTitle><DialogDescription>This uses the administrator-only reversal RPC. A reason is required and the backend controls the ledger reversal.</DialogDescription></DialogHeader>
          <div className="space-y-2"><Label>Reason for reversal</Label><Textarea value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="Explain why this approved reward must be reversed…" rows={4} /></div>
          <DialogFooter><Button variant="outline" onClick={() => setReverseTarget(null)}>Cancel</Button><Button variant="destructive" onClick={reverseReward} disabled={reversing || !reverseReason.trim()}>{reversing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RotateCcw className="h-4 w-4 mr-2" />}Confirm reversal</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminCampaignFinancials;
