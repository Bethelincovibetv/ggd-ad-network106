import React, { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Edit3,
  FolderPlus,
  Layers,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CATEGORY_THEME_STYLES,
  TASK_ICON_OPTIONS,
  computeTaskCountsByTypeAndCategory,
  resolveCategoryThemeStyle,
  resolveDailyTaskIcon,
  sortCategoriesByDisplayOrder,
  sortTaskTypesByDisplayOrder,
  type DailyTaskCategoryRecord,
  type DailyTaskTypeRecord,
} from '@/lib/dailyTaskConfig';
import type { DailyTaskConfigState } from '@/hooks/useDailyTaskConfig';

interface AdminTaskSummaryItem {
  id: string;
  task_type: string | null;
  is_active: boolean | null;
  share_url?: string | null;
}

interface AdminDailyTaskTypeCategoryManagerProps {
  tasks: AdminTaskSummaryItem[];
  config: DailyTaskConfigState;
  onInspectTasks?: (filter: { categoryKey?: string; typeKey?: string }) => void;
}

export const AdminDailyTaskTypeCategoryManager: React.FC<AdminDailyTaskTypeCategoryManagerProps> = ({
  tasks,
  config,
  onInspectTasks,
}) => {
  const {
    categories,
    taskTypes,
    schemaReady,
    toggleTaskTypeEnabled,
    toggleCategoryEnabled,
    upsertCategory,
    reorderCategory,
    upsertTaskType,
  } = config;

  const [typeSearch, setTypeSearch] = useState('');
  const [typeStatusFilter, setTypeStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [typeCategoryFilter, setTypeCategoryFilter] = useState<string>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Add / Rename Category Dialog state
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategoryKey, setEditingCategoryKey] = useState<string | null>(null);
  const [categoryLabel, setCategoryLabel] = useState('');
  const [categoryShortLabel, setCategoryShortLabel] = useState('');
  const [categoryDescription, setCategoryDescription] = useState('');
  const [categoryIcon, setCategoryIcon] = useState('Layers');
  const [categoryTheme, setCategoryTheme] = useState('orange');
  const [savingCategory, setSavingCategory] = useState(false);

  // Add Task Type Dialog state
  const [typeDialogOpen, setTypeDialogOpen] = useState(false);
  const [newTypeLabel, setNewTypeLabel] = useState('');
  const [newTypeHint, setNewTypeHint] = useState('');
  const [newTypeCategoryKey, setNewTypeCategoryKey] = useState('social_promo');
  const [newTypeIcon, setNewTypeIcon] = useState('Share2');
  const [newTypeUrlLabel, setNewTypeUrlLabel] = useState('Destination link');
  const [newTypeIsYoutube, setNewTypeIsYoutube] = useState(false);
  const [newTypeIsTimed, setNewTypeIsTimed] = useState(false);
  const [savingType, setSavingType] = useState(false);

  const orderedCategories = useMemo(
    () => sortCategoriesByDisplayOrder(categories),
    [categories],
  );

  const orderedTypes = useMemo(
    () => sortTaskTypesByDisplayOrder(taskTypes),
    [taskTypes],
  );

  const counts = useMemo(
    () => computeTaskCountsByTypeAndCategory(tasks, orderedTypes, orderedCategories),
    [tasks, orderedTypes, orderedCategories],
  );

  const categoryByKey = useMemo(
    () => new Map(orderedCategories.map((c) => [c.key, c])),
    [orderedCategories],
  );

  const enabledTypesCount = orderedTypes.filter((t) => {
    const cat = categoryByKey.get(t.category_key);
    return t.is_enabled && (cat ? cat.is_enabled : true);
  }).length;
  const disabledTypesCount = orderedTypes.length - enabledTypesCount;
  const enabledCategoriesCount = orderedCategories.filter((c) => c.is_enabled).length;

  const filteredTypes = useMemo(() => {
    const q = typeSearch.trim().toLowerCase();
    return orderedTypes.filter((t) => {
      const cat = categoryByKey.get(t.category_key);
      const effectivelyEnabled = t.is_enabled && (cat ? cat.is_enabled : true);
      if (typeStatusFilter === 'enabled' && !effectivelyEnabled) return false;
      if (typeStatusFilter === 'disabled' && effectivelyEnabled) return false;
      if (typeCategoryFilter !== 'all' && t.category_key !== typeCategoryFilter) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.key.toLowerCase().includes(q) ||
        (t.hint && t.hint.toLowerCase().includes(q)) ||
        (cat?.label && cat.label.toLowerCase().includes(q))
      );
    });
  }, [orderedTypes, categoryByKey, typeStatusFilter, typeCategoryFilter, typeSearch]);

  const handleToggleType = async (typeRec: DailyTaskTypeRecord, nextEnabled: boolean) => {
    setBusyKey(`type:${typeRec.key}`);
    try {
      const res = await toggleTaskTypeEnabled(typeRec.key, nextEnabled);
      if (!res.ok) {
        toast.error(res.error || 'Could not update task type');
        return;
      }
      toast.success(
        nextEnabled
          ? `"${typeRec.label}" enabled. Available for new Daily Tasks.`
          : `"${typeRec.label}" disabled. New creation blocked; existing tasks preserved.`,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleReassignTypeCategory = async (typeRec: DailyTaskTypeRecord, nextCategoryKey: string) => {
    if (typeRec.category_key === nextCategoryKey) return;
    setBusyKey(`type-cat:${typeRec.key}`);
    try {
      const res = await upsertTaskType({
        key: typeRec.key,
        label: typeRec.label,
        hint: typeRec.hint,
        category_key: nextCategoryKey,
      });
      if (!res.ok) {
        toast.error(res.error || 'Could not move task type');
        return;
      }
      const nextCatLabel = categoryByKey.get(nextCategoryKey)?.label || nextCategoryKey;
      toast.success(`"${typeRec.label}" moved to "${nextCatLabel}".`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCategory = async (catRec: DailyTaskCategoryRecord, nextEnabled: boolean) => {
    setBusyKey(`cat:${catRec.key}`);
    try {
      const res = await toggleCategoryEnabled(catRec.key, nextEnabled);
      if (!res.ok) {
        toast.error(res.error || 'Could not update category');
        return;
      }
      toast.success(
        nextEnabled
          ? `Category "${catRec.label}" enabled.`
          : `Category "${catRec.label}" disabled. Hidden from discovery filters; existing tasks preserved.`,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleReorderCategory = async (catRec: DailyTaskCategoryRecord, direction: 'up' | 'down') => {
    setBusyKey(`reorder:${catRec.key}`);
    try {
      const res = await reorderCategory(catRec.key, direction);
      if (!res.ok) {
        toast.error(res.error || 'Could not reorder categories');
      } else {
        toast.success(`Updated display order for "${catRec.label}".`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const openAddCategoryDialog = () => {
    setEditingCategoryKey(null);
    setCategoryLabel('');
    setCategoryShortLabel('');
    setCategoryDescription('');
    setCategoryIcon('Layers');
    setCategoryTheme('orange');
    setCategoryDialogOpen(true);
  };

  const openEditCategoryDialog = (cat: DailyTaskCategoryRecord) => {
    setEditingCategoryKey(cat.key);
    setCategoryLabel(cat.label);
    setCategoryShortLabel(cat.short_label);
    setCategoryDescription(cat.description || '');
    setCategoryIcon(cat.icon_name || 'Layers');
    setCategoryTheme(cat.color_theme || 'orange');
    setCategoryDialogOpen(true);
  };

  const handleSaveCategory = async () => {
    setSavingCategory(true);
    try {
      const res = await upsertCategory({
        key: editingCategoryKey,
        label: categoryLabel,
        short_label: categoryShortLabel || categoryLabel,
        description: categoryDescription,
        icon_name: categoryIcon,
        color_theme: categoryTheme,
      });
      if (!res.ok) {
        toast.error(res.error || 'Failed to save category');
        return;
      }
      toast.success(
        editingCategoryKey
          ? `Category renamed to "${categoryLabel.trim()}". Existing task relationships preserved.`
          : `Category "${categoryLabel.trim()}" added.`,
      );
      setCategoryDialogOpen(false);
    } finally {
      setSavingCategory(false);
    }
  };

  const openAddTypeDialog = () => {
    setNewTypeLabel('');
    setNewTypeHint('');
    setNewTypeCategoryKey(orderedCategories[0]?.key || 'social_promo');
    setNewTypeIcon('Share2');
    setNewTypeUrlLabel('Destination link');
    setNewTypeIsYoutube(false);
    setNewTypeIsTimed(false);
    setTypeDialogOpen(true);
  };

  const handleSaveNewType = async () => {
    setSavingType(true);
    try {
      const res = await upsertTaskType({
        label: newTypeLabel,
        hint: newTypeHint,
        category_key: newTypeCategoryKey,
        icon_name: newTypeIcon,
        url_label: newTypeUrlLabel,
        is_youtube: newTypeIsYoutube,
        is_timed: newTypeIsTimed,
        is_enabled: true,
        show_in_creator: true,
      });
      if (!res.ok) {
        toast.error(res.error || 'Failed to add task type');
        return;
      }
      toast.success(`Task type "${newTypeLabel.trim()}" added.`);
      setTypeDialogOpen(false);
    } finally {
      setSavingType(false);
    }
  };

  return (
    <div className="space-y-5">
      {!schemaReady && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs">
          <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold text-amber-700 dark:text-amber-300">
              Database Migration Required for Live Persistence
            </p>
            <p className="text-muted-foreground">
              The new Daily Task types &amp; categories schema (<code className="font-mono">20261210000000_admin_daily_task_types_categories.sql</code>) has not been applied to your Supabase instance yet. Defaults are displayed below; apply the migration to persist changes and enforce backend validation.
            </p>
          </div>
        </div>
      )}

      {/* Summary & Safeguard Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Card className="border-border/60 bg-card">
          <CardContent className="p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Task Types</p>
            <p className="text-xl font-black text-foreground mt-0.5">{orderedTypes.length}</p>
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
              {enabledTypesCount} enabled
            </p>
          </CardContent>
        </Card>
        <Card className="border-border/60 bg-card">
          <CardContent className="p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Disabled Types</p>
            <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{disabledTypesCount}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Blocked on creation</p>
          </CardContent>
        </Card>
        <Card className="border-border/60 bg-card">
          <CardContent className="p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Categories</p>
            <p className="text-xl font-black text-foreground mt-0.5">{orderedCategories.length}</p>
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
              {enabledCategoriesCount} active in filters
            </p>
          </CardContent>
        </Card>
        <Card className="border-border/60 bg-card">
          <CardContent className="p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Existing Tasks</p>
            <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-0.5">{tasks.length}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Always preserved</p>
          </CardContent>
        </Card>
      </div>

      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
        <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p className="text-muted-foreground leading-relaxed">
          <strong className="text-foreground">Existing tasks are safe:</strong> Disabling a Daily Task type or category blocks new task creation via backend database validation and hides it from user creation &amp; discovery filters without deleting, cancelling, or altering existing tasks, proofs, acceptances, or reward records.
        </p>
      </div>

      {/* SECTION 1: DAILY TASK TYPES MANAGEMENT */}
      <Card className="border-border/70 rounded-2xl overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/50 pb-3">
            <div>
              <h3 className="text-sm sm:text-base font-black text-foreground flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Daily Task Types
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Enable or disable individual peer-to-peer Daily Task types and inspect task volume per type.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={openAddTypeDialog}
              className="h-8 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add Task Type
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={typeSearch}
                onChange={(e) => setTypeSearch(e.target.value)}
                placeholder="Search task types by name, key, or category..."
                className="h-9 pl-9 text-xs rounded-xl bg-muted/20"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-secondary/50 p-0.5 rounded-xl text-[11px]">
                {(['all', 'enabled', 'disabled'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTypeStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg font-bold capitalize transition ${
                      typeStatusFilter === st
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={typeCategoryFilter}
                onChange={(e) => setTypeCategoryFilter(e.target.value)}
                aria-label="Filter task types by category"
                className="h-8 rounded-xl border border-input bg-background px-2.5 text-xs font-semibold"
              >
                <option value="all">All Categories</option>
                {orderedCategories.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-border/50 rounded-xl border border-border/60 overflow-hidden bg-card">
            {filteredTypes.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No Daily Task types match your current filter.
              </div>
            ) : (
              filteredTypes.map((typeRec) => {
                const Icon = resolveDailyTaskIcon(typeRec.icon_name);
                const parentCat = categoryByKey.get(typeRec.category_key);
                const parentTheme = resolveCategoryThemeStyle(parentCat?.color_theme);
                const stats = counts.byType[typeRec.key] || { total: 0, active: 0, paused: 0 };
                const isCatDisabled = parentCat ? !parentCat.is_enabled : false;
                const effectivelyEnabled = typeRec.is_enabled && !isCatDisabled;
                const isBusy = busyKey === `type:${typeRec.key}` || busyKey === `type-cat:${typeRec.key}`;

                return (
                  <div
                    key={typeRec.key}
                    className={`p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      effectivelyEnabled ? 'bg-card' : 'bg-muted/25'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                          effectivelyEnabled
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-foreground">
                            {typeRec.label}
                          </span>
                          <Badge
                            variant="outline"
                            className={`text-[9px] font-bold ${
                              effectivelyEnabled
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {effectivelyEnabled ? 'Enabled' : isCatDisabled && typeRec.is_enabled ? 'Disabled (Category Off)' : 'Disabled'}
                          </Badge>
                          {!typeRec.show_in_creator && (
                            <Badge variant="outline" className="text-[9px] font-semibold text-muted-foreground">
                              Legacy Type
                            </Badge>
                          )}
                          <code className="text-[10px] font-mono text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
                            {typeRec.key}
                          </code>
                        </div>

                        {typeRec.hint && (
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            {typeRec.hint}
                          </p>
                        )}

                        <div className="flex items-center gap-2 flex-wrap pt-0.5 text-[11px]">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${parentTheme.badgeClassName}`}>
                            {parentCat?.label || typeRec.category_key}
                          </span>
                          <span className="text-muted-foreground tabular-nums font-semibold">
                            {stats.total} task{stats.total === 1 ? '' : 's'}
                            {stats.total > 0 ? ` (${stats.active} active, ${stats.paused} paused)` : ''}
                          </span>
                          {stats.total > 0 && onInspectTasks && (
                            <button
                              type="button"
                              onClick={() => onInspectTasks({ typeKey: typeRec.key })}
                              className="text-[10px] font-bold text-orange-500 hover:underline"
                            >
                              Manage existing tasks →
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-border/40">
                      <select
                        value={typeRec.category_key}
                        disabled={isBusy}
                        aria-label={`Category for ${typeRec.label}`}
                        onChange={(e) => handleReassignTypeCategory(typeRec, e.target.value)}
                        className="h-8 rounded-lg border border-input bg-background px-2 text-[11px] font-medium max-w-[155px]"
                      >
                        {orderedCategories.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-2">
                        {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                        <Switch
                          checked={typeRec.is_enabled}
                          disabled={isBusy}
                          aria-label={`Toggle ${typeRec.label}`}
                          onCheckedChange={(checked) => handleToggleType(typeRec, checked)}
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>

      {/* SECTION 2: DAILY TASK CATEGORIES MANAGEMENT */}
      <Card className="border-border/70 rounded-2xl overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/50 pb-3">
            <div>
              <h3 className="text-sm sm:text-base font-black text-foreground flex items-center gap-2">
                <Layers className="h-4 w-4 text-orange-500" />
                Daily Task Categories
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Add, rename, enable/disable, and reorder discovery categories. Renaming preserves all existing task relationships.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={openAddCategoryDialog}
              className="h-8 text-xs font-bold rounded-xl bg-orange-500 hover:bg-orange-600 text-white shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5 mr-1" />
              Add Category
            </Button>
          </div>

          <div className="space-y-2.5">
            {orderedCategories.map((cat, idx) => {
              const Icon = resolveDailyTaskIcon(cat.icon_name);
              const theme = resolveCategoryThemeStyle(cat.color_theme);
              const catStats = counts.byCategory[cat.key] || {
                total: 0,
                active: 0,
                paused: 0,
                typeCount: 0,
                enabledTypeCount: 0,
              };
              const isBusy = busyKey === `cat:${cat.key}` || busyKey === `reorder:${cat.key}`;

              return (
                <div
                  key={cat.key}
                  className={`rounded-2xl border p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    cat.is_enabled
                      ? 'border-border/70 bg-card'
                      : 'border-dashed border-border/60 bg-muted/25'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="flex flex-col items-center gap-1 shrink-0">
                      <span className="text-[10px] font-black text-muted-foreground tabular-nums bg-muted px-1.5 py-0.5 rounded-md">
                        #{idx + 1}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === 0 || isBusy}
                          onClick={() => handleReorderCategory(cat, 'up')}
                          aria-label={`Move ${cat.label} up`}
                          className="h-6 w-6 rounded-lg"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === orderedCategories.length - 1 || isBusy}
                          onClick={() => handleReorderCategory(cat, 'down')}
                          aria-label={`Move ${cat.label} down`}
                          className="h-6 w-6 rounded-lg"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg border ${theme.badgeClassName}`}>
                          <Icon className="h-3 w-3 shrink-0" />
                          {cat.label}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[9px] font-bold ${
                            cat.is_enabled
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {cat.is_enabled ? 'Enabled' : 'Disabled'}
                        </Badge>
                        <code className="text-[10px] font-mono text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
                          {cat.key}
                        </code>
                      </div>

                      {cat.description && (
                        <p className="text-[11px] text-muted-foreground leading-snug">
                          {cat.description}
                        </p>
                      )}

                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-muted-foreground tabular-nums">
                        <span>
                          <strong className="text-foreground">{catStats.enabledTypeCount}</strong>/{catStats.typeCount} types enabled
                        </span>
                        <span>•</span>
                        <span>
                          <strong className="text-foreground">{catStats.total}</strong> task{catStats.total === 1 ? '' : 's'} ({catStats.active} active)
                        </span>
                        {catStats.total > 0 && onInspectTasks && (
                          <button
                            type="button"
                            onClick={() => onInspectTasks({ categoryKey: cat.key })}
                            className="text-[10px] font-bold text-orange-500 hover:underline"
                          >
                            View tasks →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-border/40">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditCategoryDialog(cat)}
                      className="h-8 text-xs rounded-xl font-semibold"
                    >
                      <Edit3 className="h-3.5 w-3.5 mr-1 text-blue-500" />
                      Rename / Edit
                    </Button>
                    <Switch
                      checked={cat.is_enabled}
                      disabled={isBusy}
                      aria-label={`Toggle category ${cat.label}`}
                      onCheckedChange={(checked) => handleToggleCategory(cat, checked)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Add / Rename Category Dialog */}
      <Dialog open={categoryDialogOpen} onOpenChange={setCategoryDialogOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Tag className="h-4 w-4 text-orange-500" />
              {editingCategoryKey ? 'Rename & Edit Category' : 'Add Daily Task Category'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingCategoryKey
                ? 'Renaming updates the display label across discovery filters and task cards while preserving all existing task relationships.'
                : 'Create a new Daily Task discovery category. Duplicate category names are automatically blocked.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1 text-xs">
            <div>
              <Label className="text-xs font-bold">Category Name *</Label>
              <Input
                value={categoryLabel}
                onChange={(e) => setCategoryLabel(e.target.value)}
                placeholder="e.g., WhatsApp & Social Promo"
                className="h-9 text-xs rounded-xl mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <Label className="text-xs font-bold">Short Badge Label</Label>
                <Input
                  value={categoryShortLabel}
                  onChange={(e) => setCategoryShortLabel(e.target.value)}
                  placeholder="e.g., Social"
                  className="h-9 text-xs rounded-xl mt-1"
                />
              </div>
              <div>
                <Label className="text-xs font-bold">Color Theme</Label>
                <select
                  value={categoryTheme}
                  onChange={(e) => setCategoryTheme(e.target.value)}
                  className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs mt-1"
                >
                  {Object.values(CATEGORY_THEME_STYLES).map((style) => (
                    <option key={style.key} value={style.key}>
                      {style.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold">Icon</Label>
              <select
                value={categoryIcon}
                onChange={(e) => setCategoryIcon(e.target.value)}
                className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs mt-1"
              >
                {TASK_ICON_OPTIONS.map((opt) => (
                  <option key={opt.name} value={opt.name}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label className="text-xs font-bold">Description</Label>
              <Input
                value={categoryDescription}
                onChange={(e) => setCategoryDescription(e.target.value)}
                placeholder="Describe tasks in this category..."
                className="h-9 text-xs rounded-xl mt-1"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setCategoryDialogOpen(false)} className="h-9 text-xs rounded-xl">
              Cancel
            </Button>
            <Button
              onClick={handleSaveCategory}
              disabled={savingCategory || !categoryLabel.trim()}
              className="h-9 text-xs font-bold rounded-xl bg-orange-500 hover:bg-orange-600 text-white"
            >
              {savingCategory ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
              {editingCategoryKey ? 'Save Category' : 'Create Category'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Daily Task Type Dialog */}
      <Dialog open={typeDialogOpen} onOpenChange={setTypeDialogOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Plus className="h-4 w-4 text-emerald-600" />
              Add Daily Task Type
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add a new Daily Task creation option mapped to any existing or custom category.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1 text-xs">
            <div>
              <Label className="text-xs font-bold">Task Type Name *</Label>
              <Input
                value={newTypeLabel}
                onChange={(e) => setNewTypeLabel(e.target.value)}
                placeholder="e.g., Telegram Channel Join"
                className="h-9 text-xs rounded-xl mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-bold">Hint for Task Creators</Label>
              <Input
                value={newTypeHint}
                onChange={(e) => setNewTypeHint(e.target.value)}
                placeholder="e.g., Users join your Telegram community and submit proof"
                className="h-9 text-xs rounded-xl mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <Label className="text-xs font-bold">Category *</Label>
                <select
                  value={newTypeCategoryKey}
                  onChange={(e) => setNewTypeCategoryKey(e.target.value)}
                  className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs mt-1"
                >
                  {orderedCategories.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-bold">Icon</Label>
                <select
                  value={newTypeIcon}
                  onChange={(e) => setNewTypeIcon(e.target.value)}
                  className="w-full h-9 rounded-xl border border-input bg-background px-2.5 text-xs mt-1"
                >
                  {TASK_ICON_OPTIONS.map((opt) => (
                    <option key={opt.name} value={opt.name}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold">Destination Link Label</Label>
              <Input
                value={newTypeUrlLabel}
                onChange={(e) => setNewTypeUrlLabel(e.target.value)}
                placeholder="e.g., Channel invite link"
                className="h-9 text-xs rounded-xl mt-1"
              />
            </div>

            <div className="flex items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={newTypeIsYoutube}
                  onChange={(e) => setNewTypeIsYoutube(e.target.checked)}
                  className="rounded"
                />
                YouTube video flow
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={newTypeIsTimed}
                  onChange={(e) => setNewTypeIsTimed(e.target.checked)}
                  className="rounded"
                />
                Requires watch duration
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setTypeDialogOpen(false)} className="h-9 text-xs rounded-xl">
              Cancel
            </Button>
            <Button
              onClick={handleSaveNewType}
              disabled={savingType || !newTypeLabel.trim()}
              className="h-9 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {savingType ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
              Create Task Type
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminDailyTaskTypeCategoryManager;
