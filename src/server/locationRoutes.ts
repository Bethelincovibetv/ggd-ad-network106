import type { Express, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import type { TaskBankRouteDeps } from './taskBankRoutes';
import {
  normalizeCountryName,
  normalizeNigerianLga,
  normalizeNigerianState,
  parseReverseGeocodeResult,
} from '../utils/nigerianLgas';

export interface ServerUserLocationRecord {
  user_id: string;
  country: string;
  state: string;
  lga: string;
  city: string;
  street_address: string;
  latitude: number | null;
  longitude: number | null;
  location_precision: string;
  location_source: string;
  updated_at: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'uploads');
const USER_LOCATIONS_FILE = path.join(DATA_DIR, '.user_private_locations.json');

let locationsCache: Record<string, ServerUserLocationRecord> | null = null;

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Non-blocking
  }
}

function getLocationsStore(): Record<string, ServerUserLocationRecord> {
  if (!locationsCache) {
    ensureDataDir();
    try {
      if (fs.existsSync(USER_LOCATIONS_FILE)) {
        const raw = fs.readFileSync(USER_LOCATIONS_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          locationsCache = parsed as Record<string, ServerUserLocationRecord>;
          return locationsCache;
        }
      }
    } catch {
      // Return empty store if unreadable
    }
    locationsCache = {};
  }
  return locationsCache;
}

function saveLocationRecord(record: ServerUserLocationRecord): void {
  ensureDataDir();
  const store = getLocationsStore();
  store[record.user_id] = record;
  const tmpPath = `${USER_LOCATIONS_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, USER_LOCATIONS_FILE);
}

function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function parseFiniteCoord(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return Number(num.toFixed(6));
}

export function sanitizeUserLocationInput(raw: any): Omit<ServerUserLocationRecord, 'user_id' | 'updated_at'> {
  const country = normalizeCountryName(sanitizeText(raw?.country, 80) || 'Nigeria');
  const rawState = sanitizeText(raw?.state, 80);
  const state =
    country === 'Nigeria'
      ? normalizeNigerianState(rawState) || rawState
      : rawState;
  const rawLga = sanitizeText(raw?.lga, 100);
  const lga =
    country === 'Nigeria' && state
      ? normalizeNigerianLga(state, rawLga)
      : rawLga;
  const city = sanitizeText(raw?.city, 100);
  const street_address = sanitizeText(raw?.street_address, 220);
  const latitude = parseFiniteCoord(raw?.latitude, -90, 90);
  const longitude = parseFiniteCoord(raw?.longitude, -180, 180);

  const allowedPrecisions = new Set(['street_address', 'area_only', 'approximate_state_only', 'manual']);
  const rawPrecision = sanitizeText(raw?.location_precision, 40);
  const location_precision = allowedPrecisions.has(rawPrecision) ? rawPrecision : 'manual';

  const allowedSources = new Set(['manual', 'gps_detected', 'gps_detected_edited']);
  const rawSource = sanitizeText(raw?.location_source, 40);
  const location_source = allowedSources.has(rawSource) ? rawSource : 'manual';

  return {
    country,
    state,
    lga,
    city,
    street_address,
    latitude,
    longitude,
    location_precision,
    location_source,
  };
}

export function registerLocationRoutes(app: Express, deps: TaskBankRouteDeps): void {
  const { verifyServerUserToken, getServerSupabaseConfig } = deps;

  // ----------------------------------------------------
  // GET /api/location/reverse-geocode?lat=...&lng=...
  // Server-side OpenStreetMap Nominatim proxy so User-Agent & timeout are clean
  // ----------------------------------------------------
  app.get('/api/location/reverse-geocode', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({
        success: false,
        error: 'Valid latitude and longitude coordinates are required.',
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat),
      )}&lon=${encodeURIComponent(String(lng))}&addressdetails=1&zoom=18&accept-language=en`;

      const nominatimRes = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'GGDAdNetwork/1.0 (https://ggdadnetwork.com)',
          Accept: 'application/json',
        },
      });

      if (!nominatimRes.ok) {
        return res.status(502).json({
          success: false,
          error: 'Reverse geocoding service could not resolve this location right now. Please select your state manually.',
        });
      }

      const payload = await nominatimRes.json();
      if (!payload || payload.error || !payload.address) {
        return res.status(404).json({
          success: false,
          error: 'No readable address was found for these coordinates. Please enter or select your location manually.',
        });
      }

      const parsed = parseReverseGeocodeResult(payload, { latitude: lat, longitude: lng });
      return res.json({
        success: true,
        location: parsed,
      });
    } catch {
      return res.status(504).json({
        success: false,
        error: 'Location address lookup timed out. Please select your state and area manually.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // ----------------------------------------------------
  // GET /api/profile/location
  // Returns the authenticated user's saved regional + private location
  // ----------------------------------------------------
  app.get('/api/profile/location', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const store = getLocationsStore();
    const saved = store[auth.userId] || null;
    return res.json({ success: true, location: saved });
  });

  // ----------------------------------------------------
  // POST /api/profile/location
  // Authenticated save + best-effort Supabase sync for regional & private location
  // ----------------------------------------------------
  app.post('/api/profile/location', async (req: Request, res: Response) => {
    const auth = await verifyServerUserToken(req);
    if (!auth.ok || !auth.userId || !auth.token) {
      return res.status(auth.status).json({ success: false, error: auth.error || 'Unauthorized' });
    }

    const clean = sanitizeUserLocationInput(req.body || {});
    if (!clean.country) {
      return res.status(400).json({ success: false, error: 'Please select your country.' });
    }
    if (!clean.state) {
      return res.status(400).json({ success: false, error: 'Please select or enter your state.' });
    }

    const nowIso = new Date().toISOString();
    const record: ServerUserLocationRecord = {
      user_id: auth.userId,
      ...clean,
      updated_at: nowIso,
    };

    try {
      saveLocationRecord(record);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save location.' });
    }

    let syncedToSupabase = false;
    try {
      const { url: supabaseUrl, key: supabaseKey } = getServerSupabaseConfig();
      const bearer = process.env.SUPABASE_SERVICE_ROLE_KEY || auth.token;

      // Sync ONLY non-sensitive regional fields to public.profiles
      const profilePatch = await fetch(
        `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(auth.userId)}`,
        {
          method: 'PATCH',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${bearer}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            country: record.country,
            state: record.state,
            lga: record.lga || null,
            city: record.city || null,
          }),
        },
      );

      if (profilePatch.ok) {
        syncedToSupabase = true;
      } else {
        // Pre-migration fallback: update guaranteed `state` column alone
        const stateOnlyPatch = await fetch(
          `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(auth.userId)}`,
          {
            method: 'PATCH',
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${bearer}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ state: record.state }),
          },
        );
        syncedToSupabase = stateOnlyPatch.ok;
      }

      // Sync exact street_address & coordinates to strictly private user_private_locations
      await fetch(`${supabaseUrl}/rest/v1/user_private_locations?on_conflict=user_id`, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          user_id: auth.userId,
          street_address: record.street_address || null,
          latitude: record.latitude,
          longitude: record.longitude,
          location_precision: record.location_precision,
          location_source: record.location_source,
          updated_at: nowIso,
        }),
      }).catch(() => {});
    } catch {
      // Pre-migration fallback remains persisted safely in USER_LOCATIONS_FILE
    }

    return res.json({
      success: true,
      location: record,
      syncedToSupabase,
    });
  });
}
