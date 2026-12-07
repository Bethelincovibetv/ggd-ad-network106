export type PresenceVisibility = 'online' | 'offline';

export interface PresenceRecord {
  userId: string;
  visibility: PresenceVisibility;
  isConnected: boolean;
  lastSeenAt: string;
  displayName?: string;
  avatarUrl?: string;
}

export interface ResolvedUserPresence {
  isOnline: boolean;
  label: 'Online' | 'Offline';
  visibility: PresenceVisibility;
  lastSeenAt: string | null;
}

export const PRESENCE_HEARTBEAT_INTERVAL_MS = 30_000;
export const PRESENCE_TTL_MS = 95_000;

export function normalizePresenceVisibility(value: unknown): PresenceVisibility {
  return value === 'offline' ? 'offline' : 'online';
}

export function isPresenceFresh(lastSeenAt?: string | null, nowMs = Date.now(), ttlMs = PRESENCE_TTL_MS): boolean {
  if (!lastSeenAt) return false;
  const parsed = Date.parse(lastSeenAt);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed <= ttlMs;
}

/**
 * Computes whether a user is effectively online to other members.
 * - Default visibility is always 'online'.
 * - If a user explicitly sets their setting to 'offline', they always appear Offline.
 * - Otherwise they appear Online when connected (live realtime presence or fresh heartbeat).
 */
export function resolveEffectiveOnlineStatus(
  record: Partial<PresenceRecord> | null | undefined,
  options?: {
    inRealtimeChannel?: boolean;
    nowMs?: number;
    ttlMs?: number;
  }
): ResolvedUserPresence {
  const visibility = normalizePresenceVisibility(record?.visibility);
  const lastSeenAt = typeof record?.lastSeenAt === 'string' ? record.lastSeenAt : null;

  if (visibility === 'offline') {
    return {
      isOnline: false,
      label: 'Offline',
      visibility: 'offline',
      lastSeenAt,
    };
  }

  const inRealtime = Boolean(options?.inRealtimeChannel);
  const freshHeartbeat =
    record?.isConnected !== false &&
    isPresenceFresh(lastSeenAt, options?.nowMs ?? Date.now(), options?.ttlMs ?? PRESENCE_TTL_MS);

  const isOnline = inRealtime || freshHeartbeat;

  return {
    isOnline,
    label: isOnline ? 'Online' : 'Offline',
    visibility,
    lastSeenAt,
  };
}
