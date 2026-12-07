import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { PushNotificationPrompt } from './PushNotificationPrompt';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-123' } } }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
    channel: vi.fn().mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    }),
    removeChannel: vi.fn().mockResolvedValue('ok'),
  },
}));

vi.mock('@/services/pushBannerService', () => ({
  getCachedPushBannerConfig: () => ({
    enabled: true,
    title: 'Enable Alerts & Never Miss Tasks or Payouts',
    message: 'Subscribe on this device for instant alerts.',
    ctaLabel: 'Allow Notifications & Claim +50',
    laterLabel: 'Remind Me Later',
    bonusCredits: 50,
    welcomeTitle: 'Welcome to GGD Ad Network Alerts!',
    welcomeBody: 'You are subscribed to GGD Ad Network.',
  }),
  fetchPushBannerConfig: vi.fn().mockResolvedValue({
    enabled: true,
    title: 'Enable Alerts & Never Miss Tasks or Payouts',
    message: 'Subscribe on this device for instant alerts.',
    ctaLabel: 'Allow Notifications & Claim +50',
    laterLabel: 'Remind Me Later',
    bonusCredits: 50,
    welcomeTitle: 'Welcome to GGD Ad Network Alerts!',
    welcomeBody: 'You are subscribed to GGD Ad Network.',
  }),
}));

const mockGetDevicePushStatus = vi.fn();

vi.mock('@/services/pushNotificationService', () => ({
  getDevicePushStatus: () => mockGetDevicePushStatus(),
  getOrRegisterServiceWorker: vi.fn().mockResolvedValue(null),
  isUserPushOptedOut: vi.fn().mockReturnValue(false),
  registerPushNotification: vi.fn().mockResolvedValue({ success: true }),
  subscribeBrowserToWebPush: vi.fn().mockResolvedValue(null),
}));

describe('PushNotificationPrompt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: {
        permission: 'default',
      },
    });
  });

  it('evaluates device subscription cleanly and shows subscribe banner on unsubscribed device', async () => {
    mockGetDevicePushStatus.mockResolvedValue({
      supported: true,
      permission: 'default',
      hasActivePushSubscription: false,
      localRegisteredFlag: false,
      userOptedOut: false,
    });

    render(<PushNotificationPrompt userId="user-123" />);

    await waitFor(
      () => {
        expect(
          screen.getByText('Enable Alerts & Never Miss Tasks or Payouts')
        ).toBeInTheDocument();
      },
      { timeout: 3500 }
    );
  });

  it('does not show subscribe banner when device is already subscribed', async () => {
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: {
        permission: 'granted',
      },
    });

    mockGetDevicePushStatus.mockResolvedValue({
      supported: true,
      permission: 'granted',
      hasActivePushSubscription: true,
      localRegisteredFlag: true,
      userOptedOut: false,
    });

    render(<PushNotificationPrompt userId="user-123" />);

    await waitFor(() => {
      expect(mockGetDevicePushStatus).toHaveBeenCalled();
    });

    expect(
      screen.queryByText('Enable Alerts & Never Miss Tasks or Payouts')
    ).not.toBeInTheDocument();
  });
});
