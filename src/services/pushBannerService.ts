import { supabase } from '@/integrations/supabase/client';
import {
  DEFAULT_PUSH_BANNER_CONFIG,
  PUSH_BANNER_SETTINGS_KEY,
  PUSH_BANNER_UPDATED_EVENT,
  type PushBannerConfig,
  normalizePushBannerConfig,
  serializePushBannerConfig,
} from '@/lib/pushBannerConfig';

const LOCAL_CACHE_KEY = 'ggd_push_banner_config_cache';

function readCachedConfig(): PushBannerConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    return normalizePushBannerConfig(raw);
  } catch {
    return null;
  }
}

function writeCachedConfig(config: PushBannerConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(config));
  } catch {}
}

export function getCachedPushBannerConfig(): PushBannerConfig {
  return readCachedConfig() || { ...DEFAULT_PUSH_BANNER_CONFIG };
}

export async function fetchPushBannerConfig(): Promise<PushBannerConfig> {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', PUSH_BANNER_SETTINGS_KEY)
      .maybeSingle();

    if (!error && data?.value) {
      const normalized = normalizePushBannerConfig(data.value);
      writeCachedConfig(normalized);
      return normalized;
    }
  } catch (err) {
    console.warn('Could not load push banner config from app_settings:', err);
  }

  return readCachedConfig() || { ...DEFAULT_PUSH_BANNER_CONFIG };
}

export async function savePushBannerConfig(
  nextConfig: PushBannerConfig
): Promise<PushBannerConfig> {
  const normalized = normalizePushBannerConfig({
    ...nextConfig,
    updatedAt: new Date().toISOString(),
  });
  const serialized = serializePushBannerConfig(normalized);

  const { error } = await supabase
    .from('app_settings')
    .upsert(
      { key: PUSH_BANNER_SETTINGS_KEY, value: serialized },
      { onConflict: 'key' }
    );

  if (error) {
    throw error;
  }

  writeCachedConfig(normalized);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PUSH_BANNER_UPDATED_EVENT, { detail: normalized })
    );
  }

  return normalized;
}
