import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Coins,
  Eye,
  Filter,
  GitCompare,
  Info,
  Link2,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { callRpc } from '@/lib/supabaseRpc';
import { supabase } from '@/integrations/supabase/client';
import { formatTaskTargetBadge } from '@/lib/taskStateTargeting';
import { getTaskCategoryMeta } from '@/lib/taskCategories';
import { useDailyTaskConfig } from '@/hooks/useDailyTaskConfig';
import {
  computeClickBreakdown,
  computeFunnelMetrics,
  generateDataDrivenInsights,
  resolveDateRangeBounds,
  type CreatorAnalyticsOverview,
  type CreatorAnalyticsTaskRow,
  type CreatorTaskAnalyticsPayload,
  type DateRangePreset,
} from '@/lib/taskAnalytics';

interface TaskCreatorAnalyticsDashboardProps {
  createdTasks: any[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  exchangeRate: number;
  refreshSignal?: number;
}

type SeriesFilter = 'all' | 'views' | 'acceptances' | 'submissions' | 'approved' | 'link_clicks';

const DATE_PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7d' },
  { id: '30d', label: 'Last 30d' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom' },
];

function emptyOverview(tasks: any[]): CreatorAnalyticsOverview {
  const active = tasks.filter((t) => t.is_active).length;
  return {
    total_tasks: tasks.length,
    active_tasks: active,
    paused_or_closed_tasks: Math.max(0, tasks.length - active),
    total_views: 0,
    total_acceptances: 0,
    in_progress_count: 0,
    total_submissions: 0,
    approved_completions: tasks.reduce((s, t) => s + Number(t.completions_count || 0), 0),
    rejected_submissions: 0,
    pending_review: 0,
    total_credits_funded: tasks.reduce(
      (s, t) => s + Number(t.reward_credits || 0) * Math.max(1, Number(t.max_completions || 1)),
      0,
    ),
    total_credits_spent: tasks.reduce(
      (s, t) => s + Number(t.reward_credits || 0) * Number(t.completions_count || 0),
      0,
    ),
    link_clicks_total: 0,
    link_clicks_unique: 0,
  };
}

export const TaskCreatorAnalyticsDashboard: React.FC<TaskCreatorAnalyticsDashboardProps> = ({
  createdTasks,
  selectedTaskId,
  onSelectTask,
  exchangeRate,
  refreshSignal = 0,
}) => {
  const { categories: liveCategories, taskTypes: liveTaskTypes } = useDailyTaskConfig();
  const [preset, setPreset] = useState<DateRangePreset>('30d');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');
  const [seriesFilter, setSeriesFilter] = useState<SeriesFilter>('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [payload, setPayload] = useState<CreatorTaskAnalyticsPayload | null>(null);
  const [usingFallback, setUsingFallback] = useState<boolean>(false);
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');

  const bounds = useMemo(
    () => resolveDateRangeBounds(preset, customFrom, customTo),
    [preset, customFrom, customTo],
  );

  const taskIdsKey = useMemo(
    () => createdTasks.map((t) => `${t.id}:${t.is_active}:${t.completions_count}`).join(','),
    [createdTasks],
  );

  const loadAnalytics = useCallback(async () => {
    if (createdTasks.length === 0) {
      setPayload({
        overview: emptyOverview([]),
        timeseries: [],
        tasks: [],
        short_links: [],
        performers: [],
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data, error } = await callRpc<CreatorTaskAnalyticsPayload>('get_creator_task_analytics', {
      p_task_id: selectedTaskId,
      p_from: bounds.fromIso,
      p_to: bounds.toIso,
    });

    if (!error && data && data.overview) {
      setPayload(data);
      setUsingFallback(false);
      setLoading(false);
      return;
    }

    // Safe fallback from existing tables if the latest migration is not yet pushed on live DB
    try {
      const scopedTasks = selectedTaskId
        ? createdTasks.filter((t) => t.id === selectedTaskId)
        : createdTasks;
      const taskIds = scopedTasks.map((t) => t.id).filter(Boolean);
      const [{ data: proofsData }, { data: compsData }] = await Promise.all([
        taskIds.length > 0
          ? (supabase.from as any)('task_proof_submissions')
              .select('id, task_id, user_id, status, created_at')
              .in('task_id', taskIds)
          : Promise.resolve({ data: [] }),
        taskIds.length > 0
          ? supabase
              .from('task_completions')
              .select('id, task_id, user_id, created_at')
              .in('task_id', taskIds)
          : Promise.resolve({ data: [] }),
      ]);

      const inRange = (iso?: string | null) => {
        if (!iso) return true;
        const ts = new Date(iso).getTime();
        if (bounds.fromIso && ts < new Date(bounds.fromIso).getTime()) return false;
        if (bounds.toIso && ts > new Date(bounds.toIso).getTime()) return false;
        return true;
      };

      const proofs = (proofsData || []).filter((p: any) => inRange(p.created_at));
      const comps = (compsData || []).filter((c: any) => inRange(c.created_at));

      const taskRows: CreatorAnalyticsTaskRow[] = scopedTasks.map((t) => {
        const tProofs = proofs.filter((p: any) => p.task_id === t.id);
        const tComps = comps.filter((c: any) => c.task_id === t.id);
        const approvedProofs = tProofs.filter((p: any) => p.status === 'approved').length;
        const pendingProofs = tProofs.filter((p: any) => p.status === 'pending').length;
        const rejectedProofs = tProofs.filter((p: any) => p.status === 'rejected').length;
        const approved = Math.max(tComps.length, approvedProofs);
        const reward = Number(t.reward_credits || 0);
        const maxComp = t.max_completions ? Number(t.max_completions) : null;
        return {
          task_id: t.id,
          title: t.title,
          task_type: t.task_type || 'share',
          is_active: Boolean(t.is_active),
          created_at: t.created_at,
          reward_credits: reward,
          max_completions: maxComp,
          completions_count: Number(t.completions_count || 0),
          remaining_spots: maxComp !== null ? Math.max(0, maxComp - Number(t.completions_count || 0)) : null,
          target_state_scope: t.target_state_scope || 'all',
          target_states: Array.isArray(t.target_states) ? t.target_states : [],
          share_url: t.share_url || null,
          views: 0,
          acceptances: Math.max(tProofs.length, approved),
          in_progress_count: 0,
          submissions: tProofs.length,
          approved,
          rejected: rejectedProofs,
          pending_review: pendingProofs,
          credits_funded: reward * Math.max(1, maxComp || 1),
          credits_spent: reward * approved,
          has_trackable_link: Boolean(t.share_url && String(t.share_url).includes('/r/')),
          short_link_id: null,
          short_link_slug: null,
          short_link_target_url: null,
          link_clicks_total: 0,
          link_clicks_unique: 0,
          link_clicks_repeat: 0,
        };
      });

      const overview: CreatorAnalyticsOverview = {
        total_tasks: scopedTasks.length,
        active_tasks: scopedTasks.filter((t) => t.is_active).length,
        paused_or_closed_tasks: scopedTasks.filter((t) => !t.is_active).length,
        total_views: 0,
        total_acceptances: taskRows.reduce((s, r) => s + r.acceptances, 0),
        in_progress_count: 0,
        total_submissions: taskRows.reduce((s, r) => s + r.submissions, 0),
        approved_completions: taskRows.reduce((s, r) => s + r.approved, 0),
        rejected_submissions: taskRows.reduce((s, r) => s + r.rejected, 0),
        pending_review: taskRows.reduce((s, r) => s + r.pending_review, 0),
        total_credits_funded: taskRows.reduce((s, r) => s + r.credits_funded, 0),
        total_credits_spent: taskRows.reduce((s, r) => s + r.credits_spent, 0),
        link_clicks_total: 0,
        link_clicks_unique: 0,
      };

      setPayload({
        overview,
        timeseries: [],
        tasks: taskRows,
        short_links: [],
        performers: [],
      });
      setUsingFallback(true);
    } finally {
      setLoading(false);
    }
  }, [createdTasks, selectedTaskId, bounds.fromIso, bounds.toIso, taskIdsKey, refreshSignal]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const overview = payload?.overview || emptyOverview(createdTasks);
  const taskRows = payload?.tasks || [];
  const shortLinks = payload?.short_links || [];
  const timeseries = payload?.timeseries || [];

  const funnel = useMemo(
    () =>
      computeFunnelMetrics({
        views: overview.total_views,
        acceptances: overview.total_acceptances,
        submissions: overview.total_submissions,
        approved: overview.approved_completions,
      }),
    [overview],
  );

  const hasTrackableLinks = useMemo(
    () =>
      shortLinks.length > 0 ||
      taskRows.some((t) => t.has_trackable_link || t.link_clicks_total > 0),
    [shortLinks, taskRows],
  );

  const clickSummary = useMemo(
    () =>
      computeClickBreakdown({
        totalClicks: overview.link_clicks_total,
        uniqueClicks: overview.link_clicks_unique,
        views: overview.total_views,
      }),
    [overview],
  );

  const insights = useMemo(
    () => generateDataDrivenInsights(overview, taskRows),
    [overview, taskRows],
  );

  useEffect(() => {
    if (taskRows.length >= 2) {
      if (!compareAId || !taskRows.some((t) => t.task_id === compareAId)) {
        setCompareAId(taskRows[0].task_id);
      }
      if (!compareBId || !taskRows.some((t) => t.task_id === compareBId)) {
        setCompareBId(taskRows[1].task_id);
      }
    }
  }, [taskRows, compareAId, compareBId]);

  const compareTaskA = useMemo(
    () => taskRows.find((t) => t.task_id === compareAId) || null,
    [taskRows, compareAId],
  );
  const compareTaskB = useMemo(
    () => taskRows.find((t) => t.task_id === compareBId) || null,
    [taskRows, compareBId],
  );

  const rate = exchangeRate || 0.48;
  const selectedTaskTitle = useMemo(
    () => createdTasks.find((t) => t.id === selectedTaskId)?.title || null,
    [createdTasks, selectedTaskId],
  );

  if (createdTasks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <Card className="border border-border bg-card">
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-orange-400">
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span>Creator Task Analytics</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {selectedTaskTitle
                  ? `Scoped to "${selectedTaskTitle}" · ${bounds.label}`
                  : `All ${overview.total_tasks} created task${overview.total_tasks !== 1 ? 's' : ''} · ${bounds.label}`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {selectedTaskId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onSelectTask(null)}
                  className="h-8 rounded-xl text-[11px] font-semibold gap-1"
                >
                  <X className="h-3 w-3" />
                  All Tasks
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={loadAnalytics}
                disabled={loading}
                className="h-8 rounded-xl text-[11px] font-semibold"
              >
                <RefreshCw className={`h-3 w-3 mr-1 ${loading ? 'animate-spin' : ''}`} />
                Sync
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {DATE_PRESETS.map((p) => {
              const active = preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPreset(p.id)}
                  className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-orange-500 to-amber-600 text-white shadow-xs'
                      : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {preset === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                  From Date
                </label>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                  To Date
                </label>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
            </div>
          )}

          {usingFallback && (
            <p className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
              Detailed view &amp; click history RPC is waiting on the latest database migration; showing live submission and completion totals from current records.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Overview KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Card className="border border-border bg-card">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Tasks Created</span>
              <Filter className="h-3.5 w-3.5 text-orange-400 shrink-0" />
            </div>
            <p className="text-xl font-black text-foreground tabular-nums">
              {overview.total_tasks.toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {overview.active_tasks} active · {overview.paused_or_closed_tasks} paused/closed
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Task Views</span>
              <Eye className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            </div>
            <p className="text-xl font-black text-foreground tabular-nums">
              {overview.total_views.toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {overview.previous_period && overview.previous_period.views > 0
                ? `Prior period: ${overview.previous_period.views.toLocaleString()}`
                : 'Unique daily task impressions'}
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Task Acceptances</span>
              <Users className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            </div>
            <p className="text-xl font-black text-foreground tabular-nums">
              {overview.total_acceptances.toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {overview.in_progress_count} in progress · {funnel.viewToAcceptPct}% of views
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Proof Submissions</span>
              <Activity className="h-3.5 w-3.5 text-purple-400 shrink-0" />
            </div>
            <p className="text-xl font-black text-foreground tabular-nums">
              {overview.total_submissions.toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {overview.pending_review} pending review · {overview.rejected_submissions} rejected
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Approved Completions</span>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            </div>
            <p className="text-xl font-black text-emerald-400 tabular-nums">
              {overview.approved_completions.toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {funnel.submitToApprovePct}% proof approval rate
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Pending / Rejected</span>
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            </div>
            <p className="text-xl font-black text-foreground tabular-nums">
              {overview.pending_review.toLocaleString()}
              <span className="text-xs font-semibold text-muted-foreground ml-1.5">
                / {overview.rejected_submissions.toLocaleString()} rej
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground">
              {overview.pending_review > 0 ? '48h auto-approval active' : 'Queue clear'}
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardContent className="p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>GGG Credits Spent</span>
              <Coins className="h-3.5 w-3.5 text-orange-400 shrink-0" />
            </div>
            <p className="text-xl font-black text-foreground tabular-nums">
              {overview.total_credits_spent.toLocaleString()}
              <span className="text-xs font-semibold text-muted-foreground ml-1">
                / {overview.total_credits_funded.toLocaleString()}
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              ₦{(overview.total_credits_spent * rate).toLocaleString()} paid out
            </p>
          </CardContent>
        </Card>

        {hasTrackableLinks && (
          <Card className="border border-orange-500/30 bg-card">
            <CardContent className="p-3.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-orange-400 font-semibold">
                <span>Link Clicks</span>
                <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
              </div>
              <p className="text-xl font-black text-foreground tabular-nums">
                {clickSummary.totalClicks.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {clickSummary.uniqueClicks.toLocaleString()} unique · {clickSummary.repeatClicks.toLocaleString()} repeat
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Funnel + Performance Chart Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Funnel Card */}
        <Card className="lg:col-span-5 border border-border bg-card">
          <CardContent className="p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-foreground">Task Performance Funnel</h4>
                <p className="text-[11px] text-muted-foreground">
                  Views → Acceptances → Submissions → Approved
                </p>
              </div>
              <span className="text-xs font-bold text-emerald-400 tabular-nums">
                {funnel.overallCompletionPct}% view-to-paid
              </span>
            </div>

            <div className="space-y-3">
              {[
                {
                  label: '1. Task Views',
                  count: funnel.views,
                  pct: funnel.views > 0 ? 100 : 0,
                  sub: 'Non-creator human impressions',
                  barClass: 'bg-sky-500',
                },
                {
                  label: '2. Task Acceptances',
                  count: funnel.acceptances,
                  pct: funnel.views > 0 ? Math.min(100, funnel.viewToAcceptPct) : funnel.acceptances > 0 ? 100 : 0,
                  sub: `${funnel.viewToAcceptPct}% of views accepted`,
                  barClass: 'bg-amber-500',
                },
                {
                  label: '3. Proof Submissions',
                  count: funnel.submissions,
                  pct:
                    funnel.views > 0
                      ? Math.min(100, Math.round((funnel.submissions / funnel.views) * 100))
                      : funnel.acceptances > 0
                      ? Math.min(100, funnel.acceptToSubmitPct)
                      : 0,
                  sub: `${funnel.acceptToSubmitPct}% of accepted submitted proof`,
                  barClass: 'bg-orange-500',
                },
                {
                  label: '4. Approved Completions',
                  count: funnel.approved,
                  pct:
                    funnel.views > 0
                      ? Math.min(100, funnel.overallCompletionPct)
                      : funnel.submissions > 0
                      ? Math.min(100, funnel.submitToApprovePct)
                      : 0,
                  sub: `${funnel.submitToApprovePct}% of submissions approved`,
                  barClass: 'bg-emerald-500',
                },
              ].map((step) => (
                <div key={step.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-semibold text-foreground">{step.label}</span>
                    <span className="font-black text-foreground">{step.count.toLocaleString()}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${step.barClass}`}
                      style={{ width: `${Math.max(step.count > 0 ? 4 : 0, step.pct)}%` }}
                    />
                  </div>
                  <p className="text-[10.5px] text-muted-foreground tabular-nums">{step.sub}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Time-Series Chart */}
        <Card className="lg:col-span-7 border border-border bg-card">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  <TrendingUp className="h-4 w-4 text-orange-400" />
                  Activity Over Time
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Daily trend for the selected date window
                </p>
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'views', label: 'Views' },
                    { id: 'acceptances', label: 'Accepted' },
                    { id: 'submissions', label: 'Submitted' },
                    { id: 'approved', label: 'Approved' },
                    ...(hasTrackableLinks ? [{ id: 'link_clicks', label: 'Clicks' }] : []),
                  ] as { id: SeriesFilter; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSeriesFilter(item.id)}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold transition-colors ${
                      seriesFilter === item.id
                        ? 'bg-orange-500 text-white'
                        : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="h-60 flex items-center justify-center text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin mr-2 text-orange-400" />
                <span className="text-xs">Loading analytics series...</span>
              </div>
            ) : timeseries.length === 0 ? (
              <div className="h-60 rounded-xl border border-dashed border-border flex flex-col items-center justify-center text-center px-4">
                <BarChart3 className="h-7 w-7 text-muted-foreground/40 mb-2" />
                <p className="text-xs font-semibold text-foreground">No tracked timeline events in this window</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 max-w-xs">
                  Views, acceptances, submissions, approvals, and Smart Link clicks appear day-by-day here once activity occurs.
                </p>
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeseries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="ggdOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f97316" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="ggdGreenGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10, fill: '#94a3b8' }}
                      tickFormatter={(v) => String(v).slice(5)}
                    />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(15, 23, 42, 0.96)',
                        border: '1px solid rgba(148, 163, 184, 0.25)',
                        borderRadius: '12px',
                        fontSize: '11px',
                        color: '#f8fafc',
                      }}
                    />
                    {(seriesFilter === 'all' || seriesFilter === 'views') && (
                      <Area
                        type="monotone"
                        dataKey="views"
                        name="Views"
                        stroke="#38bdf8"
                        fillOpacity={0.1}
                        fill="#38bdf8"
                        strokeWidth={2}
                      />
                    )}
                    {(seriesFilter === 'all' || seriesFilter === 'acceptances') && (
                      <Area
                        type="monotone"
                        dataKey="acceptances"
                        name="Acceptances"
                        stroke="#f59e0b"
                        fillOpacity={0.12}
                        fill="#f59e0b"
                        strokeWidth={2}
                      />
                    )}
                    {(seriesFilter === 'all' || seriesFilter === 'submissions') && (
                      <Area
                        type="monotone"
                        dataKey="submissions"
                        name="Submissions"
                        stroke="#f97316"
                        fillOpacity={1}
                        fill="url(#ggdOrangeGrad)"
                        strokeWidth={2}
                      />
                    )}
                    {(seriesFilter === 'all' || seriesFilter === 'approved') && (
                      <Area
                        type="monotone"
                        dataKey="approved"
                        name="Approved"
                        stroke="#10b981"
                        fillOpacity={1}
                        fill="url(#ggdGreenGrad)"
                        strokeWidth={2}
                      />
                    )}
                    {hasTrackableLinks && (seriesFilter === 'all' || seriesFilter === 'link_clicks') && (
                      <Area
                        type="monotone"
                        dataKey="link_clicks"
                        name="Link Clicks"
                        stroke="#a855f7"
                        fillOpacity={0.1}
                        fill="#a855f7"
                        strokeWidth={2}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Website & Link Click Tracking Panel (only when trackable links exist) */}
      {hasTrackableLinks && (
        <Card className="border border-orange-500/30 bg-card">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  <Link2 className="h-4 w-4 text-orange-400" />
                  Website &amp; Smart Link Click Tracking
                </h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Bot user agents, preview opens, and your own test clicks are excluded. Link clicks are tracked separately from approved task completions.
                </p>
              </div>
              {clickSummary.ctrPct !== null && (
                <span className="text-xs font-bold text-orange-400 tabular-nums">
                  {clickSummary.ctrPct}% Click-Through Rate
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[10.5px] text-muted-foreground">Total Clicks</p>
                <p className="text-lg font-black text-foreground tabular-nums">
                  {clickSummary.totalClicks.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[10.5px] text-muted-foreground">Unique Visitors</p>
                <p className="text-lg font-black text-emerald-400 tabular-nums">
                  {clickSummary.uniqueClicks.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[10.5px] text-muted-foreground">Repeat Clicks</p>
                <p className="text-lg font-black text-amber-400 tabular-nums">
                  {clickSummary.repeatClicks.toLocaleString()}
                </p>
              </div>
            </div>

            {shortLinks.length > 0 && (
              <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                {shortLinks.map((sl) => (
                  <div
                    key={`${sl.source_type}-${sl.link_id}`}
                    className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-muted/20"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-orange-400">
                          {sl.source_type === 'short_link' ? `/r/${sl.slug}` : `/s/${sl.slug}`}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {sl.source_type === 'short_link' ? 'Smart Link' : 'Share Bridge'}
                        </span>
                      </div>
                      {sl.target_url && (
                        <p className="text-[11px] text-muted-foreground truncate">{sl.target_url}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-4 tabular-nums shrink-0">
                      <div className="text-right">
                        <p className="font-black text-foreground">{sl.clicks_total.toLocaleString()}</p>
                        <p className="text-[10px] text-muted-foreground">Total</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-emerald-400">{sl.clicks_unique.toLocaleString()}</p>
                        <p className="text-[10px] text-muted-foreground">Unique</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-amber-400">{sl.clicks_repeat.toLocaleString()}</p>
                        <p className="text-[10px] text-muted-foreground">Repeat</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Actionable Data-Driven Insights (rendered only when metrics produce real insights) */}
      {insights.length > 0 && (
        <Card className="border border-border bg-card">
          <CardContent className="p-4 space-y-2.5">
            <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-orange-400" />
              Actionable Insights
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {insights.map((ins) => (
                <div
                  key={ins.id}
                  className={`rounded-xl border p-3 flex items-start gap-2.5 ${
                    ins.tone === 'positive'
                      ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                      : ins.tone === 'warning'
                      ? 'border-amber-500/30 bg-amber-500/[0.06]'
                      : 'border-sky-500/30 bg-sky-500/[0.06]'
                  }`}
                >
                  {ins.tone === 'positive' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : ins.tone === 'warning' ? (
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground">{ins.title}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">{ins.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Side-by-Side Task Comparison (when >= 2 tasks exist) */}
      {taskRows.length >= 2 && (
        <Card className="border border-border bg-card">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  <GitCompare className="h-4 w-4 text-orange-400" />
                  Compare Two Campaigns
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Evaluate funnel conversion and link performance side by side
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Select value={compareAId} onValueChange={setCompareAId}>
                <SelectTrigger className="h-9 rounded-xl text-xs">
                  <SelectValue placeholder="Pick Task A" />
                </SelectTrigger>
                <SelectContent>
                  {taskRows.map((t) => (
                    <SelectItem key={t.task_id} value={t.task_id} className="text-xs">
                      {t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={compareBId} onValueChange={setCompareBId}>
                <SelectTrigger className="h-9 rounded-xl text-xs">
                  <SelectValue placeholder="Pick Task B" />
                </SelectTrigger>
                <SelectContent>
                  {taskRows.map((t) => (
                    <SelectItem key={t.task_id} value={t.task_id} className="text-xs">
                      {t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {compareTaskA && compareTaskB && (
              <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                {[compareTaskA, compareTaskB].map((t, idx) => {
                  const compRate =
                    t.views > 0
                      ? Math.round((t.approved / t.views) * 1000) / 10
                      : t.acceptances > 0
                      ? Math.round((t.approved / t.acceptances) * 1000) / 10
                      : 0;
                  return (
                    <div key={`${t.task_id}-${idx}`} className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
                      <p className="font-bold text-foreground line-clamp-1">{t.title}</p>
                      <div className="space-y-1 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Views</span>
                          <span className="font-bold">{t.views}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Accepted</span>
                          <span className="font-bold">{t.acceptances}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Submitted</span>
                          <span className="font-bold">{t.submissions}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Approved</span>
                          <span className="font-bold text-emerald-400">{t.approved}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Conversion</span>
                          <span className="font-bold text-orange-400">{compRate}%</span>
                        </div>
                        {t.has_trackable_link && (
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Link Clicks</span>
                            <span className="font-bold">{t.link_clicks_total} ({t.link_clicks_unique} uniq)</span>
                          </div>
                        )}
                        <div className="flex justify-between pt-1 border-t border-border/50">
                          <span className="text-muted-foreground">Credits Spent</span>
                          <span className="font-bold">{t.credits_spent.toLocaleString()} GGG</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Task-Level Breakdown Table (Desktop) & Cards (Mobile) */}
      <Card className="border border-border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-foreground">Per-Task Performance Breakdown</h4>
            <p className="text-[11px] text-muted-foreground">Tap any task to isolate its funnel, timeline, and performers</p>
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {taskRows.length} task{taskRows.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Mobile Cards */}
        <div className="divide-y divide-border md:hidden">
          {taskRows.map((row) => {
            const targetBadge = formatTaskTargetBadge(row);
            const activeSelected = selectedTaskId === row.task_id;
            const categoryMeta = getTaskCategoryMeta(row, liveCategories, liveTaskTypes);
            const CategoryIcon = categoryMeta.icon;
            return (
              <button
                key={row.task_id}
                type="button"
                onClick={() => onSelectTask(activeSelected ? null : row.task_id)}
                className={`w-full text-left p-3.5 space-y-2 transition-colors ${
                  activeSelected ? 'bg-orange-500/10' : 'hover:bg-muted/20'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${categoryMeta.badgeClassName}`}>
                      <CategoryIcon className="h-2.5 w-2.5 shrink-0" />
                      {categoryMeta.label}
                    </span>
                    <p className="text-xs font-bold text-foreground line-clamp-2">{row.title}</p>
                    <p className="text-[10.5px] text-muted-foreground mt-0.5">
                      {row.is_active ? 'Active' : 'Paused/Closed'} · {targetBadge.label}
                      {row.remaining_spots !== null ? ` · ${row.remaining_spots} spots left` : ''}
                    </p>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
                  <div className="rounded-lg bg-muted/30 p-1.5">
                    <p className="text-xs font-black text-foreground">{row.views}</p>
                    <p className="text-[9.5px] text-muted-foreground">Views</p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-1.5">
                    <p className="text-xs font-black text-amber-400">{row.acceptances}</p>
                    <p className="text-[9.5px] text-muted-foreground">Accept</p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-1.5">
                    <p className="text-xs font-black text-orange-400">{row.submissions}</p>
                    <p className="text-[9.5px] text-muted-foreground">Submit</p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-1.5">
                    <p className="text-xs font-black text-emerald-400">{row.approved}</p>
                    <p className="text-[9.5px] text-muted-foreground">Paid</p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>{row.credits_spent.toLocaleString()} GGG spent</span>
                  {row.has_trackable_link && (
                    <span className="text-orange-400 font-semibold">
                      {row.link_clicks_total} clicks ({row.link_clicks_unique} uniq)
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/30 text-[10.5px] text-muted-foreground uppercase tracking-wider">
                <th className="text-left px-4 py-2.5 font-semibold">Task</th>
                <th className="text-right px-3 py-2.5 font-semibold">Views</th>
                <th className="text-right px-3 py-2.5 font-semibold">Accepted</th>
                <th className="text-right px-3 py-2.5 font-semibold">Submitted</th>
                <th className="text-right px-3 py-2.5 font-semibold">Approved</th>
                <th className="text-right px-3 py-2.5 font-semibold">Pending</th>
                <th className="text-right px-3 py-2.5 font-semibold">Clicks</th>
                <th className="text-right px-4 py-2.5 font-semibold">Spent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {taskRows.map((row) => {
                const activeSelected = selectedTaskId === row.task_id;
                const categoryMeta = getTaskCategoryMeta(row, liveCategories, liveTaskTypes);
                const CategoryIcon = categoryMeta.icon;
                return (
                  <tr
                    key={row.task_id}
                    onClick={() => onSelectTask(activeSelected ? null : row.task_id)}
                    className={`cursor-pointer transition-colors ${
                      activeSelected ? 'bg-orange-500/10' : 'hover:bg-muted/20'
                    }`}
                  >
                    <td className="px-4 py-3 max-w-[260px]">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className={`inline-flex items-center gap-1 text-[9.5px] font-semibold px-1.5 py-0.5 rounded-md border ${categoryMeta.badgeClassName}`}>
                          <CategoryIcon className="h-2.5 w-2.5 shrink-0" />
                          {categoryMeta.label}
                        </span>
                      </div>
                      <p className="font-bold text-foreground truncate">{row.title}</p>
                      <p className="text-[10.5px] text-muted-foreground">
                        {row.is_active ? 'Active' : 'Paused/Closed'} ·{' '}
                        {row.remaining_spots !== null ? `${row.remaining_spots} left` : 'Unlimited'}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold">{row.views.toLocaleString()}</td>
                    <td className="px-3 py-3 text-right font-semibold text-amber-400">{row.acceptances.toLocaleString()}</td>
                    <td className="px-3 py-3 text-right font-semibold">{row.submissions.toLocaleString()}</td>
                    <td className="px-3 py-3 text-right font-bold text-emerald-400">{row.approved.toLocaleString()}</td>
                    <td className="px-3 py-3 text-right font-semibold text-amber-300">{row.pending_review.toLocaleString()}</td>
                    <td className="px-3 py-3 text-right font-semibold">
                      {row.has_trackable_link ? (
                        <span className="text-orange-400">
                          {row.link_clicks_total.toLocaleString()} ({row.link_clicks_unique})
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      {row.credits_spent.toLocaleString()} GGG
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

export default TaskCreatorAnalyticsDashboard;
