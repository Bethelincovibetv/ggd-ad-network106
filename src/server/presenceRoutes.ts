import type { Express, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import type { TaskBankRouteDeps } from './taskBankRoutes';
import {
  normalizePresenceVisibility,
  resolveEffectiveOnlineStatus,
  type PresenceRecord,
  type PresenceVisibility,
} from '../lib/presence';

const DATA_DIR = path.resolve(process.cwd(), 'uploads');
const PRESENCE_FILE = path.join(DATA_DIR, '.user_presence.json');

let presenceStoreCache: Record<string, PresenceRecord> | null = null;

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Non-blocking
  }
}

function getPresenceStore(): Record<string, PresenceRecord> {
  if (!presenceStoreCache) {
    ensureDataDir();
    try {
      if (fs.existsSync(PRESENCE_FILE)) {
        const raw = fs.readFileSync(PRESENCE_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          presenceStoreCache = parsed as Record<string, PresenceRecord>;
          return presenceStoreCache;
        }
      }
    } catch {
      // Fallback to empty store
    }
    presenceStoreCache = {};
  }
  return presenceStoreCache;
}

function persistPresenceStore(store: Record<string, PresenceRecord>): void {
  try {
    ensureDataDir();
    const tmpPath = `${PRESENCE_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, PRESENCE_FILE);
  } catch {
    // Keep in-memory store functional if disk write fails
  }
}

function sanitizeOptionalText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
  return trimmed || undefined;
}

export function registerPresenceRoutes(
  app: Express,
  deps: Pick<TaskBankRouteDeps, 'verifyServerUserToken'>
): void {
  const { verifyServerUserToken } = deps;

  // GET /api/presence — returns current online/offline map across known members
  app.get('/api/presence', (req: Request, res: Response) => {
    const store = getPresenceStore();
    const nowMs = Date.now();
    const rawIds = typeof req.query.ids === 'string' ? req.query.ids : '';
    const requestedIds = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 300);

    const targetIds = requestedIds.length > 0 ? requestedIds : Object.keys(store);
    const onlineUserIds: string[] = [];
    const offlineOverrideIds: string[] = [];
    const statuses: Record<
      string,
      {
        userId: string;
        isOnline: boolean;
        visibility: PresenceVisibility;
        lastSeenAt: string | null;
      }
    > = {};

    for (const uid of targetIds) {
      const record = store[uid];
      const resolved = resolveEffectiveOnlineStatus(record, { nowMs });
      if (resolved.isOnline) {
        onlineUserIds.push(uid);
      }
      if (resolved.visibility === 'offline') {
        offlineOverrideIds.push(uid);
      }
      statuses[uid] = {
        userId: uid,
        isOnline: resolved.isOnline,
        visibility: resolved.visibility,
        lastSeenAt: resolved.lastSeenAt,
      };
    }

    return res.json({
      success: true,
      onlineUserIds,
      offlineOverrideIds,
      statuses,
      serverTime: new Date(nowMs).toISOString(),
    });
  });

  // GET /api/presence/me — returns current user's visibility setting (defaults to 'online')
  app.get('/api/presence/me', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const store = getPresenceStore();
    const existing = store[auth.userId];
    const visibility: PresenceVisibility = normalizePresenceVisibility(existing?.visibility);
    const resolved = resolveEffectiveOnlineStatus(existing);

    return res.json({
      success: true,
      userId: auth.userId,
      visibility,
      isOnline: resolved.isOnline,
      lastSeenAt: existing?.lastSeenAt || null,
    });
  });

  // POST /api/presence/settings — update user's online/offline visibility preference
  app.post('/api/presence/settings', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const store = getPresenceStore();
    const existing = store[auth.userId];
    const nextVisibility = normalizePresenceVisibility(req.body?.visibility);
    const nowIso = new Date().toISOString();

    const updated: PresenceRecord = {
      userId: auth.userId,
      visibility: nextVisibility,
      isConnected: nextVisibility === 'online',
      lastSeenAt: nowIso,
      displayName: sanitizeOptionalText(req.body?.displayName, 120) || existing?.displayName,
      avatarUrl: sanitizeOptionalText(req.body?.avatarUrl, 500) || existing?.avatarUrl,
    };

    store[auth.userId] = updated;
    persistPresenceStore(store);

    return res.json({
      success: true,
      userId: auth.userId,
      visibility: updated.visibility,
      isOnline: updated.visibility === 'online',
      lastSeenAt: updated.lastSeenAt,
    });
  });

  // POST /api/presence/heartbeat — mark user actively connected (respects 'offline' setting)
  app.post('/api/presence/heartbeat', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const store = getPresenceStore();
    const existing = store[auth.userId];
    const visibility = normalizePresenceVisibility(existing?.visibility);
    const nowIso = new Date().toISOString();

    const updated: PresenceRecord = {
      userId: auth.userId,
      visibility,
      isConnected: visibility === 'online',
      lastSeenAt: nowIso,
      displayName: sanitizeOptionalText(req.body?.displayName, 120) || existing?.displayName,
      avatarUrl: sanitizeOptionalText(req.body?.avatarUrl, 500) || existing?.avatarUrl,
    };

    store[auth.userId] = updated;
    persistPresenceStore(store);

    return res.json({
      success: true,
      userId: auth.userId,
      visibility: updated.visibility,
      isOnline: updated.visibility === 'online',
      lastSeenAt: updated.lastSeenAt,
    });
  });

  // POST /api/presence/disconnect — mark connection ended when user closes tab or logs out
  app.post('/api/presence/disconnect', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const store = getPresenceStore();
    const existing = store[auth.userId];
    const nowIso = new Date().toISOString();

    store[auth.userId] = {
      userId: auth.userId,
      visibility: normalizePresenceVisibility(existing?.visibility),
      isConnected: false,
      lastSeenAt: nowIso,
      displayName: existing?.displayName,
      avatarUrl: existing?.avatarUrl,
    };
    persistPresenceStore(store);

    return res.json({ success: true });
  });
}
