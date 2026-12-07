import { describe, expect, it } from 'vitest';
import {
  PRESENCE_TTL_MS,
  isPresenceFresh,
  normalizePresenceVisibility,
  resolveEffectiveOnlineStatus,
} from './presence';

describe('Online / Offline presence helpers', () => {
  it('defaults visibility to online unless explicitly set to offline', () => {
    expect(normalizePresenceVisibility(undefined)).toBe('online');
    expect(normalizePresenceVisibility(null)).toBe('online');
    expect(normalizePresenceVisibility('')).toBe('online');
    expect(normalizePresenceVisibility('online')).toBe('online');
    expect(normalizePresenceVisibility('offline')).toBe('offline');
  });

  it('marks users Online when visibility is online and connected via realtime or fresh heartbeat', () => {
    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    const freshIso = new Date(now - 20_000).toISOString();

    expect(isPresenceFresh(freshIso, now)).toBe(true);

    const fromHeartbeat = resolveEffectiveOnlineStatus(
      { userId: 'u1', visibility: 'online', isConnected: true, lastSeenAt: freshIso },
      { nowMs: now }
    );
    expect(fromHeartbeat.isOnline).toBe(true);
    expect(fromHeartbeat.label).toBe('Online');

    const fromRealtime = resolveEffectiveOnlineStatus(
      { userId: 'u2' },
      { inRealtimeChannel: true, nowMs: now }
    );
    expect(fromRealtime.isOnline).toBe(true);
    expect(fromRealtime.label).toBe('Online');
  });

  it('always shows Offline when user explicitly sets visibility to offline', () => {
    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    const freshIso = new Date(now - 5_000).toISOString();

    const status = resolveEffectiveOnlineStatus(
      { userId: 'u3', visibility: 'offline', isConnected: true, lastSeenAt: freshIso },
      { inRealtimeChannel: true, nowMs: now }
    );
    expect(status.isOnline).toBe(false);
    expect(status.label).toBe('Offline');
    expect(status.visibility).toBe('offline');
  });

  it('marks stale heartbeats or disconnected users as Offline', () => {
    const now = Date.UTC(2026, 11, 7, 12, 0, 0);
    const expiredIso = new Date(now - PRESENCE_TTL_MS - 1_000).toISOString();

    expect(isPresenceFresh(expiredIso, now)).toBe(false);

    const expired = resolveEffectiveOnlineStatus(
      { userId: 'u4', visibility: 'online', isConnected: true, lastSeenAt: expiredIso },
      { nowMs: now }
    );
    expect(expired.isOnline).toBe(false);
    expect(expired.label).toBe('Offline');

    const disconnected = resolveEffectiveOnlineStatus(
      { userId: 'u5', visibility: 'online', isConnected: false, lastSeenAt: new Date(now).toISOString() },
      { nowMs: now }
    );
    expect(disconnected.isOnline).toBe(false);
    expect(disconnected.label).toBe('Offline');
  });
});
