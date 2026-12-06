import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  AD_ANIMATION_TYPES,
  AdAnimationType,
  DEFAULT_ENABLED_AD_FORMATS,
  ENABLED_AD_FORMATS_SETTING_KEY,
  normalizeEnabledAdFormats,
  serializeEnabledAdFormats,
} from "@/lib/adAnimation";

export const ENABLED_AD_FORMATS_CHANGED_EVENT = "ggd-enabled-ad-formats-changed";

let cachedEnabledAdFormats: AdAnimationType[] | null = null;
let cachedHasCustomSetting = false;

export function resetEnabledAdFormatsCacheForTests() {
  cachedEnabledAdFormats = null;
  cachedHasCustomSetting = false;
}

export interface SaveEnabledAdFormatsResult {
  success: boolean;
  formats?: AdAnimationType[];
  error?: string;
}

export function useEnabledAdFormats() {
  const [enabledFormats, setEnabledFormats] = useState<AdAnimationType[]>(
    () => cachedEnabledAdFormats ?? [...DEFAULT_ENABLED_AD_FORMATS],
  );
  const [loading, setLoading] = useState<boolean>(() => cachedEnabledAdFormats === null);
  const [saving, setSaving] = useState<boolean>(false);
  const [hasCustomSetting, setHasCustomSetting] = useState<boolean>(() => cachedHasCustomSetting);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const client = supabase as unknown as {
        from?: (table: string) => {
          select?: (cols: string) => {
            eq: (col: string, val: string) => {
              maybeSingle: () => Promise<{ data: { value?: unknown } | null; error: unknown }>;
            };
          };
        };
      };

      const tableApi = client?.from?.("app_settings");
      if (!tableApi?.select) {
        const fallback = cachedEnabledAdFormats ?? [...DEFAULT_ENABLED_AD_FORMATS];
        setEnabledFormats(fallback);
        return fallback;
      }

      const { data, error } = await tableApi
        .select("value")
        .eq("key", ENABLED_AD_FORMATS_SETTING_KEY)
        .maybeSingle();

      if (error) {
        console.warn("Unable to load enabled_ad_formats setting, using safe defaults:", error);
        const fallback = cachedEnabledAdFormats ?? [...DEFAULT_ENABLED_AD_FORMATS];
        setEnabledFormats(fallback);
        return fallback;
      }

      if (data && data.value !== undefined && data.value !== null && String(data.value).trim() !== "") {
        const parsed = normalizeEnabledAdFormats(data.value);
        cachedEnabledAdFormats = parsed;
        cachedHasCustomSetting = true;
        setHasCustomSetting(true);
        setEnabledFormats(parsed);
        return parsed;
      }

      const defaults = [...DEFAULT_ENABLED_AD_FORMATS];
      cachedEnabledAdFormats = defaults;
      cachedHasCustomSetting = false;
      setHasCustomSetting(false);
      setEnabledFormats(defaults);
      return defaults;
    } catch (err) {
      console.warn("Notice reading enabled_ad_formats:", err);
      const fallback = cachedEnabledAdFormats ?? [...DEFAULT_ENABLED_AD_FORMATS];
      setEnabledFormats(fallback);
      return fallback;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ formats?: AdAnimationType[] }>;
      if (Array.isArray(custom.detail?.formats) && custom.detail.formats.length > 0) {
        const next = AD_ANIMATION_TYPES.filter((id) => custom.detail.formats?.includes(id));
        if (next.length > 0) {
          cachedEnabledAdFormats = next;
          cachedHasCustomSetting = true;
          setHasCustomSetting(true);
          setEnabledFormats(next);
        }
      }
    };
    window.addEventListener(ENABLED_AD_FORMATS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(ENABLED_AD_FORMATS_CHANGED_EVENT, handler);
  }, []);

  const saveEnabledFormats = useCallback(
    async (formats: readonly AdAnimationType[]): Promise<SaveEnabledAdFormatsResult> => {
      const valid = AD_ANIMATION_TYPES.filter((id) => formats.includes(id));
      if (valid.length === 0) {
        return {
          success: false,
          error: "Keep at least one banner format active.",
        };
      }

      setSaving(true);
      try {
        const serialized = serializeEnabledAdFormats(valid);
        const { error } = await supabase
          .from("app_settings")
          .upsert(
            {
              key: ENABLED_AD_FORMATS_SETTING_KEY,
              value: serialized,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "key" },
          );

        if (error) {
          return {
            success: false,
            error: error.message || "Failed to save ad format settings.",
          };
        }

        cachedEnabledAdFormats = valid;
        cachedHasCustomSetting = true;
        setHasCustomSetting(true);
        setEnabledFormats(valid);
        window.dispatchEvent(
          new CustomEvent(ENABLED_AD_FORMATS_CHANGED_EVENT, {
            detail: { formats: valid },
          }),
        );
        return { success: true, formats: valid };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to save ad format settings.";
        return { success: false, error: message };
      } finally {
        setSaving(false);
      }
    },
    [],
  );

  return {
    enabledFormats,
    loading,
    saving,
    hasCustomSetting,
    refresh,
    saveEnabledFormats,
  };
}

export default useEnabledAdFormats;
