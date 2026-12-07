import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PUSH_BANNER_CONFIG,
  isDevicePushSubscribed,
  normalizePushBannerConfig,
  serializePushBannerConfig,
  shouldShowPushSubscribeBanner,
} from './pushBannerConfig';

describe('pushBannerConfig', () => {
  it('returns default config when given invalid or empty input', () => {
    expect(normalizePushBannerConfig(null)).toEqual(DEFAULT_PUSH_BANNER_CONFIG);
    expect(normalizePushBannerConfig('not-json')).toEqual(DEFAULT_PUSH_BANNER_CONFIG);
  });

  it('normalizes admin-customized banner and welcome push fields and clamps bonus credits', () => {
    const raw = serializePushBannerConfig({
      enabled: false,
      title: '  Custom Subscribe Headline  ',
      message: '  Custom persuasive body explaining tasks & payouts.  ',
      ctaLabel: 'Turn On Alerts',
      laterLabel: 'Not Now',
      bonusCredits: 25000,
      welcomeTitle: 'Welcome Aboard!',
      welcomeBody: 'GGD Ad Network pays you for tasks and promotes your brand.',
    });

    const parsed = normalizePushBannerConfig(raw);
    expect(parsed.enabled).toBe(false);
    expect(parsed.title).toBe('Custom Subscribe Headline');
    expect(parsed.message).toBe('Custom persuasive body explaining tasks & payouts.');
    expect(parsed.ctaLabel).toBe('Turn On Alerts');
    expect(parsed.laterLabel).toBe('Not Now');
    expect(parsed.bonusCredits).toBe(10000);
    expect(parsed.welcomeTitle).toBe('Welcome Aboard!');
    expect(parsed.welcomeBody).toBe('GGD Ad Network pays you for tasks and promotes your brand.');
    expect(parsed.welcomeBody.toLowerCase()).toContain('ggd ad network');
  });

  it('falls back to defaults for whitespace-only fields', () => {
    const parsed = normalizePushBannerConfig({
      title: '   ',
      message: '',
      welcomeTitle: ' ',
      welcomeBody: ' ',
      bonusCredits: -20,
    });
    expect(parsed.title).toBe(DEFAULT_PUSH_BANNER_CONFIG.title);
    expect(parsed.message).toBe(DEFAULT_PUSH_BANNER_CONFIG.message);
    expect(parsed.welcomeTitle).toBe(DEFAULT_PUSH_BANNER_CONFIG.welcomeTitle);
    expect(parsed.welcomeBody).toBe(DEFAULT_PUSH_BANNER_CONFIG.welcomeBody);
    expect(parsed.bonusCredits).toBe(0);
  });

  it('detects device subscription status accurately', () => {
    expect(
      isDevicePushSubscribed({
        permission: 'default',
        hasActivePushSubscription: true,
        localRegisteredFlag: true,
        userOptedOut: false,
      })
    ).toBe(false);

    expect(
      isDevicePushSubscribed({
        permission: 'granted',
        hasActivePushSubscription: true,
        localRegisteredFlag: true,
        userOptedOut: true,
      })
    ).toBe(false);

    expect(
      isDevicePushSubscribed({
        permission: 'granted',
        hasActivePushSubscription: false,
        localRegisteredFlag: false,
        userOptedOut: false,
      })
    ).toBe(false);

    expect(
      isDevicePushSubscribed({
        permission: 'granted',
        hasActivePushSubscription: true,
        localRegisteredFlag: false,
        userOptedOut: false,
      })
    ).toBe(true);
  });

  it('never shows subscribe banner again once device is subscribed', () => {
    expect(
      shouldShowPushSubscribeBanner({
        supported: true,
        bannerEnabled: true,
        permission: 'granted',
        hasActivePushSubscription: true,
        localRegisteredFlag: true,
        userOptedOut: false,
        forceShow: true,
      })
    ).toBe(false);
  });

  it('shows subscribe banner on unregistered devices and respects temporary snooze & admin toggle', () => {
    expect(
      shouldShowPushSubscribeBanner({
        supported: true,
        bannerEnabled: true,
        permission: 'default',
        hasActivePushSubscription: false,
        localRegisteredFlag: false,
        userOptedOut: false,
      })
    ).toBe(true);

    // Snoozed for 4 hours -> hidden until snooze expires
    expect(
      shouldShowPushSubscribeBanner({
        supported: true,
        bannerEnabled: true,
        permission: 'default',
        hasActivePushSubscription: false,
        localRegisteredFlag: false,
        userOptedOut: false,
        snoozedUntilMs: 2000,
        nowMs: 1000,
      })
    ).toBe(false);

    // Snooze expired -> shows again until user subscribes
    expect(
      shouldShowPushSubscribeBanner({
        supported: true,
        bannerEnabled: true,
        permission: 'default',
        hasActivePushSubscription: false,
        localRegisteredFlag: false,
        userOptedOut: false,
        snoozedUntilMs: 2000,
        nowMs: 2500,
      })
    ).toBe(true);

    // Admin disabled banner
    expect(
      shouldShowPushSubscribeBanner({
        supported: true,
        bannerEnabled: false,
        permission: 'default',
        hasActivePushSubscription: false,
        localRegisteredFlag: false,
        userOptedOut: false,
      })
    ).toBe(false);

    // Browser denied permission
    expect(
      shouldShowPushSubscribeBanner({
        supported: true,
        bannerEnabled: true,
        permission: 'denied',
        hasActivePushSubscription: false,
        localRegisteredFlag: false,
        userOptedOut: false,
      })
    ).toBe(false);
  });
});
