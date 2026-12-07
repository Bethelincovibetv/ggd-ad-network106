export const PUSH_BANNER_SETTINGS_KEY = 'push_banner_config';
export const PUSH_BANNER_UPDATED_EVENT = 'ggd-push-banner-config-updated';

export interface PushBannerConfig {
  enabled: boolean;
  title: string;
  message: string;
  ctaLabel: string;
  laterLabel: string;
  bonusCredits: number;
  welcomeTitle: string;
  welcomeBody: string;
  updatedAt?: string;
}

export const DEFAULT_PUSH_BANNER_CONFIG: PushBannerConfig = {
  enabled: true,
  title: 'Enable Alerts & Never Miss Tasks or Payouts',
  message:
    'Subscribe on this device for instant alerts on new high-paying tasks, task approvals, wallet cashouts, incoming calls, chats & GGD Ad Network updates.',
  ctaLabel: 'Allow Notifications & Claim +50',
  laterLabel: 'Remind Me Later',
  bonusCredits: 50,
  welcomeTitle: '🎉 Welcome to GGD Ad Network Alerts!',
  welcomeBody:
    "You're subscribed! GGD Ad Network connects businesses & creators through WhatsApp Syndicate promotions, Rich-Media Banner Ads, Daily Credit Tasks, Business Directory discovery & instant payout alerts.",
};

function sanitizeNonEmptyText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function normalizePushBannerConfig(raw: unknown): PushBannerConfig {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = null;
    }
  } else if (raw && typeof raw === 'object') {
    obj = raw as Record<string, unknown>;
  }

  if (!obj) {
    return { ...DEFAULT_PUSH_BANNER_CONFIG };
  }

  const rawBonus = Number(obj.bonusCredits);
  const bonusCredits = Number.isFinite(rawBonus)
    ? Math.max(0, Math.min(10_000, Math.trunc(rawBonus)))
    : DEFAULT_PUSH_BANNER_CONFIG.bonusCredits;

  return {
    enabled:
      typeof obj.enabled === 'boolean'
        ? obj.enabled
        : DEFAULT_PUSH_BANNER_CONFIG.enabled,
    title: sanitizeNonEmptyText(obj.title, DEFAULT_PUSH_BANNER_CONFIG.title, 120),
    message: sanitizeNonEmptyText(obj.message, DEFAULT_PUSH_BANNER_CONFIG.message, 400),
    ctaLabel: sanitizeNonEmptyText(obj.ctaLabel, DEFAULT_PUSH_BANNER_CONFIG.ctaLabel, 64),
    laterLabel: sanitizeNonEmptyText(obj.laterLabel, DEFAULT_PUSH_BANNER_CONFIG.laterLabel, 32),
    bonusCredits,
    welcomeTitle: sanitizeNonEmptyText(
      obj.welcomeTitle,
      DEFAULT_PUSH_BANNER_CONFIG.welcomeTitle,
      120
    ),
    welcomeBody: sanitizeNonEmptyText(
      obj.welcomeBody,
      DEFAULT_PUSH_BANNER_CONFIG.welcomeBody,
      450
    ),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function serializePushBannerConfig(config: PushBannerConfig): string {
  const normalized = normalizePushBannerConfig(config);
  return JSON.stringify({
    ...normalized,
    updatedAt: normalized.updatedAt || new Date().toISOString(),
  });
}

export interface PushBannerVisibilityInput {
  supported: boolean;
  bannerEnabled: boolean;
  permission: NotificationPermission | 'unsupported';
  hasActivePushSubscription: boolean;
  localRegisteredFlag: boolean;
  userOptedOut: boolean;
  snoozedUntilMs?: number;
  nowMs?: number;
  forceShow?: boolean;
}

/**
 * Determines whether this device is already subscribed for Web Push notifications.
 * Once subscribed on this device (either via live PushManager subscription or
 * persisted granted registration without opt-out), returns true so the banner never reappears.
 */
export function isDevicePushSubscribed(input: {
  permission: NotificationPermission | 'unsupported';
  hasActivePushSubscription: boolean;
  localRegisteredFlag: boolean;
  userOptedOut: boolean;
}): boolean {
  if (input.permission !== 'granted') return false;
  if (input.userOptedOut) return false;
  return Boolean(input.hasActivePushSubscription || input.localRegisteredFlag);
}

/**
 * Pure policy for showing the convincing push subscribe banner:
 * - Never shows again once this device is subscribed.
 * - Never shows when browser strictly denied permission or API unsupported or admin disabled.
 * - Shows whenever this device is NOT yet subscribed (even if permission is 'default' or device subscription is missing),
 *   unless temporarily snoozed for the short reminder window (never permanently dismissed while unregistered).
 */
export function shouldShowPushSubscribeBanner(input: PushBannerVisibilityInput): boolean {
  if (!input.supported) return false;
  if (!input.bannerEnabled && !input.forceShow) return false;
  if (input.permission === 'denied' || input.permission === 'unsupported') return false;

  const alreadySubscribed = isDevicePushSubscribed({
    permission: input.permission,
    hasActivePushSubscription: input.hasActivePushSubscription,
    localRegisteredFlag: input.localRegisteredFlag,
    userOptedOut: input.userOptedOut,
  });

  if (alreadySubscribed) return false;
  if (input.forceShow) return true;

  const now = input.nowMs ?? Date.now();
  if (input.snoozedUntilMs && now < input.snoozedUntilMs) {
    return false;
  }

  return true;
}
