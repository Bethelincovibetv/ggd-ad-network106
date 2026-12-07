import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import {
  PRESENCE_HEARTBEAT_INTERVAL_MS,
  normalizePresenceVisibility,
  type PresenceVisibility,
  type ResolvedUserPresence,
} from '@/lib/presence';

interface PresenceContextValue {
  currentUserId: string | null;
  myVisibility: PresenceVisibility;
  isSelfOnline: boolean;
  savingVisibility: boolean;
  onlineUserIds: Set<string>;
  onlineCount: number;
  isUserOnline: (userId?: string | null) => boolean;
  getUserPresence: (userId?: string | null) => ResolvedUserPresence;
  setMyVisibility: (next: PresenceVisibility) => Promise<boolean>;
  refreshPresence: () => Promise<void>;
}

const DEFAULT_CONTEXT: PresenceContextValue = {
  currentUserId: null,
  myVisibility: 'online',
  isSelfOnline: false,
  savingVisibility: false,
  onlineUserIds: new Set<string>(),
  onlineCount: 0,
  isUserOnline: () => false,
  getUserPresence: () => ({
    isOnline: false,
    label: 'Offline',
    visibility: 'online',
    lastSeenAt: null,
  }),
  setMyVisibility: async () => false,
  refreshPresence: async () => {},
};

const PresenceContext = createContext<PresenceContextValue>(DEFAULT_CONTEXT);

const STORAGE_KEY_PREFIX = 'ggd_presence_visibility_';

function readStoredVisibility(userId: string): PresenceVisibility {
  if (typeof window === 'undefined' || !userId) return 'online';
  try {
    const raw = window.localStorage?.getItem(`${STORAGE_KEY_PREFIX}${userId}`);
    return normalizePresenceVisibility(raw);
  } catch {
    return 'online';
  }
}

function writeStoredVisibility(userId: string, visibility: PresenceVisibility): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage?.setItem(`${STORAGE_KEY_PREFIX}${userId}`, visibility);
  } catch {
    // Non-blocking
  }
}

