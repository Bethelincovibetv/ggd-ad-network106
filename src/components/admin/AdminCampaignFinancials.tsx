import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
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
  Banknote,
  CheckCircle2,
  Coins,
  DollarSign,
  Loader2,
  PieChart,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { callRpc } from '@/lib/supabaseRpc';
import {
  CampaignAllocationRecord,
  CampaignRewardLedgerRecord,
  calculateRevenueSplit,
  computeAllocationMetrics,
  summarizeCampaignFinancials,
} from '@/lib/campaignFinancials';

interface ProfileLite {
  user_id: string;
  display_name?: string | null;
  email?: string | null;
}

export const AdminCampaignFinancials: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [allocations, setAllocations] = useState<CampaignAllocationRecord[]>([]);
  const [ledger, setLedger] = useState<CampaignRewardLedgerRecord[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileLite>>({});
  const [tasksMap, setTasksMap] = useState<Record<string, { id: string; title: string; financial_allocation_id?: string | null }>>({});
  const [userList, setUserList] = useState<ProfileLite[]>([]);

  const [userPoolPct, setUserPoolPct] = useState<number>(80);
  const [adminPct, setAdminPct] = useState<number>(20);
  const [exchangeRate, setExchangeRate] = useState<number>(0.48);
  const [savingSplit, setSavingSplit] = useState(false);

  // Record confirmed funding modal
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [recordingFunding, setRecordingFunding] = useState(false);
  const [fundingForm, setFundingForm] = useState({
    funding_source: 'paystack',
    campaign_reference: '',
    external_reference: '',
    funded_by: '',
    gross_amount_naira: '',
  });

  // Ledger filter & reversal modal
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState<'all' | 'approved' | 'pending' | 'rejected' | 'reversed'>('all');
  const [selectedAllocationId, setSelectedAllocationId] = useState<string>('all');
  const [reversingReward, setReversingReward] = useState<CampaignRewardLedgerRecord | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversingBusy, setReversingBusy] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [allocRes, ledgerRes, settingsRes, profilesRes, tasksRes] = await Promise.all([
        (supabase.from as any)('campaign_financial_allocations')
          .select('*')
          .order('created_at', { ascending: false }),
        (supabase.from as any)('campaign_reward_ledger')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300),
        supabase
          .from('app_settings')
          .select('key, value')
          .in('key', ['revenue_share_user_pool_pct', 'revenue_share_admin_pct', 'credit_exchange_rate']),
        supabase.from('profiles').select('user_id, display_name, email').limit(300),
        supabase.from('tasks').select('id, title, financial_allocation_id').limit(300),
      ]);

      if (allocRes.error) throw allocRes.error;
      if (ledgerRes.error) throw ledgerRes.error;

      setAllocations((allocRes.data || []) as CampaignAllocationRecord[]);
      setLedger((ledgerRes.data || []) as CampaignRewardLedgerRecord[]);

      const pMap: Record<string, ProfileLite> = {};
      ((profilesRes.data || []) as ProfileLite[]).forEach((p) => {
        pMap[p.user_id] = p;
      });
      setProfiles(pMap);
      setUserList((profilesRes.data || []) as ProfileLite[]);

      const tMap: Record<string, any> = {};
      ((tasksRes.data || []) as any[]).forEach((t) => {
        tMap[t.id] = t;
      });
      setTasksMap(tMap);

      (settingsRes.data || []).forEach((s: any) => {
        if (s.key === 'revenue_share_user_pool_pct') {
          const v = parseFloat(s.value);
          if (!Number.isNaN(v)) setUserPoolPct(v);
        } else if (s.key === 'revenue_share_admin_pct') {
          const v = parseFloat(s.value);
          if (!Number.isNaN(v)) setAdminPct(v);
        } else if (s.key === 'credit_exchange_rate') {
          const v = parseFloat(s.value);
          if (v > 0) setExchangeRate(v);
        }
      });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load campaign financial allocations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const summary = useMemo(() => summarizeCampaignFinancials(allocations, ledger), [allocations, ledger]);

  const splitPreview = useMemo(
    () => calculateRevenueSplit(Number(fundingForm.gross_amount_naira) || 1000, userPoolPct, adminPct),
    [fundingForm.gross_amount_naira, userPoolPct, adminPct]
  );

  const handleSaveRevenueSplit = async () => {
    const check = calculateRevenueSplit(1000, userPoolPct, adminPct);
    if (!check.valid) {
      toast.error(check.error || 'Split must total 100%');
      return;
    }
    setSavingSplit(true);
    try {
      const { data, error } = await callRpc<any>('admin_set_revenue_share', {
        p_user_pool_pct: userPoolPct,
        p_admin_revenue_pct: adminPct,
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Failed to save revenue split');
      }
      toast.success(`Revenue share updated: ${userPoolPct}% User Pool / ${adminPct}% Goodgift Digital`);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update revenue share');
    } finally {
      setSavingSplit(false);
    }
  };

  const handleRecordFunding = async () => {
    const gross = Number(fundingForm.gross_amount_naira);
    if (!fundingForm.campaign_reference.trim() || !fundingForm.external_reference.trim() || !fundingForm.funded_by) {
      toast.error('Campaign reference, payment reference, and advertiser are required');
      return;
    }
    if (!Number.isFinite(gross) || gross <= 0) {
      toast.error('Enter a valid positive funding amount in Naira');
      return;
    }

    setRecordingFunding(true);
    try {
      const { data, error } = await callRpc<any>('admin_record_confirmed_campaign_funding', {
        p_funding_source: fundingForm.funding_source.trim(),
        p_campaign_reference: fundingForm.campaign_reference.trim(),
        p_external_reference: fundingForm.external_reference.trim(),
        p_funded_by: fundingForm.funded_by,
        p_gross_amount_naira: gross,
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Failed to record confirmed funding');
      }
      toast.success(
        data.idempotent_replay
          ? 'Funding allocation already recorded (idempotent match verified)'
          : `Confirmed funding recorded: ₦${Number(data.user_pool_amount_naira || 0).toLocaleString()} User Pool · ₦${Number(data.admin_revenue_amount_naira || 0).toLocaleString()} Goodgift Digital Revenue`
      );
      setShowRecordModal(false);
      setFundingForm({
        funding_source: 'paystack',
        campaign_reference: '',
        external_reference: '',
        funded_by: '',
        gross_amount_naira: '',
      });
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Could not record confirmed campaign funding');
    } finally {
      setRecordingFunding(false);
    }
  };

  const handleConfirmReverseReward = async () => {
    if (!reversingReward) return;
    if (reversalReason.trim().length < 3) {
      toast.error('Please enter a clear reversal reason (minimum 3 characters)');
      return;
    }
    setReversingBusy(true);
    try {
      const { data, error } = await callRpc<any>('admin_reverse_campaign_reward', {
        p_reward_id: reversingReward.id,
        p_reason: reversalReason.trim(),
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Reward reversal failed');
      }
      toast.success(`Reversed ${data.reversed_credits || reversingReward.credits} GGG credits from user wallet`);
      setReversingReward(null);
      setReversalReason('');
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Could not reverse reward');
    } finally {
      setReversingBusy(false);
    }
  };

  const filteredLedger = useMemo(() => {
    return ledger.filter((row) => {
      if (selectedAllocationId !== 'all' && row.allocation_id !== selectedAllocationId) return false;
      if (ledgerStatusFilter !== 'all' && row.status !== ledgerStatusFilter) return false;
      return true;
    });
  }, [ledger, selectedAllocationId, ledgerStatusFilter]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-2">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        <p className="text-xs text-muted-foreground">Loading Campaign Revenue Share & Reward Pool Ledger...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 w-full min-w-0">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900 p-4 sm:p-5 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge className="bg-white/20 text-white border-0 text-[10px] font-bold">
              0007 FINANCIAL LEDGER
            </Badge>
            <Badge className="bg-emerald-400/20 text-emerald-100 border border-emerald-300/30 text-[10px] font-bold">
              1 GGG Credit = ₦{exchangeRate}
            </Badge>
          </div>
          <h3 className="text-base sm:text-lg font-black flex items-center gap-2">
            <PieChart className="h-5 w-5 text-emerald-300" />
            Campaign Revenue Split &amp; User Reward Pool
          </h3>
          <p className="text-xs text-emerald-100/90 max-w-2xl">
            Live allocation ledger separating Advertiser Campaign Funding into the User Task Reward Pool ({userPoolPct}%) and Goodgift Digital Platform Revenue ({adminPct}%).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={loadData}
            className="h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white border-white/25 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setShowRecordModal(true)}
            className="h-9 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 text-xs font-black shadow-md"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" /> Record Confirmed Funding
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="border border-border/70 rounded-2xl">
          <CardContent className="p-3.5 space-y-1">
            <p className="text-[10px] font-bold uppercase text-muted-foreground">Total Campaign Funding</p>
            <p className="text-xl font-black text-foreground">₦{summary.totalGrossFundingNaira.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">{summary.allocationCount} confirmed allocations</p>
          </CardContent>
        </Card>

        <Card className="border border-emerald-500/30 bg-emerald-500/5 rounded-2xl">
          <CardContent className="p-3.5 space-y-1">
            <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">User Pool Allocation</p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">₦{summary.totalUserPoolNaira.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">{userPoolPct}% current split</p>
          </CardContent>
        </Card>

        <Card className="border border-indigo-500/30 bg-indigo-500/5 rounded-2xl">
          <CardContent className="p-3.5 space-y-1">
            <p className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">Goodgift Digital Revenue</p>
            <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">₦{summary.totalAdminRevenueNaira.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">{adminPct}% platform share</p>
          </CardContent>
        </Card>

        <Card className="border border-amber-500/30 bg-amber-500/5 rounded-2xl">
          <CardContent className="p-3.5 space-y-1">
            <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">Approved Rewards Spent</p>
            <p className="text-xl font-black text-amber-600 dark:text-amber-400">₦{summary.totalApprovedRewardsNaira.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">{summary.approvedCount} approved · {summary.pendingCount} pending</p>
          </CardContent>
        </Card>

        <Card className="border border-cyan-500/30 bg-cyan-500/5 rounded-2xl col-span-2 lg:col-span-1">
          <CardContent className="p-3.5 space-y-1">
            <p className="text-[10px] font-bold uppercase text-cyan-700 dark:text-cyan-300">Remaining Reward Pool</p>
            <p className="text-xl font-black text-cyan-600 dark:text-cyan-400">₦{summary.totalRemainingPoolNaira.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">{summary.reversedCount} reversed · {summary.rejectedCount} rejected</p>
          </CardContent>
        </Card>
      </div>

      {/* Admin Revenue Share Policy Config */}
      <Card className="border border-border/70 rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-black flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Platform Revenue-Sharing Split Configuration
          </CardTitle>
          <CardDescription className="text-xs">
            Enforced server-side via PostgreSQL trigger &amp; RPC. Both percentages must sum to exactly 100%.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 pt-2 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="flex-1 space-y-1">
            <Label className="text-xs font-bold">User Reward Pool (%)</Label>
            <Input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={userPoolPct}
              onChange={(e) => {
                const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                setUserPoolPct(v);
                setAdminPct(Math.round((100 - v) * 100) / 100);
              }}
              className="h-10 rounded-xl font-bold"
            />
          </div>
          <div className="flex-1 space-y-1">
            <Label className="text-xs font-bold">Goodgift Digital Revenue (%)</Label>
            <Input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={adminPct}
              onChange={(e) => {
                const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                setAdminPct(v);
                setUserPoolPct(Math.round((100 - v) * 100) / 100);
              }}
              className="h-10 rounded-xl font-bold"
            />
          </div>
          <Button
            onClick={handleSaveRevenueSplit}
            disabled={savingSplit || Math.round((userPoolPct + adminPct) * 100) / 100 !== 100}
            className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
          >
            {savingSplit ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <CheckCircle2 className="h-4 w-4 mr-1.5" />}
            Save Revenue Split
          </Button>
        </CardContent>
      </Card>

      {/* Campaign Financial Allocations Table */}
      <Card className="border border-border/70 rounded-2xl overflow-hidden">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-black flex items-center gap-2">
            <Banknote className="h-4 w-4 text-emerald-600" />
            Confirmed Campaign Allocations ({allocations.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Click an allocation row to filter the reward ledger below.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {allocations.length === 0 ? (
            <div className="text-center py-10 px-4 text-xs text-muted-foreground">
              No confirmed campaign financial allocations recorded yet. Use &ldquo;Record Confirmed Funding&rdquo; above after verifying a campaign deposit.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/50 border-y border-border text-[10px] uppercase font-bold text-muted-foreground">
                    <th className="py-2.5 px-3">Campaign Ref</th>
                    <th className="py-2.5 px-3">Advertiser</th>
                    <th className="py-2.5 px-3">Gross (₦)</th>
                    <th className="py-2.5 px-3">User Pool</th>
                    <th className="py-2.5 px-3">Goodgift Digital</th>
                    <th className="py-2.5 px-3">Approved / Remaining</th>
                    <th className="py-2.5 px-3">Payment Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {allocations.map((alloc) => {
                    const metrics = computeAllocationMetrics(alloc, ledger);
                    const adv = profiles[alloc.funded_by];
                    const isSelected = selectedAllocationId === alloc.id;
                    return (
                      <tr
                        key={alloc.id}
                        onClick={() => setSelectedAllocationId(isSelected ? 'all' : alloc.id)}
                        className={`cursor-pointer transition-colors ${isSelected ? 'bg-emerald-500/10' : 'hover:bg-muted/30'}`}
                      >
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-foreground">{alloc.campaign_reference}</p>
                          <p className="text-[10px] text-muted-foreground uppercase">{alloc.funding_source}</p>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-foreground">{adv?.display_name || 'Advertiser'}</p>
                          <p className="text-[10px] text-muted-foreground">{adv?.email || alloc.funded_by.slice(0, 8)}</p>
                        </td>
                        <td className="py-2.5 px-3 font-black">₦{metrics.grossAmountNaira.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-emerald-600 font-bold">
                          ₦{metrics.userPoolAmountNaira.toLocaleString()} ({alloc.user_pool_percentage}%)
                        </td>
                        <td className="py-2.5 px-3 text-indigo-600 font-bold">
                          ₦{metrics.adminRevenueAmountNaira.toLocaleString()} ({alloc.admin_revenue_percentage}%)
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-foreground">
                            ₦{metrics.approvedRewardsNaira.toLocaleString()} spent
                          </p>
                          <p className="text-[10px] text-cyan-600 font-semibold">
                            ₦{metrics.remainingPoolNaira.toLocaleString()} left ({metrics.utilizationPct}%)
                          </p>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-muted-foreground">
                          {alloc.external_reference}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Reward Ledger & Reversal Controls */}
      <Card className="border border-border/70 rounded-2xl overflow-hidden">
        <CardHeader className="pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Coins className="h-4 w-4 text-amber-500" />
              Campaign Reward Ledger ({filteredLedger.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Every task proof reward and credit payout drawn from an allocation pool is auditable and reversible with an admin reason.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'approved', 'pending', 'rejected', 'reversed'] as const).map((status) => (
              <Button
                key={status}
                size="sm"
                variant={ledgerStatusFilter === status ? 'default' : 'outline'}
                onClick={() => setLedgerStatusFilter(status)}
                className="h-8 rounded-lg text-[11px] font-bold capitalize"
              >
                {status}
              </Button>
            ))}
            {selectedAllocationId !== 'all' && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedAllocationId('all')}
                className="h-8 rounded-lg text-[11px] font-bold text-emerald-600"
              >
                Clear Allocation Filter
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredLedger.length === 0 ? (
            <div className="text-center py-10 px-4 text-xs text-muted-foreground">
              No reward ledger entries match this filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/50 border-y border-border text-[10px] uppercase font-bold text-muted-foreground">
                    <th className="py-2.5 px-3">Earner</th>
                    <th className="py-2.5 px-3">Task</th>
                    <th className="py-2.5 px-3">Credits</th>
                    <th className="py-2.5 px-3">Ref Value (₦)</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Date / Note</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredLedger.map((entry) => {
                    const user = profiles[entry.user_id];
                    const task = tasksMap[entry.task_id];
                    return (
                      <tr key={entry.id} className="hover:bg-muted/25">
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-foreground">{user?.display_name || 'Earner'}</p>
                          <p className="text-[10px] text-muted-foreground">{user?.email || entry.user_id.slice(0, 8)}</p>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-foreground">{task?.title || entry.task_id.slice(0, 8)}</p>
                          <p className="text-[10px] font-mono text-muted-foreground">{entry.idempotency_key}</p>
                        </td>
                        <td className="py-2.5 px-3 font-black text-amber-600">
                          {entry.credits.toLocaleString()} GGG
                        </td>
                        <td className="py-2.5 px-3 font-bold">
                          ₦{Number(entry.naira_value || 0).toLocaleString()}
                          <span className="block text-[10px] text-muted-foreground">@ ₦{entry.naira_per_credit}/cr</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge
                            className={`text-[10px] font-bold border-0 capitalize ${
                              entry.status === 'approved'
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : entry.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : entry.status === 'reversed'
                                ? 'bg-purple-500/20 text-purple-700 dark:text-purple-300'
                                : 'bg-red-500/20 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {entry.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-muted-foreground">
                          <p>{new Date(entry.created_at).toLocaleString()}</p>
                          {entry.reversal_reason && (
                            <p className="text-purple-600 dark:text-purple-300 font-semibold mt-0.5">
                              Reversed: {entry.reversal_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {entry.status === 'approved' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setReversingReward(entry);
                                setReversalReason('');
                              }}
                              className="h-8 text-[11px] font-bold rounded-lg text-destructive border-destructive/30 hover:bg-destructive/10"
                            >
                              <RotateCcw className="h-3 w-3 mr-1" /> Reverse
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Record Confirmed Campaign Funding Dialog */}
      <Dialog open={showRecordModal} onOpenChange={setShowRecordModal}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-emerald-600" />
              Record Confirmed Campaign Funding
            </DialogTitle>
            <DialogDescription className="text-xs">
              Split a verified campaign deposit into {userPoolPct}% User Pool and {adminPct}% Goodgift Digital revenue idempotently.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Funding Source</Label>
                <select
                  value={fundingForm.funding_source}
                  onChange={(e) => setFundingForm((p) => ({ ...p, funding_source: e.target.value }))}
                  className="w-full h-10 rounded-xl border border-input bg-background px-3 text-xs font-bold"
                >
                  <option value="paystack">Paystack</option>
                  <option value="task_wallet">Task Wallet</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="manual_admin">Manual Admin Verified</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Gross Amount (₦)</Label>
                <Input
                  type="number"
                  min={1}
                  placeholder="e.g. 50000"
                  value={fundingForm.gross_amount_naira}
                  onChange={(e) => setFundingForm((p) => ({ ...p, gross_amount_naira: e.target.value }))}
                  className="h-10 rounded-xl text-xs font-bold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">Campaign Reference / Title ID</Label>
              <Input
                placeholder="e.g. CAMP-2026-001"
                value={fundingForm.campaign_reference}
                onChange={(e) => setFundingForm((p) => ({ ...p, campaign_reference: e.target.value }))}
                className="h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">Payment / External Reference (Idempotency Key)</Label>
              <Input
                placeholder="e.g. PSK_ref_123456"
                value={fundingForm.external_reference}
                onChange={(e) => setFundingForm((p) => ({ ...p, external_reference: e.target.value }))}
                className="h-10 rounded-xl text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">Funded By (Advertiser Account)</Label>
              <select
                value={fundingForm.funded_by}
                onChange={(e) => setFundingForm((p) => ({ ...p, funded_by: e.target.value }))}
                className="w-full h-10 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
              >
                <option value="">-- Select Advertiser --</option>
                {userList.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.display_name || u.email || u.user_id} ({u.email || u.user_id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </div>

            {Number(fundingForm.gross_amount_naira) > 0 && splitPreview.valid && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs space-y-1">
                <p className="font-bold text-emerald-700 dark:text-emerald-300">Automatic Split Preview</p>
                <div className="flex justify-between">
                  <span>User Reward Pool ({splitPreview.userPoolPct}%):</span>
                  <span className="font-black">₦{splitPreview.userPoolAmountNaira.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Goodgift Digital Revenue ({splitPreview.adminRevenuePct}%):</span>
                  <span className="font-black">₦{splitPreview.adminRevenueAmountNaira.toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setShowRecordModal(false)} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={recordingFunding}
              onClick={handleRecordFunding}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              {recordingFunding && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
              Confirm &amp; Record Funding
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reverse Reward Confirmation Dialog */}
      <Dialog open={!!reversingReward} onOpenChange={(open) => { if (!open) setReversingReward(null); }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-destructive flex items-center gap-2">
              <RotateCcw className="h-4 w-4" /> Reverse Campaign Reward
            </DialogTitle>
            <DialogDescription className="text-xs">
              Reversing deducts {reversingReward?.credits} GGG credits from the earner&apos;s balance if sufficient balance remains and logs an immutable reversal audit record.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label className="text-xs font-bold">Mandatory Reversal Reason</Label>
            <Textarea
              rows={3}
              placeholder="Explain why this approved reward is being reversed..."
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              className="text-xs rounded-xl resize-none"
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setReversingReward(null)} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={reversingBusy || reversalReason.trim().length < 3}
              onClick={handleConfirmReverseReward}
              className="rounded-xl text-xs font-bold"
            >
              {reversingBusy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
              Confirm Reversal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminCampaignFinancials;
