import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { callRpc } from '@/lib/supabaseRpc';
import {
  type DailyTaskCategoryRecord,
  type DailyTaskTypeRecord,
  DEFAULT_DAILY_TASK_CATEGORIES,
  DEFAULT_DAILY_TASK_TYPES,
  canUserMutateDailyTaskConfig,
  getCreationAvailableTaskTypes,
  getDiscoveryCategories,
  isTaskTypeEnabledForCreation,
  reorderCategoryList,
  sortCategoriesByDisplayOrder,
  sortTaskTypesByDisplayOrder,
  validateCategoryInput,
  validateTaskTypeInput,
} from '@/lib/dailyTaskConfig';
import {
  findGoal,
  goalFromDailyTaskType,
  type CreditTaskGoal,
} from '@/components/feed/creditTaskGoals';

export interface DailyTaskConfigState {
  categories: DailyTaskCategoryRecord[];
  taskTypes: DailyTaskTypeRecord[];
  creationTaskTypes: DailyTaskTypeRecord[];
  creationGoals: CreditTaskGoal[];
  loading: boolean;
  schemaReady: boolean;
  refresh: () => Promise<void>;
  isTypeAllowedForCreation: (typeKey: string | null | undefined) => {
    allowed: boolean;
    reason?: string;
    typeRecord?: DailyTaskTypeRecord;
    categoryRecord?: DailyTaskCategoryRecord;
  };
  getDiscoveryCategoryList: (categoryTaskCounts?: Record<string, number>) => DailyTaskCategoryRecord[];
  findTaskTypeMeta: (typeKey: string | null | undefined) => CreditTaskGoal | null;
  toggleTaskTypeEnabled: (typeKey: string, nextEnabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  toggleCategoryEnabled: (categoryKey: string, nextEnabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  upsertCategory: (input: {
    key?: string | null;
    label: string;
    short_label?: string | null;
    description?: string;
    icon_name?: string;
    color_theme?: string;
    is_enabled?: boolean;
  }) => Promise<{ ok: boolean; error?: string; data?: DailyTaskCategoryRecord }>;
  reorderCategory: (categoryKey: string, direction: 'up' | 'down') => Promise<{ ok: boolean; error?: string }>;
  upsertTaskType: (input: {
    key?: string | null;
    label: string;
    hint?: string;
    category_key: string;
    icon_name?: string;
    url_label?: string;
    is_youtube?: boolean;
    is_timed?: boolean;
    is_enabled?: boolean;
    show_in_creator?: boolean;
  }) => Promise<{ ok: boolean; error?: string; data?: DailyTaskTypeRecord }>;
}

const isMissingSchemaError = (error: any): boolean => {
  const msg = String(error?.message || '');
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  );
};

async function verifyCallerIsAdmin(): Promise<{ ok: boolean; error?: string }> {
  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user;
  if (!user) {
    return { ok: false, error: 'Please sign in as an administrator.' };
  }
  const { data: roles, error } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id);

  if (error || !canUserMutateDailyTaskConfig(roles)) {
    return { ok: false, error: 'Unauthorized: Administrator access is required.' };
  }
  return { ok: true };
}

let dailyTaskConfigChannelSeq = 0;

