import { supabase } from '@/integrations/supabase/client';
import { getSupabaseAuthHeaders } from '@/lib/supabaseAuthHeaders';
import { isSupabaseMissingSchemaError } from '@/lib/withdrawalSchedule';
import { safeStorage } from '@/utils/safeStorage';
import {
  normalizeCountryName,
  normalizeNigerianLga,
  normalizeNigerianState,
  parseReverseGeocodeResult,
  type ReverseGeocodePrecision,
} from '@/utils/nigerianLgas';

export type LocationSource = 'manual' | 'gps_detected' | 'gps_detected_edited';

export interface UserLocationData {
  country: string;
  state: string;
  lga: string;
  city: string;
  street_address: string;
  latitude: number | null;
  longitude: number | null;
  location_precision: ReverseGeocodePrecision;
  location_source: LocationSource;
  updated_at?: string | null;
}

export type DetectLocationResult =
  | {
      ok: true;
      location: UserLocationData;
      displayLabel: string;
    }
  | {
      ok: false;
      errorCode:
        | 'UNSUPPORTED'
        | 'PERMISSION_DENIED'
        | 'POSITION_UNAVAILABLE'
        | 'TIMEOUT'
        | 'REVERSE_GEOCODE_FAILED';
      message: string;
    };

const PENDING_LOCATION_PREFIX = 'ggd_pending_signup_location_';

export function createEmptyUserLocation(defaultCountry = 'Nigeria'): UserLocationData {
  return {
    country: defaultCountry,
    state: '',
    lga: '',
    city: '',
    street_address: '',
    latitude: null,
    longitude: null,
    location_precision: 'manual',
    location_source: 'manual',
    updated_at: null,
  };
}

export function normalizeUserLocationData(
  input: Partial<UserLocationData> | null | undefined,
): UserLocationData {
  const country = normalizeCountryName(input?.country || 'Nigeria');
  const rawState = String(input?.state || '').trim();
  const state =
    country === 'Nigeria'
      ? normalizeNigerianState(rawState) || rawState
      : rawState;
  const rawLga = String(input?.lga || '').trim();
  const lga =
    country === 'Nigeria' && state
      ? normalizeNigerianLga(state, rawLga)
      : rawLga;
  const city = String(input?.city || '').trim();
  const street_address = String(input?.street_address || '').trim();
  const latitude =
    typeof input?.latitude === 'number' && Number.isFinite(input.latitude)
      ? Number(input.latitude.toFixed(6))
      : null;
  const longitude =
    typeof input?.longitude === 'number' && Number.isFinite(input.longitude)
      ? Number(input.longitude.toFixed(6))
      : null;

  const location_precision: ReverseGeocodePrecision = input?.location_precision || 'manual';
  const location_source: LocationSource = input?.location_source || 'manual';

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
    updated_at: input?.updated_at ?? null,
  };
}

/**
 * Formats a safe public regional location string from general user profile location
 * fields (city, LGA, state, country), excluding private street_address and GPS coords.
 */
export function formatPublicLocationLabel(
  loc:
    | {
        country?: string | null;
        state?: string | null;
        lga?: string | null;
        city?: string | null;
      }
    | null
    | undefined,
): string | null {
  if (!loc) return null;
  const parts: string[] = [];
  const pushUnique = (val?: string | null) => {
    const clean = typeof val === 'string' ? val.trim() : '';
    if (!clean) return;
    if (!parts.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      parts.push(clean);
    }
  };

  pushUnique(loc.city);
  pushUnique(loc.lga);
  pushUnique(loc.state);

  const country = typeof loc.country === 'string' ? loc.country.trim() : '';
  if (parts.length === 0) {
    pushUnique(country);
  } else if (country && country.toLowerCase() !== 'nigeria') {
    pushUnique(country);
  }

  const joined = parts.join(', ').slice(0, 120).trim();
  return joined || null;
}

