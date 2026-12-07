import { afterEach, describe, expect, it, vi } from 'vitest';
import { NIGERIAN_STATES } from '@/utils/nigerianStates';
import {
  NIGERIAN_LGAS_BY_STATE,
  getLgasForState,
  normalizeNigerianLga,
  normalizeNigerianState,
  parseReverseGeocodeResult,
} from '@/utils/nigerianLgas';
import {
  detectUserLocation,
  extractPublicProfileLocationFields,
  formatPublicLocationLabel,
  normalizeUserLocationData,
} from '@/services/locationService';
import { sanitizeUserLocationInput } from '@/server/locationRoutes';

describe('Nigerian states, LGAs, and location normalization', () => {
  it('covers all 36 Nigerian states plus FCT Abuja with LGA lists for each', () => {
    expect(NIGERIAN_STATES).toHaveLength(37);
    expect(NIGERIAN_STATES).toContain('Lagos');
    expect(NIGERIAN_STATES).toContain('Imo');
    expect(NIGERIAN_STATES).toContain('FCT Abuja');

    for (const state of NIGERIAN_STATES) {
      const lgas = getLgasForState(state);
      expect(lgas.length).toBeGreaterThan(0);
      expect(NIGERIAN_LGAS_BY_STATE[state]).toBeDefined();
    }
  });

  it('normalizes reverse-geocoder state and LGA variants to canonical values', () => {
    expect(normalizeNigerianState('Lagos State')).toBe('Lagos');
    expect(normalizeNigerianState('Federal Capital Territory')).toBe('FCT Abuja');
    expect(normalizeNigerianState('Abuja')).toBe('FCT Abuja');
    expect(normalizeNigerianState('Akwa-Ibom State')).toBe('Akwa Ibom');
    expect(normalizeNigerianState('Imo State')).toBe('Imo');

    expect(normalizeNigerianLga('Lagos', 'Eti Osa LGA')).toBe('Eti-Osa');
    expect(normalizeNigerianLga('FCT Abuja', 'Abuja Municipal Area Council')).toBe(
      'Municipal Area Council (AMAC)',
    );
    expect(normalizeNigerianLga('Imo', 'Owerri')).toBe('Owerri Municipal');
  });

  it('parses street-level Nominatim reverse-geocode payload accurately', () => {
    const parsed = parseReverseGeocodeResult(
      {
        address: {
          house_number: '23A',
          road: 'Adebayo Doherty Road',
          suburb: 'Lekki Phase 1',
          county: 'Eti Osa',
          state: 'Lagos State',
          country: 'Nigeria',
          country_code: 'ng',
        },
      },
      { latitude: 6.4474, longitude: 3.4723 },
    );

    expect(parsed.country).toBe('Nigeria');
    expect(parsed.state).toBe('Lagos');
    expect(parsed.lga).toBe('Eti-Osa');
    expect(parsed.city).toBe('Lekki Phase 1');
    expect(parsed.street_address).toBe('23A Adebayo Doherty Road');
    expect(parsed.precision).toBe('street_address');
  });

  it('never fabricates a street address when reverse geocoding returns only area/state', () => {
    const parsed = parseReverseGeocodeResult(
      {
        display_name: 'Owerri Municipal, Imo State, Nigeria',
        address: {
          city: 'Owerri',
          state: 'Imo State',
          country: 'Nigeria',
          country_code: 'ng',
        },
      },
      { latitude: 5.4836, longitude: 7.0332 },
    );

    expect(parsed.state).toBe('Imo');
    expect(parsed.lga).toBe('Owerri Municipal');
    expect(parsed.street_address).toBe('');
    expect(parsed.precision).toBe('area_only');
  });
});

