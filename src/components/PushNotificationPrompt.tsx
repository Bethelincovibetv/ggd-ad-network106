import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import {
  Bell,
  X,
  Gift,
  Zap,
  Minus,
  ChevronUp,
  CheckCircle2,
  ClipboardList,
  Wallet,
  PhoneCall,
  Megaphone,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  getDevicePushStatus,
  getOrRegisterServiceWorker,
  isUserPushOptedOut,
  registerPushNotification,
  subscribeBrowserToWebPush,
} from '@/services/pushNotificationService';
import {
  DEFAULT_PUSH_BANNER_CONFIG,
  PUSH_BANNER_SETTINGS_KEY,
  PUSH_BANNER_UPDATED_EVENT,
  type PushBannerConfig,
  isDevicePushSubscribed,
  normalizePushBannerConfig,
  shouldShowPushSubscribeBanner,
} from '@/lib/pushBannerConfig';
import {
  fetchPushBannerConfig,
  getCachedPushBannerConfig,
} from '@/services/pushBannerService';
import { supabase } from '@/integrations/supabase/client';
import { playMoneyTransferSound } from '@/utils/audio';

const NOTIF_SNOOZE_KEY = 'ggd-notif-prompt-snooze-until';
const NOTIF_MINIMIZED_KEY = 'ggd-notif-prompt-minimized';
const SHORT_SNOOZE_HOURS = 4; // Re-invite unsubscribed devices gently after 4 hours

const safeGet = (key: string): string | null => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
};

const safeSet = (key: string, val: string): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) localStorage.setItem(key, val);
  } catch {}
};

const safeRemove = (key: string): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) localStorage.removeItem(key);
  } catch {}
};

export const triggerPushNotificationPrompt = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ggd-trigger-notif-prompt'));
  }
};

interface PushNotificationPromptProps {
  userId?: string;
  onCreditReward?: (creditsAdded: number) => void;
}