export function useDailyTaskConfig(): DailyTaskConfigState {
  const [categories, setCategories] = useState<DailyTaskCategoryRecord[]>(
    sortCategoriesByDisplayOrder(DEFAULT_DAILY_TASK_CATEGORIES),
  );
  const [taskTypes, setTaskTypes] = useState<DailyTaskTypeRecord[]>(
    sortTaskTypesByDisplayOrder(DEFAULT_DAILY_TASK_TYPES),
  );
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [catRes, typeRes] = await Promise.all([
        supabase
          .from('daily_task_categories')
          .select('*')
          .order('display_order', { ascending: true }),
        supabase
          .from('daily_task_types')
          .select('*')
          .order('display_order', { ascending: true }),
      ]);

      if (catRes.error || typeRes.error) {
        if (isMissingSchemaError(catRes.error) || isMissingSchemaError(typeRes.error)) {
          setSchemaReady(false);
          setCategories(sortCategoriesByDisplayOrder(DEFAULT_DAILY_TASK_CATEGORIES));
          setTaskTypes(sortTaskTypesByDisplayOrder(DEFAULT_DAILY_TASK_TYPES));
        }
        return;
      }

      setSchemaReady(true);
      if (catRes.data && catRes.data.length > 0) {
        setCategories(sortCategoriesByDisplayOrder(catRes.data as DailyTaskCategoryRecord[]));
      }
      if (typeRes.data && typeRes.data.length > 0) {
        setTaskTypes(sortTaskTypesByDisplayOrder(typeRes.data as DailyTaskTypeRecord[]));
      }
    } catch {
      // Retain defaults cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void refresh();

    const channelName = `daily-task-config-changes-${++dailyTaskConfigChannelSeq}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    try {
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'daily_task_categories' },
          () => {
            if (active) void refresh();
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'daily_task_types' },
          () => {
            if (active) void refresh();
          },
        )
        .subscribe();
    } catch {
      // Realtime optional fallback: initial fetch already loads config
    }

    return () => {
      active = false;
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [refresh]);

  const creationTaskTypes = useMemo(
    () => getCreationAvailableTaskTypes(taskTypes, categories),
    [taskTypes, categories],
  );

  const creationGoals = useMemo(
    () => creationTaskTypes.map(goalFromDailyTaskType),
    [creationTaskTypes],
  );

  const isTypeAllowedForCreation = useCallback(
    (typeKey: string | null | undefined) =>
      isTaskTypeEnabledForCreation(typeKey, taskTypes, categories),
    [taskTypes, categories],
  );

  const getDiscoveryCategoryList = useCallback(
    (categoryTaskCounts?: Record<string, number>) =>
      getDiscoveryCategories(categories, taskTypes, categoryTaskCounts),
    [categories, taskTypes],
  );

  const findTaskTypeMeta = useCallback(
    (typeKey: string | null | undefined): CreditTaskGoal | null => {
      if (!typeKey) return null;
      const norm = typeKey.trim().toLowerCase();
      const dynamicType = taskTypes.find((t) => t.key === norm);
      if (dynamicType) return goalFromDailyTaskType(dynamicType);
      return findGoal(norm);
    },
    [taskTypes],
  );

  const toggleTaskTypeEnabled = useCallback(
    async (typeKey: string, nextEnabled: boolean): Promise<{ ok: boolean; error?: string }> => {
      const authCheck = await verifyCallerIsAdmin();
      if (!authCheck.ok) return authCheck;

      const { error } = await callRpc<DailyTaskTypeRecord>('admin_upsert_daily_task_type', {
        p_key: typeKey,
        p_is_enabled: nextEnabled,
      });

      if (error) {
        if (isMissingSchemaError(error)) {
          return {
            ok: false,
            error: 'Run the latest Supabase migration to persist task type changes.',
          };
        }
        return { ok: false, error: error.message || 'Failed to update task type.' };
      }

      setTaskTypes((prev) =>
        prev.map((t) => (t.key === typeKey ? { ...t, is_enabled: nextEnabled } : t)),
      );
      await refresh();
      return { ok: true };
    },
    [refresh],
  );

  const toggleCategoryEnabled = useCallback(
    async (categoryKey: string, nextEnabled: boolean): Promise<{ ok: boolean; error?: string }> => {
      const authCheck = await verifyCallerIsAdmin();
      if (!authCheck.ok) return authCheck;

      const existing = categories.find((c) => c.key === categoryKey);
      if (!existing) return { ok: false, error: 'Category not found.' };

      const { error } = await callRpc<DailyTaskCategoryRecord>('admin_upsert_daily_task_category', {
        p_key: existing.key,
        p_label: existing.label,
        p_short_label: existing.short_label,
        p_description: existing.description,
        p_icon_name: existing.icon_name,
        p_color_theme: existing.color_theme,
        p_display_order: existing.display_order,
        p_is_enabled: nextEnabled,
      });

      if (error) {
        if (isMissingSchemaError(error)) {
          return {
            ok: false,
            error: 'Run the latest Supabase migration to persist category changes.',
          };
        }
        return { ok: false, error: error.message || 'Failed to update category.' };
      }

      setCategories((prev) =>
        prev.map((c) => (c.key === categoryKey ? { ...c, is_enabled: nextEnabled } : c)),
      );
      await refresh();
      return { ok: true };
    },
    [categories, refresh],
  );

  const upsertCategory = useCallback(
    async (input: {
      key?: string | null;
      label: string;
      short_label?: string | null;
      description?: string;
      icon_name?: string;
      color_theme?: string;
      is_enabled?: boolean;
    }): Promise<{ ok: boolean; error?: string; data?: DailyTaskCategoryRecord }> => {
      const authCheck = await verifyCallerIsAdmin();
      if (!authCheck.ok) return authCheck;

      const validated = validateCategoryInput(categories, input);
      if (validated.ok === false) {
        return { ok: false, error: validated.error };
      }

      const existing = categories.find((c) => c.key === validated.key);
      const { data, error } = await callRpc<DailyTaskCategoryRecord>('admin_upsert_daily_task_category', {
        p_key: validated.key,
        p_label: validated.label,
        p_short_label: validated.short_label,
        p_description: input.description ?? existing?.description ?? '',
        p_icon_name: input.icon_name ?? existing?.icon_name ?? 'Layers',
        p_color_theme: input.color_theme ?? existing?.color_theme ?? 'orange',
        p_display_order: existing?.display_order ?? null,
        p_is_enabled: input.is_enabled ?? existing?.is_enabled ?? true,
      });

      if (error) {
        if (isMissingSchemaError(error)) {
          return {
            ok: false,
            error: 'Run the latest Supabase migration to save task categories.',
          };
        }
        return { ok: false, error: error.message || 'Failed to save category.' };
      }

      await refresh();
      return { ok: true, data: data || undefined };
    },
    [categories, refresh],
  );

  const reorderCategory = useCallback(
    async (categoryKey: string, direction: 'up' | 'down'): Promise<{ ok: boolean; error?: string }> => {
      const authCheck = await verifyCallerIsAdmin();
      if (!authCheck.ok) return authCheck;

      const reordered = reorderCategoryList(categories, categoryKey, direction);
      const orderedKeys = reordered.map((c) => c.key);

      setCategories(reordered);

      const { error } = await callRpc<void>('admin_reorder_daily_task_categories', {
        p_ordered_keys: orderedKeys,
      });

      if (error) {
        await refresh();
        return { ok: false, error: error.message || 'Failed to reorder categories.' };
      }

      await refresh();
      return { ok: true };
    },
    [categories, refresh],
  );

  const upsertTaskType = useCallback(
    async (input: {
      key?: string | null;
      label: string;
      hint?: string;
      category_key: string;
      icon_name?: string;
      url_label?: string;
      is_youtube?: boolean;
      is_timed?: boolean;
      is_enabled?: boolean;
      show_in_creator?: boolean;
    }): Promise<{ ok: boolean; error?: string; data?: DailyTaskTypeRecord }> => {
      const authCheck = await verifyCallerIsAdmin();
      if (!authCheck.ok) return authCheck;

      const validated = validateTaskTypeInput(taskTypes, categories, input);
      if (validated.ok === false) {
        return { ok: false, error: validated.error };
      }

      const existing = taskTypes.find((t) => t.key === validated.key);
      const { data, error } = await callRpc<DailyTaskTypeRecord>('admin_upsert_daily_task_type', {
        p_key: validated.key,
        p_label: validated.label,
        p_hint: input.hint ?? existing?.hint ?? '',
        p_category_key: validated.category_key,
        p_icon_name: input.icon_name ?? existing?.icon_name ?? 'Share2',
        p_url_label: input.url_label ?? existing?.url_label ?? 'Destination link',
        p_is_youtube: input.is_youtube ?? existing?.is_youtube ?? false,
        p_is_timed: input.is_timed ?? existing?.is_timed ?? false,
        p_is_enabled: input.is_enabled ?? existing?.is_enabled ?? true,
        p_show_in_creator: input.show_in_creator ?? existing?.show_in_creator ?? true,
      });

      if (error) {
        return { ok: false, error: error.message || 'Failed to save task type.' };
      }

      await refresh();
      return { ok: true, data: data || undefined };
    },
    [categories, refresh, taskTypes],
  );

  return {
    categories,
    taskTypes,
    creationTaskTypes,
    creationGoals,
    loading,
    schemaReady,
    refresh,
    isTypeAllowedForCreation,
    getDiscoveryCategoryList,
    findTaskTypeMeta,
    toggleTaskTypeEnabled,
    toggleCategoryEnabled,
    upsertCategory,
    reorderCategory,
    upsertTaskType,
  };
}