describe('User geolocation detection, permission denial fallback, and privacy isolation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles denied browser geolocation permission gracefully without pretending detection succeeded', async () => {
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, error: PositionErrorCallback) => {
          error({ code: 1, message: 'User denied Geolocation' } as GeolocationPositionError);
        },
      },
    });

    const result = await detectUserLocation();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errorCode).toBe('PERMISSION_DENIED');
      expect(result.message.toLowerCase()).toContain('denied');
    }
  });

  it('populates country, state, lga, city, and street address when GPS + reverse geocode succeed', async () => {
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) => {
          success({
            coords: { latitude: 6.4474, longitude: 3.4723 } as GeolocationCoordinates,
            timestamp: Date.now(),
          } as GeolocationPosition);
        },
      },
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          location: {
            country: 'Nigeria',
            state: 'Lagos',
            lga: 'Eti-Osa',
            city: 'Lekki Phase 1',
            street_address: '23A Adebayo Doherty Road',
            latitude: 6.4474,
            longitude: 3.4723,
            precision: 'street_address',
            display_label: '23A Adebayo Doherty Road, Lekki Phase 1, Eti-Osa, Lagos, Nigeria',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await detectUserLocation();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.location.country).toBe('Nigeria');
      expect(result.location.state).toBe('Lagos');
      expect(result.location.lga).toBe('Eti-Osa');
      expect(result.location.city).toBe('Lekki Phase 1');
      expect(result.location.street_address).toBe('23A Adebayo Doherty Road');
      expect(result.location.location_source).toBe('gps_detected');
    }
  });

  it('normalizes manual state changes and server location payloads cleanly', () => {
    const manual = normalizeUserLocationData({
      country: 'Nigeria',
      state: 'Imo State',
      lga: 'Owerri',
      city: 'Owerri',
      street_address: '12 Wetheral Road',
      location_source: 'gps_detected_edited',
    });

    expect(manual.state).toBe('Imo');
    expect(manual.lga).toBe('Owerri Municipal');
    expect(manual.location_source).toBe('gps_detected_edited');

    const serverClean = sanitizeUserLocationInput({
      country: 'Nigeria',
      state: 'Federal Capital Territory',
      lga: 'Abuja Municipal',
      city: 'Wuse II',
      street_address: 'Plot 42 Aminu Kano Crescent',
      latitude: 9.0765,
      longitude: 7.4786,
      location_precision: 'street_address',
      location_source: 'gps_detected',
    });

    expect(serverClean.state).toBe('FCT Abuja');
    expect(serverClean.lga).toBe('Municipal Area Council (AMAC)');
    expect(serverClean.latitude).toBe(9.0765);
  });

  it('keeps street_address and GPS coordinates out of public profile projections', () => {
    const pub = extractPublicProfileLocationFields({
      country: 'Nigeria',
      state: 'Lagos',
      lga: 'Eti-Osa',
      city: 'Lekki',
      street_address: '23A Adebayo Doherty Road',
      latitude: 6.4474,
      longitude: 3.4723,
    });

    expect(pub).toEqual({
      country: 'Nigeria',
      state: 'Lagos',
      lga: 'Eti-Osa',
      city: 'Lekki',
    });
    expect('street_address' in pub).toBe(false);
    expect('latitude' in pub).toBe(false);
    expect('longitude' in pub).toBe(false);
  });

  it('derives public business location cleanly from general profile location without private street_address', () => {
    expect(
      formatPublicLocationLabel({
        city: 'Lekki',
        lga: 'Eti-Osa',
        state: 'Lagos',
        country: 'Nigeria',
      }),
    ).toBe('Lekki, Eti-Osa, Lagos');

    // Deduplicates matching city and state
    expect(
      formatPublicLocationLabel({
        city: 'Owerri',
        lga: 'Owerri Municipal',
        state: 'Imo',
        country: 'Nigeria',
      }),
    ).toBe('Owerri, Owerri Municipal, Imo');

    // Preserves non-Nigeria country while returning null when empty
    expect(
      formatPublicLocationLabel({
        city: 'Accra',
        state: 'Greater Accra',
        country: 'Ghana',
      }),
    ).toBe('Accra, Greater Accra, Ghana');

    expect(formatPublicLocationLabel({})).toBeNull();
  });
});
