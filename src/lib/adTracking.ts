import { supabase } from "@/integrations/supabase/client";
import { AdAnimationEngagement, isSupportedAdEventType } from "@/lib/adAnimation";

const sessionImpressions = new Set<string>();
const sessionInteractions = new Set<string>();
const lastClickTimestamp = new Map<string, number>();

const PLACEHOLDER_AD_IDS = new Set([
  "default-ggd-ad",
  "fallback",
  "network-banner",
]);

export function isTrackableAdId(adId: unknown): adId is string {
  return (
    typeof adId === "string" &&
    adId.trim().length > 0 &&
    !PLACEHOLDER_AD_IDS.has(adId.trim())
  );
}

/**
 * Logs a viewable impression once per session per placement key, updating `ads.impressions`
 * and inserting an `impression` row into `ad_events`.
 */
export async function trackAdImpression(
  adId: string | undefined | null,
  currentImpressions?: number | null,
  placementScope = "default",
): Promise<boolean> {
  if (!isTrackableAdId(adId)) return false;
  const dedupeKey = `${placementScope}:${adId}`;
  if (sessionImpressions.has(dedupeKey)) return false;
  sessionImpressions.add(dedupeKey);

  try {
    await Promise.allSettled([
      supabase
        .from("ads")
        .update({ impressions: Math.max(0, Number(currentImpressions) || 0) + 1 })
        .eq("id", adId),
      supabase.from("ad_events").insert({ ad_id: adId, event_type: "impression" }),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Logs a genuine destination/CTA click event, debouncing accidental rapid double-taps
 * within 1.2s while strictly never firing for non-navigation rich media interactions.
 */
export async function trackAdClick(
  adId: string | undefined | null,
  currentClicks?: number | null,
): Promise<boolean> {
  if (!isTrackableAdId(adId)) return false;
  const now = Date.now();
  const prev = lastClickTimestamp.get(adId) || 0;
  if (now - prev < 1200) return false;
  lastClickTimestamp.set(adId, now);

  try {
    await Promise.allSettled([
      supabase
        .from("ads")
        .update({ clicks: Math.max(0, Number(currentClicks) || 0) + 1 })
        .eq("id", adId),
      supabase.from("ad_events").insert({ ad_id: adId, event_type: "click" }),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Logs a rich-media engagement event (e.g. swipe, reveal, wheel_spin, expand, game_complete)
 * deduplicated per `(adId, eventType, placementScope)` per session, without inflating `clicks` or `impressions`.
 */
export async function trackAdEngagement(
  adId: string | undefined | null,
  eventType: AdAnimationEngagement,
  placementScope = "default",
): Promise<boolean> {
  if (!isTrackableAdId(adId)) return false;
  if (!isSupportedAdEventType(eventType)) return false;

  const dedupeKey = `${placementScope}:${adId}:${eventType}`;
  if (sessionInteractions.has(dedupeKey)) return false;
  sessionInteractions.add(dedupeKey);

  try {
    const { error } = await supabase
      .from("ad_events")
      .insert({ ad_id: adId, event_type: eventType });
    if (error) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function resetAdTrackingSessionForTests(): void {
  sessionImpressions.clear();
  sessionInteractions.clear();
  lastClickTimestamp.clear();
}