export const PushNotificationPrompt: React.FC<PushNotificationPromptProps> = ({
  userId: propUserId,
  onCreditReward,
}) => {
  const [bannerConfig, setBannerConfig] = useState<PushBannerConfig>(() =>
    getCachedPushBannerConfig()
  );
  const [showPrompt, setShowPrompt] = useState(false);
  const [isMinimized, setIsMinimized] = useState<boolean>(
    () => safeGet(NOTIF_MINIMIZED_KEY) === 'true'
  );
  const [loading, setLoading] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | undefined>(propUserId);
  const [isSubscribedDevice, setIsSubscribedDevice] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerConfigRef = useRef<PushBannerConfig>(bannerConfig);

  useEffect(() => {
    bannerConfigRef.current = bannerConfig;
  }, [bannerConfig]);

  const evaluateDeviceSubscription = useCallback(
    async (options?: { forceShow?: boolean; configOverride?: PushBannerConfig }) => {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return;
      }

      const activeConfig = options?.configOverride || bannerConfigRef.current;

      let uid = propUserId || currentUserId;
      if (!uid) {
        try {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (user?.id) {
            uid = user.id;
            setCurrentUserId(user.id);
          }
        } catch {}
      }

      // Silently register Service Worker and sync existing permission if granted
      const reg = await getOrRegisterServiceWorker();
      if (Notification.permission === 'granted' && !isUserPushOptedOut() && reg) {
        const syncedSub = await subscribeBrowserToWebPush(reg, uid);
        if (syncedSub?.endpoint) {
          safeSet('ggd_push_registered', 'true');
        }
      }

      const status = await getDevicePushStatus();
      const subscribed = isDevicePushSubscribed({
        permission: status.permission,
        hasActivePushSubscription: status.hasActivePushSubscription,
        localRegisteredFlag: status.localRegisteredFlag,
        userOptedOut: status.userOptedOut,
      });

      if (subscribed) {
        setIsSubscribedDevice(true);
        setShowPrompt(false);
        setIsMinimized(false);
        safeRemove(NOTIF_MINIMIZED_KEY);
        safeRemove(NOTIF_SNOOZE_KEY);
        return;
      }

      setIsSubscribedDevice(false);

      const snoozedUntilMs = Number(safeGet(NOTIF_SNOOZE_KEY) || 0);
      const shouldShow = shouldShowPushSubscribeBanner({
        supported: status.supported,
        bannerEnabled: activeConfig.enabled,
        permission: status.permission,
        hasActivePushSubscription: status.hasActivePushSubscription,
        localRegisteredFlag: status.localRegisteredFlag,
        userOptedOut: status.userOptedOut,
        snoozedUntilMs,
        forceShow: options?.forceShow,
      });

      if (shouldShow) {
        if (options?.forceShow) {
          setShowPrompt(true);
        } else {
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            setShowPrompt(true);
          }, 1800);
        }
      } else {
        setShowPrompt(false);
      }
    },
    [propUserId, currentUserId]
  );

  // Load admin-managed banner config + evaluate subscription on mount
  useEffect(() => {
    let active = true;

    void fetchPushBannerConfig().then((cfg) => {
      if (!active) return;
      setBannerConfig(cfg);
      bannerConfigRef.current = cfg;
      void evaluateDeviceSubscription({ configOverride: cfg });
    });

    const handleConfigUpdated = (e: Event) => {
      const custom = e as CustomEvent<PushBannerConfig>;
      const next = custom?.detail
        ? normalizePushBannerConfig(custom.detail)
        : DEFAULT_PUSH_BANNER_CONFIG;
      setBannerConfig(next);
      bannerConfigRef.current = next;
      void evaluateDeviceSubscription({ configOverride: next });
    };

    const handleCustomPromptTrigger = () => {
      safeRemove(NOTIF_SNOOZE_KEY);
      safeRemove(NOTIF_MINIMIZED_KEY);
      setIsMinimized(false);
      void evaluateDeviceSubscription({ forceShow: true });
    };

    const handlePushPrefChanged = (e: Event) => {
      const enabled = (e as CustomEvent<{ enabled?: boolean }>)?.detail?.enabled;
      if (enabled) {
        setIsSubscribedDevice(true);
        setShowPrompt(false);
      } else {
        setIsSubscribedDevice(false);
        void evaluateDeviceSubscription();
      }
    };

    window.addEventListener(PUSH_BANNER_UPDATED_EVENT, handleConfigUpdated);
    window.addEventListener('ggd-trigger-notif-prompt', handleCustomPromptTrigger);
    window.addEventListener('ggd-push-preference-changed', handlePushPrefChanged);

    // Realtime sync when Admin updates push banner message in app_settings
    const settingsChannel = supabase
      .channel('push-banner-config-sync')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_settings',
          filter: `key=eq.${PUSH_BANNER_SETTINGS_KEY}`,
        },
        (payload: any) => {
          const val = payload?.new?.value;
          if (val) {
            const next = normalizePushBannerConfig(val);
            setBannerConfig(next);
            bannerConfigRef.current = next;
            void evaluateDeviceSubscription({ configOverride: next });
          }
        }
      )
      .subscribe();

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.id) {
        setCurrentUserId(session.user.id);
        void evaluateDeviceSubscription();
      }
    });

    return () => {
      active = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      window.removeEventListener(PUSH_BANNER_UPDATED_EVENT, handleConfigUpdated);
      window.removeEventListener('ggd-trigger-notif-prompt', handleCustomPromptTrigger);
      window.removeEventListener('ggd-push-preference-changed', handlePushPrefChanged);
      void supabase.removeChannel(settingsChannel);
      authSub?.subscription?.unsubscribe();
    };
  }, [evaluateDeviceSubscription]);

  const handleEnableNotifications = async () => {
    setLoading(true);
    try {
      let uid = currentUserId || propUserId;
      if (!uid) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          uid = user.id;
          setCurrentUserId(user.id);
        }
      }

      const res = await registerPushNotification(uid, { sendWelcome: true });
      if (res.success) {
        setIsSubscribedDevice(true);
        setShowPrompt(false);
        setIsMinimized(false);
        safeRemove(NOTIF_MINIMIZED_KEY);
        safeRemove(NOTIF_SNOOZE_KEY);
        playMoneyTransferSound();

        const bonusCredits = Math.max(0, Number(bannerConfig.bonusCredits || 0));
        let awardedNow = false;

        // Award one-time opt-in bonus credits if authenticated & not previously claimed
        if (uid && bonusCredits > 0) {
          const bonusLocalKey = `ggd_push_bonus_claimed_${uid}`;
          if (safeGet(bonusLocalKey) !== 'true') {
            try {
              const { data: existingTx } = await (supabase.from as any)('credit_transactions')
                .select('id')
                .eq('user_id', uid)
                .eq('type', 'bonus')
                .ilike('description', '%Push Notification Opt-in Bonus%')
                .limit(1)
                .maybeSingle();

              if (!existingTx) {
                const { data: profile } = await supabase
                  .from('profiles')
                  .select('credits')
                  .eq('user_id', uid)
                  .maybeSingle();

                if (profile) {
                  const newBal = (profile.credits || 0) + bonusCredits;
                  await supabase
                    .from('profiles')
                    .update({
                      credits: newBal,
                      has_push_enabled: true,
                    } as any)
                    .eq('user_id', uid);

                  try {
                    await (supabase.from as any)('credit_transactions').insert({
                      user_id: uid,
                      amount: bonusCredits,
                      type: 'bonus',
                      description: `🎁 Push Notification Opt-in Bonus (+${bonusCredits} Credits)`,
                    });
                  } catch {}

                  awardedNow = true;
                }
              }
              safeSet(bonusLocalKey, 'true');
            } catch (err) {
              console.warn('Bonus credit attribution note:', err);
            }
          }
        }

        if (awardedNow && onCreditReward) {
          onCreditReward(bonusCredits);
        }

        toast.success(
          awardedNow
            ? `🎉 Subscribed! You received +${bonusCredits} Free Credits & a Welcome Push Notification.`
            : '🎉 Device subscribed to GGD Ad Network push notifications!',
          { duration: 5000 }
        );
      } else {
        if (res.error?.includes('denied')) {
          toast.error(
            'Notification permission was blocked in browser settings. Allow notifications in site permissions to subscribe.'
          );
          setShowPrompt(false);
        } else {
          toast.error(res.error || 'Could not enable push notifications');
        }
      }
    } catch (error: any) {
      console.error('Push prompt error:', error);
      toast.error(error?.message || 'Failed to enable notifications');
    } finally {
      setLoading(false);
    }
  };

  // Gentle short snooze for unsubscribed devices — never permanently suppresses until subscribed
  const handleLater = () => {
    setShowPrompt(false);
    setIsMinimized(false);
    safeSet(NOTIF_SNOOZE_KEY, String(Date.now() + SHORT_SNOOZE_HOURS * 3600 * 1000));
    safeRemove(NOTIF_MINIMIZED_KEY);
  };

  const handleMinimize = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setIsMinimized(true);
    safeSet(NOTIF_MINIMIZED_KEY, 'true');
  };

  const handleRestore = () => {
    setIsMinimized(false);
    safeRemove(NOTIF_MINIMIZED_KEY);
  };

  if (isSubscribedDevice || !showPrompt) return null;

  const bonusCredits = Math.max(0, Number(bannerConfig.bonusCredits || 0));

  // Minimized pill for unsubscribed device
  if (isMinimized) {
    return (
      <aside
        aria-label="Minimized notification subscribe badge"
        className="fixed top-20 right-3 z-40 animate-in fade-in zoom-in-95 duration-200"
      >
        <div className="flex items-center gap-1.5 bg-neutral-950/95 border border-amber-500/70 rounded-full py-1.5 pl-2.5 pr-1.5 shadow-xl backdrop-blur-md text-white text-xs font-bold hover:border-amber-400 transition-all">
          <button
            type="button"
            onClick={handleRestore}
            className="flex items-center gap-2 hover:text-amber-300 transition-colors cursor-pointer"
            title="Subscribe to GGD Ad Network notifications"
          >
            <div className="h-6 w-6 rounded-full bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center text-white text-[10px] animate-pulse">
              <Bell className="h-3 w-3" />
            </div>
            <span>
              {bonusCredits > 0 ? `Enable Alerts (+${bonusCredits})` : 'Enable Push Alerts'}
            </span>
            <ChevronUp className="h-3.5 w-3.5 text-neutral-400" />
          </button>
          <button
            type="button"
            onClick={handleLater}
            className="p-1 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors ml-1 cursor-pointer"
            title="Remind me later"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Notification Permission Prompt"
      className="fixed top-16 sm:top-20 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md z-40 rounded-3xl bg-neutral-950/95 text-white border-2 border-amber-500/80 p-4 sm:p-5 shadow-[0_24px_60px_rgba(0,0,0,0.65),0_6px_24px_rgba(245,158,11,0.35)] backdrop-blur-xl animate-in slide-in-from-top-6 duration-200"
    >
      {/* Minimize and Close Controls */}
      <div className="absolute top-3 right-3 flex items-center gap-1 z-10">
        <button
          type="button"
          onClick={handleMinimize}
          className="p-1.5 rounded-full text-neutral-400 hover:text-white bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
          aria-label="Minimize notification prompt"
          title="Minimize"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleLater}
          className="p-1.5 rounded-full text-neutral-400 hover:text-white bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
          aria-label="Remind me later"
          title="Remind me later"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-start gap-3.5">
        {/* Animated 3D Bell Badge */}
        <div className="relative flex-shrink-0">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-red-600 flex items-center justify-center text-white shadow-lg shadow-orange-500/40 animate-pulse">
            <Bell className="h-6 w-6 stroke-[2.5]" />
          </div>
          {bonusCredits > 0 && (
            <span className="absolute -bottom-1 -right-1 bg-emerald-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full ring-2 ring-neutral-950 flex items-center gap-0.5">
              +{bonusCredits} <Gift className="h-2 w-2" />
            </span>
          )}
        </div>

        {/* Text Copy */}
        <div className="flex-1 min-w-0 pr-10">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-400">
              <CheckCircle2 className="h-3 w-3" /> Device Not Subscribed Yet
            </span>
          </div>

          <h4 className="text-sm sm:text-base font-black text-white tracking-tight mt-0.5 leading-snug">
            {bannerConfig.title}
          </h4>

          <p className="text-xs text-neutral-300 mt-1.5 leading-relaxed">
            {bannerConfig.message}
          </p>

          {/* Persuasive Value Highlights */}
          <div className="grid grid-cols-2 gap-1.5 mt-2.5 text-[10px] font-semibold text-neutral-200">
            <div className="flex items-center gap-1.5 rounded-lg bg-white/5 border border-white/10 px-2 py-1">
              <ClipboardList className="h-3 w-3 text-amber-400 shrink-0" />
              <span className="truncate">Task Drops &amp; Reviews</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-white/5 border border-white/10 px-2 py-1">
              <Wallet className="h-3 w-3 text-emerald-400 shrink-0" />
              <span className="truncate">Payout &amp; Credit Alerts</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-white/5 border border-white/10 px-2 py-1">
              <PhoneCall className="h-3 w-3 text-sky-400 shrink-0" />
              <span className="truncate">Calls &amp; Direct Chats</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-white/5 border border-white/10 px-2 py-1">
              <Megaphone className="h-3 w-3 text-orange-400 shrink-0" />
              <span className="truncate">GGD Ad Network Drops</span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 mt-3.5">
            <Button
              type="button"
              onClick={handleEnableNotifications}
              disabled={loading}
              size="sm"
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-black shadow-md shadow-orange-500/30 gap-1.5 flex-1 cursor-pointer"
            >
              {loading ? (
                <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5 fill-current shrink-0" />
                  <span className="truncate">{bannerConfig.ctaLabel}</span>
                </>
              )}
            </Button>

            <button
              type="button"
              onClick={handleLater}
              className="text-[11px] font-medium text-neutral-400 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              {bannerConfig.laterLabel}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default PushNotificationPrompt;