export const PresenceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [myVisibility, setMyVisibilityState] = useState<PresenceVisibility>('online');
  const [savingVisibility, setSavingVisibility] = useState(false);

  const [serverOnlineIds, setServerOnlineIds] = useState<Set<string>>(new Set());
  const [offlineOverrideIds, setOfflineOverrideIds] = useState<Set<string>>(new Set());
  const [realtimeOnlineIds, setRealtimeOnlineIds] = useState<Set<string>>(new Set());
  const [lastSeenByUser, setLastSeenByUser] = useState<Record<string, string | null>>({});

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const myVisibilityRef = useRef<PresenceVisibility>('online');
  const currentUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    myVisibilityRef.current = myVisibility;
  }, [myVisibility]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  const refreshPresence = useCallback(async () => {
    try {
      const resp = await fetch('/api/presence');
      if (!resp.ok) return;
      const data = await resp.json();
      if (!data?.success) return;

      setServerOnlineIds(new Set<string>(Array.isArray(data.onlineUserIds) ? data.onlineUserIds : []));
      setOfflineOverrideIds(new Set<string>(Array.isArray(data.offlineOverrideIds) ? data.offlineOverrideIds : []));

      if (data.statuses && typeof data.statuses === 'object') {
        const nextLastSeen: Record<string, string | null> = {};
        for (const [uid, info] of Object.entries<any>(data.statuses)) {
          nextLastSeen[uid] = typeof info?.lastSeenAt === 'string' ? info.lastSeenAt : null;
        }
        setLastSeenByUser(nextLastSeen);
      }
    } catch {
      // Non-blocking fetch
    }
  }, []);

  const sendHeartbeat = useCallback(async (uid: string) => {
    if (!uid || myVisibilityRef.current === 'offline') return;
    try {
      const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
      if (!headers.Authorization) return;
      const resp = await fetch('/api/presence/heartbeat', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => null);
        if (data?.visibility === 'offline' || data?.visibility === 'online') {
          myVisibilityRef.current = data.visibility;
          setMyVisibilityState(data.visibility);
          writeStoredVisibility(uid, data.visibility);
        }
      }
    } catch {
      // Non-blocking heartbeat
    }
  }, []);

  // Track Supabase auth state
  useEffect(() => {
    let active = true;

    const loadCurrentUser = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!active) return;
        const uid = data.user?.id || null;
        setCurrentUserId(uid);
        if (uid) {
          setMyVisibilityState(readStoredVisibility(uid));
        }
      } catch {
        // Ignore
      }
    };

    void loadCurrentUser();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      const prevUid = currentUserIdRef.current;
      const nextUid = session?.user?.id || null;
      if (event === 'SIGNED_OUT' && prevUid) {
        void (async () => {
          try {
            const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
            await fetch('/api/presence/disconnect', {
              method: 'POST',
              headers,
              body: JSON.stringify({}),
              keepalive: true,
            });
          } catch {}
        })();
      }
      setCurrentUserId(nextUid);
      if (nextUid) {
        setMyVisibilityState(readStoredVisibility(nextUid));
      } else {
        setMyVisibilityState('online');
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Load saved server visibility setting + initial presence list
  useEffect(() => {
    void refreshPresence();

    if (!currentUserId) return;

    let cancelled = false;
    (async () => {
      try {
        const headers = await getSupabaseAuthHeaders();
        if (!headers.Authorization) return;
        const resp = await fetch('/api/presence/me', { headers });
        if (!resp.ok || cancelled) return;
        const data = await resp.json();
        const vis = normalizePresenceVisibility(data?.visibility);
        myVisibilityRef.current = vis;
        setMyVisibilityState(vis);
        writeStoredVisibility(currentUserId, vis);
      } catch {
        // Non-blocking
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUserId, refreshPresence]);

  // Real-time Supabase Presence channel + heartbeat loop
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const channelKey = currentUserId || `guest-${Math.random().toString(36).slice(2, 10)}`;
    const channel = supabase.channel('ggd-online-presence', {
      config: {
        presence: {
          key: channelKey,
        },
      },
    });
    channelRef.current = channel;

    const syncRealtimeMembers = () => {
      try {
        const state = channel.presenceState() as Record<string, Array<{ user_id?: string }>>;
        const nextOnline = new Set<string>();
        for (const [key, metas] of Object.entries(state || {})) {
          if (Array.isArray(metas) && metas.length > 0) {
            for (const m of metas) {
              if (m?.user_id) nextOnline.add(m.user_id);
            }
          }
          if (!key.startsWith('guest-') && Array.isArray(metas) && metas.length > 0) {
            nextOnline.add(key);
          }
        }
        setRealtimeOnlineIds(nextOnline);
      } catch {
        // Non-blocking
      }
    };

    channel
      .on('presence', { event: 'sync' }, syncRealtimeMembers)
      .on('presence', { event: 'join' }, syncRealtimeMembers)
      .on('presence', { event: 'leave' }, syncRealtimeMembers)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && currentUserId && myVisibilityRef.current === 'online') {
          try {
            await channel.track({
              user_id: currentUserId,
              status: 'online',
              updated_at: new Date().toISOString(),
            });
          } catch {}
        }
      });

    if (currentUserId && myVisibilityRef.current === 'online') {
      void sendHeartbeat(currentUserId).then(() => refreshPresence());
    }

    const heartbeatTimer = window.setInterval(() => {
      if (currentUserId && myVisibilityRef.current === 'online') {
        void sendHeartbeat(currentUserId);
      }
      void refreshPresence();
    }, PRESENCE_HEARTBEAT_INTERVAL_MS);

    const handleVisibility = () => {
      if (!document.hidden) {
        if (currentUserId && myVisibilityRef.current === 'online') {
          void sendHeartbeat(currentUserId);
        }
        void refreshPresence();
      }
    };

    const handlePageHide = () => {
      if (!currentUserId) return;
      void (async () => {
        try {
          const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
          if (headers.Authorization) {
            fetch('/api/presence/disconnect', {
              method: 'POST',
              headers,
              body: JSON.stringify({}),
              keepalive: true,
            }).catch(() => {});
          }
        } catch {}
      })();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      channelRef.current = null;
      try {
        void channel.untrack();
      } catch {}
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, refreshPresence, sendHeartbeat]);

  const setMyVisibility = useCallback(
    async (next: PresenceVisibility): Promise<boolean> => {
      const normalized = normalizePresenceVisibility(next);
      const uid = currentUserIdRef.current;

      myVisibilityRef.current = normalized;
      setMyVisibilityState(normalized);
      if (uid) {
        writeStoredVisibility(uid, normalized);
      }

      // Immediately update local sets for crisp feedback
      if (uid) {
        if (normalized === 'offline') {
          setOfflineOverrideIds((prev) => new Set([...Array.from(prev), uid]));
          setServerOnlineIds((prev) => {
            const copy = new Set(prev);
            copy.delete(uid);
            return copy;
          });
          setRealtimeOnlineIds((prev) => {
            const copy = new Set(prev);
            copy.delete(uid);
            return copy;
          });
        } else {
          setOfflineOverrideIds((prev) => {
            const copy = new Set(prev);
            copy.delete(uid);
            return copy;
          });
          setServerOnlineIds((prev) => new Set([...Array.from(prev), uid]));
        }
      }

      // Sync Supabase Realtime Presence
      const ch = channelRef.current;
      if (ch && uid) {
        try {
          if (normalized === 'online') {
            await ch.track({
              user_id: uid,
              status: 'online',
              updated_at: new Date().toISOString(),
            });
          } else {
            await ch.untrack();
          }
        } catch {}
      }

      if (!uid) return true;

      setSavingVisibility(true);
      try {
        const headers = await getSupabaseAuthHeaders({ 'Content-Type': 'application/json' });
        if (!headers.Authorization) return false;
        const resp = await fetch('/api/presence/settings', {
          method: 'POST',
          headers,
          body: JSON.stringify({ visibility: normalized }),
        });
        await refreshPresence();
        return resp.ok;
      } catch {
        return false;
      } finally {
        setSavingVisibility(false);
      }
    },
    [refreshPresence]
  );

  const onlineUserIds = useMemo(() => {
    const combined = new Set<string>();
    for (const id of serverOnlineIds) {
      if (!offlineOverrideIds.has(id)) combined.add(id);
    }
    for (const id of realtimeOnlineIds) {
      if (!offlineOverrideIds.has(id)) combined.add(id);
    }
    if (currentUserId) {
      if (myVisibility === 'online') {
        combined.add(currentUserId);
      } else {
        combined.delete(currentUserId);
      }
    }
    return combined;
  }, [serverOnlineIds, realtimeOnlineIds, offlineOverrideIds, currentUserId, myVisibility]);

  const isUserOnline = useCallback(
    (userId?: string | null): boolean => {
      if (!userId) return false;
      if (userId === currentUserId) {
        return myVisibility === 'online';
      }
      if (offlineOverrideIds.has(userId)) return false;
      return onlineUserIds.has(userId);
    },
    [currentUserId, myVisibility, offlineOverrideIds, onlineUserIds]
  );

  const getUserPresence = useCallback(
    (userId?: string | null): ResolvedUserPresence => {
      const online = isUserOnline(userId);
      const vis: PresenceVisibility =
        userId && userId === currentUserId
          ? myVisibility
          : userId && offlineOverrideIds.has(userId)
          ? 'offline'
          : 'online';

      return {
        isOnline: online,
        label: online ? 'Online' : 'Offline',
        visibility: vis,
        lastSeenAt: userId ? lastSeenByUser[userId] || null : null,
      };
    },
    [currentUserId, isUserOnline, lastSeenByUser, myVisibility, offlineOverrideIds]
  );

  const value = useMemo<PresenceContextValue>(
    () => ({
      currentUserId,
      myVisibility,
      isSelfOnline: Boolean(currentUserId && myVisibility === 'online'),
      savingVisibility,
      onlineUserIds,
      onlineCount: onlineUserIds.size,
      isUserOnline,
      getUserPresence,
      setMyVisibility,
      refreshPresence,
    }),
    [
      currentUserId,
      myVisibility,
      savingVisibility,
      onlineUserIds,
      isUserOnline,
      getUserPresence,
      setMyVisibility,
      refreshPresence,
    ]
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
};

export const usePresence = (): PresenceContextValue => {
  return useContext(PresenceContext);
};