async function fetchReverseGeocode(lat: number, lng: number) {
  // 1. Try same-origin authenticated/proxy backend endpoint first
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch(
        `/api/location/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
        { signal: controller.signal },
      );
      if (resp.ok) {
        const json = await resp.json();
        if (json?.success && json?.location) {
          return json.location;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fall through to direct OpenStreetMap Nominatim lookup
  }

  // 2. Fallback direct client reverse-geocode lookup (OpenStreetMap Nominatim)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat),
      )}&lon=${encodeURIComponent(String(lng))}&addressdetails=1&zoom=18&accept-language=en`;
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      if (!json || json.error || !json.address) return null;
      return parseReverseGeocodeResult(json, { latitude: lat, longitude: lng });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/**
 * Explicitly requests browser geolocation ONLY when triggered by the user,
 * then reverse-geocodes GPS coordinates into readable Country / State / LGA / City / Street Address.
 * Never silently tracks in the background and never fabricates an address if permission fails.
 */
export async function detectUserLocation(): Promise<DetectLocationResult> {
  if (typeof window === 'undefined' || !('geolocation' in navigator) || !navigator.geolocation) {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED',
      message: 'Location detection is not supported on this browser. Please select your state and area manually.',
    };
  }

  const coords = await new Promise<{ latitude: number; longitude: number } | DetectLocationResult>(
    (resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        (err) => {
          if (err.code === 1) {
            resolve({
              ok: false,
              errorCode: 'PERMISSION_DENIED',
              message:
                'Location permission was denied. You can allow location access in your browser settings or select your location manually below.',
            });
          } else if (err.code === 3) {
            resolve({
              ok: false,
              errorCode: 'TIMEOUT',
              message: 'Location detection timed out. Please try again or enter your location manually.',
            });
          } else {
            resolve({
              ok: false,
              errorCode: 'POSITION_UNAVAILABLE',
              message: 'Your device location could not be determined. Please select your location manually.',
            });
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        },
      );
    },
  );

  if ('ok' in coords && coords.ok === false) {
    return coords;
  }

  const { latitude, longitude } = coords as { latitude: number; longitude: number };
  const parsed = await fetchReverseGeocode(latitude, longitude);

  if (!parsed || (!parsed.state && !parsed.city && !parsed.lga && !parsed.street_address)) {
    return {
      ok: false,
      errorCode: 'REVERSE_GEOCODE_FAILED',
      message:
        'Coordinates were obtained, but a readable street/state address could not be resolved right now. Please select your state and area manually.',
    };
  }

  const location = normalizeUserLocationData({
    country: parsed.country || 'Nigeria',
    state: parsed.state || '',
    lga: parsed.lga || '',
    city: parsed.city || '',
    street_address: parsed.street_address || '',
    latitude: parsed.latitude ?? latitude,
    longitude: parsed.longitude ?? longitude,
    location_precision: parsed.precision || 'area_only',
    location_source: 'gps_detected',
  });

  return {
    ok: true,
    location,
    displayLabel:
      parsed.display_label ||
      [location.street_address, location.city, location.lga, location.state, location.country]
        .filter(Boolean)
        .join(', '),
  };
}

export async function loadUserLocation(userId: string): Promise<UserLocationData> {
  const base = createEmptyUserLocation('Nigeria');
  if (!userId) return base;

  let profileLocation: Partial<UserLocationData> = {};
  let privateLocation: Partial<UserLocationData> = {};
  let serverLocation: Partial<UserLocationData> = {};

  try {
    const { data, error } = await (supabase
      .from('profiles')
      .select('country, state, lga, city')
      .eq('user_id', userId)
      .maybeSingle() as any);

    if (error && isSupabaseMissingSchemaError(error)) {
      const { data: fallbackData } = await supabase
        .from('profiles')
        .select('state')
        .eq('user_id', userId)
        .maybeSingle();
      if (fallbackData) {
        profileLocation = { state: fallbackData.state || '' };
      }
    } else if (data) {
      profileLocation = {
        country: data.country || 'Nigeria',
        state: data.state || '',
        lga: data.lga || '',
        city: data.city || '',
      };
    }
  } catch {
    // Non-blocking
  }

  try {
    const { data: privData } = await ((supabase as any)
      .from('user_private_locations')
      .select('street_address, latitude, longitude, location_precision, location_source, updated_at')
      .eq('user_id', userId)
      .maybeSingle());
    if (privData) {
      privateLocation = {
        street_address: privData.street_address || '',
        latitude: privData.latitude ?? null,
        longitude: privData.longitude ?? null,
        location_precision: privData.location_precision || 'manual',
        location_source: privData.location_source || 'manual',
        updated_at: privData.updated_at || null,
      };
    }
  } catch {
    // Ignore when private table is not yet migrated
  }

  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/profile/location', { headers });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json?.location) {
        serverLocation = json.location;
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return normalizeUserLocationData({
    country: profileLocation.country || serverLocation.country || 'Nigeria',
    state: profileLocation.state || serverLocation.state || '',
    lga: profileLocation.lga || serverLocation.lga || '',
    city: profileLocation.city || serverLocation.city || '',
    street_address: privateLocation.street_address || serverLocation.street_address || '',
    latitude: privateLocation.latitude ?? serverLocation.latitude ?? null,
    longitude: privateLocation.longitude ?? serverLocation.longitude ?? null,
    location_precision:
      privateLocation.location_precision || serverLocation.location_precision || 'manual',
    location_source: privateLocation.location_source || serverLocation.location_source || 'manual',
    updated_at: privateLocation.updated_at || serverLocation.updated_at || null,
  });
}

export async function saveUserLocation(
  userId: string,
  locationInput: Partial<UserLocationData>,
): Promise<{
  saved: UserLocationData;
  persistedToSupabase: boolean;
  persistedPrivateToServer: boolean;
}> {
  const clean = normalizeUserLocationData(locationInput);
  if (!clean.country) {
    throw new Error('Please select your country.');
  }
  if (!clean.state) {
    throw new Error('Please select or enter your state.');
  }

  let persistedToSupabase = false;
  let persistedPrivateToServer = false;
  const nowIso = new Date().toISOString();

  const derivedPublicLocation = formatPublicLocationLabel(clean);

  // 1. Save ONLY non-sensitive regional fields (country, state, lga, city, business_location) on public.profiles
  const { error: profErr } = await (supabase
    .from('profiles')
    .update({
      country: clean.country,
      state: clean.state,
      lga: clean.lga || null,
      city: clean.city || null,
      business_location: derivedPublicLocation,
    } as any)
    .eq('user_id', userId));

  if (profErr) {
    if (isSupabaseMissingSchemaError(profErr)) {
      const { error: stateErr } = await supabase
        .from('profiles')
        .update({
          state: clean.state,
          business_location: derivedPublicLocation,
        })
        .eq('user_id', userId);
      if (!stateErr) {
        persistedToSupabase = true;
      }
    } else {
      throw new Error(profErr.message || 'Could not update your profile location.');
    }
  } else {
    persistedToSupabase = true;
  }

  // Keep business_profiles public regional address/state synced if user owns a business profile
  try {
    const { data: existingBP } = await (supabase.from('business_profiles') as any)
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    if (existingBP?.id) {
      await (supabase.from('business_profiles') as any)
        .update({
          address: derivedPublicLocation,
          state: clean.state,
        })
        .eq('id', existingBP.id);
    }
  } catch {
    // Non-blocking mirror to business_profiles
  }

  // 2. Save private street_address + coordinates to user_private_locations
  try {
    const { error: privErr } = await ((supabase as any)
      .from('user_private_locations')
      .upsert(
        {
          user_id: userId,
          street_address: clean.street_address || null,
          latitude: clean.latitude,
          longitude: clean.longitude,
          location_precision: clean.location_precision,
          location_source: clean.location_source,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' },
      ));
    if (!privErr) {
      persistedPrivateToServer = true;
    }
  } catch {
    // Pre-migration fallback continues below
  }

  // 3. Mirror to authenticated server endpoint (/api/profile/location)
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/profile/location', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(clean),
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) {
        persistedPrivateToServer = true;
      }
    }
  } catch {
    // Non-blocking if profiles already succeeded
  }

  if (!persistedToSupabase && !persistedPrivateToServer) {
    throw new Error('Could not save your location right now. Please try again.');
  }

  return {
    saved: { ...clean, updated_at: nowIso },
    persistedToSupabase,
    persistedPrivateToServer,
  };
}

export function storePendingSignupLocation(userId: string, location: UserLocationData): void {
  if (!userId) return;
  try {
    safeStorage.setItem(`${PENDING_LOCATION_PREFIX}${userId}`, JSON.stringify(location));
  } catch {
    // Non-blocking
  }
}

export async function consumeAndSyncPendingSignupLocation(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const key = `${PENDING_LOCATION_PREFIX}${userId}`;
    const raw = safeStorage.getItem(key);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const normalized = normalizeUserLocationData(parsed);
    if (!normalized.state) {
      safeStorage.removeItem(key);
      return false;
    }
    await saveUserLocation(userId, normalized);
    safeStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Pure projection helper ensuring public profile shapes expose only regional state/area fields
 * and NEVER leak exact street_address or raw GPS coordinates.
 */
export function extractPublicProfileLocationFields(profile: Record<string, any> | null | undefined): {
  country: string | null;
  state: string | null;
  lga: string | null;
  city: string | null;
} {
  return {
    country: profile?.country ?? null,
    state: profile?.state ?? null,
    lga: profile?.lga ?? null,
    city: profile?.city ?? null,
  };
}
