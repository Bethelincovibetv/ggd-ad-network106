import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertCircle, CheckCircle2, Crosshair, Loader2, MapPin } from 'lucide-react';
import { NIGERIAN_STATES } from '@/utils/nigerianStates';
import {
  COUNTRY_OPTIONS,
  getLgasForState,
  normalizeNigerianLga,
  normalizeNigerianState,
} from '@/utils/nigerianLgas';
import {
  detectUserLocation,
  type UserLocationData,
} from '@/services/locationService';

interface LocationFieldsSectionProps {
  value: UserLocationData;
  onChange: (next: UserLocationData) => void;
  idPrefix?: string;
  disabled?: boolean;
  requireState?: boolean;
  compact?: boolean;
}

export const LocationFieldsSection: React.FC<LocationFieldsSectionProps> = ({
  value,
  onChange,
  idPrefix = 'loc',
  disabled = false,
  requireState = false,
  compact = false,
}) => {
  const [detecting, setDetecting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [forceManualLga, setForceManualLga] = useState(false);

  const isNigeria = (value.country || 'Nigeria').trim().toLowerCase() === 'nigeria';
  const availableLgas = useMemo(
    () => (isNigeria && value.state ? getLgasForState(value.state) : []),
    [isNigeria, value.state],
  );

  const isCustomLga =
    forceManualLga ||
    (Boolean(value.lga) &&
      availableLgas.length > 0 &&
      !availableLgas.some((item) => item.toLowerCase() === value.lga.trim().toLowerCase()));

  const handleDetectLocation = async () => {
    setDetecting(true);
    setStatusMessage(null);
    try {
      const result = await detectUserLocation();
      if (!result.ok) {
        setStatusMessage({
          tone: 'error',
          text: result.message,
        });
        return;
      }

      setForceManualLga(false);
      onChange(result.location);

      const summaryParts = [
        result.location.street_address,
        result.location.city,
        result.location.lga,
        result.location.state,
        result.location.country,
      ].filter(Boolean);

      setStatusMessage({
        tone: 'success',
        text:
          summaryParts.length > 0
            ? `Detected: ${summaryParts.join(', ')}. Review or edit any field below.`
            : 'Location detected. Review or complete any remaining fields below.',
      });
    } finally {
      setDetecting(false);
    }
  };

  const nextEditedSource = (prevSource: UserLocationData['location_source']) =>
    prevSource === 'gps_detected' ? 'gps_detected_edited' : prevSource;

  const handleCountryChange = (nextCountry: string) => {
    const nextIsNigeria = nextCountry.trim().toLowerCase() === 'nigeria';
    setForceManualLga(false);
    onChange({
      ...value,
      country: nextCountry,
      state: nextIsNigeria ? normalizeNigerianState(value.state) : '',
      lga: '',
      location_source: nextEditedSource(value.location_source),
      location_precision: 'manual',
      latitude: null,
      longitude: null,
    });
  };

  const handleStateChange = (nextStateRaw: string) => {
    const nextState = isNigeria ? normalizeNigerianState(nextStateRaw) || nextStateRaw : nextStateRaw;
    const stateChanged = nextState !== value.state;
    const nextLgas = isNigeria && nextState ? getLgasForState(nextState) : [];
    const normalizedLga =
      stateChanged
        ? ''
        : isNigeria && nextState
        ? normalizeNigerianLga(nextState, value.lga)
        : value.lga;

    if (stateChanged) {
      setForceManualLga(false);
    }

    onChange({
      ...value,
      state: nextState,
      lga: normalizedLga && nextLgas.length > 0 ? normalizedLga : stateChanged ? '' : value.lga,
      location_source: nextEditedSource(value.location_source),
      ...(stateChanged
        ? {
            latitude: null,
            longitude: null,
            location_precision: 'manual' as const,
          }
        : {}),
    });
  };

  const handleLgaChange = (nextLga: string) => {
    onChange({
      ...value,
      lga: nextLga,
      location_source: nextEditedSource(value.location_source),
    });
  };

  const handleCityChange = (nextCity: string) => {
    onChange({
      ...value,
      city: nextCity,
      location_source: nextEditedSource(value.location_source),
    });
  };

  const handleStreetChange = (nextStreet: string) => {
    onChange({
      ...value,
      street_address: nextStreet,
      location_source: nextEditedSource(value.location_source),
    });
  };

  const selectClass =
    'mt-1 w-full h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div
      className={`rounded-xl border border-border bg-muted/20 ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <MapPin className="h-4 w-4 text-orange-600 shrink-0" />
          <span className="text-xs font-semibold text-foreground">
            Location &amp; State {requireState ? '*' : ''}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || detecting}
          onClick={() => void handleDetectLocation()}
          className="h-9 px-3 text-xs font-semibold gap-1.5 shrink-0"
        >
          {detecting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Detecting...
            </>
          ) : (
            <>
              <Crosshair className="h-3.5 w-3.5 text-orange-600" />
              Detect My Location
            </>
          )}
        </Button>
      </div>

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Used to match you with local state opportunities. Clicking Detect My Location asks your browser once to prefill your address — you can always choose or edit everything manually.
      </p>

      {statusMessage && (
        <div
          role={statusMessage.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] leading-snug ${
            statusMessage.tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
          }`}
        >
          {statusMessage.tone === 'success' ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <Label htmlFor={`${idPrefix}-country`} className="text-xs">
            Country
          </Label>
          <select
            id={`${idPrefix}-country`}
            value={value.country || 'Nigeria'}
            disabled={disabled}
            onChange={(e) => handleCountryChange(e.target.value)}
            className={selectClass}
          >
            {COUNTRY_OPTIONS.map((countryName) => (
              <option key={countryName} value={countryName}>
                {countryName}
              </option>
            ))}
            {value.country &&
              !COUNTRY_OPTIONS.some(
                (item) => item.toLowerCase() === value.country.trim().toLowerCase(),
              ) && <option value={value.country}>{value.country}</option>}
          </select>
        </div>

        <div>
          <Label htmlFor={`${idPrefix}-state`} className="text-xs">
            State {requireState ? '*' : ''}
          </Label>
          {isNigeria ? (
            <select
              id={`${idPrefix}-state`}
              value={value.state || ''}
              disabled={disabled}
              required={requireState}
              onChange={(e) => handleStateChange(e.target.value)}
              className={selectClass}
            >
              <option value="">Select state (36 states + FCT)</option>
              {NIGERIAN_STATES.map((stateName) => (
                <option key={stateName} value={stateName}>
                  {stateName}
                </option>
              ))}
            </select>
          ) : (
            <Input
              id={`${idPrefix}-state`}
              value={value.state || ''}
              disabled={disabled}
              required={requireState}
              onChange={(e) => handleStateChange(e.target.value)}
              placeholder="State / Province / Region"
              maxLength={80}
              className="mt-1 h-10"
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${idPrefix}-lga`} className="text-xs">
              LGA / Area
            </Label>
            {isNigeria && availableLgas.length > 0 && isCustomLga && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setForceManualLga(false);
                  handleLgaChange('');
                }}
                className="text-[10.5px] font-semibold text-orange-600 hover:underline"
              >
                Use LGA list
              </button>
            )}
          </div>

          {isNigeria && availableLgas.length > 0 && !isCustomLga ? (
            <select
              id={`${idPrefix}-lga`}
              value={
                availableLgas.find(
                  (item) => item.toLowerCase() === (value.lga || '').trim().toLowerCase(),
                ) || ''
              }
              disabled={disabled}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setForceManualLga(true);
                  handleLgaChange('');
                } else {
                  handleLgaChange(e.target.value);
                }
              }}
              className={selectClass}
            >
              <option value="">Select LGA / Area (optional)</option>
              {availableLgas.map((lgaName) => (
                <option key={lgaName} value={lgaName}>
                  {lgaName}
                </option>
              ))}
              <option value="__custom__">Other / Type manually</option>
            </select>
          ) : (
            <Input
              id={`${idPrefix}-lga`}
              value={value.lga || ''}
              disabled={disabled}
              onChange={(e) => handleLgaChange(e.target.value)}
              placeholder={isNigeria && !value.state ? 'Select a state first or type area' : 'LGA or district'}
              maxLength={100}
              className="mt-1 h-10"
            />
          )}
        </div>

        <div>
          <Label htmlFor={`${idPrefix}-city`} className="text-xs">
            City / Town
          </Label>
          <Input
            id={`${idPrefix}-city`}
            value={value.city || ''}
            disabled={disabled}
            onChange={(e) => handleCityChange(e.target.value)}
            placeholder="e.g. Lekki, Owerri, Wuse"
            maxLength={100}
            className="mt-1 h-10"
          />
        </div>
      </div>

      <div>
        <Label htmlFor={`${idPrefix}-street`} className="text-xs">
          Street Address <span className="text-muted-foreground font-normal">(optional · kept private)</span>
        </Label>
        <Input
          id={`${idPrefix}-street`}
          value={value.street_address || ''}
          disabled={disabled}
          onChange={(e) => handleStreetChange(e.target.value)}
          placeholder="Street name / area (not shown publicly)"
          maxLength={220}
          className="mt-1 h-10"
        />
      </div>

      {value.latitude != null && value.longitude != null && (
        <p className="text-[10.5px] text-muted-foreground tabular-nums">
          Coordinates attached privately ({value.latitude.toFixed(4)}, {value.longitude.toFixed(4)}) · Source:{' '}
          {value.location_source === 'gps_detected_edited'
            ? 'GPS detected & edited'
            : 'GPS detected'}
        </p>
      )}
    </div>
  );
};

export default LocationFieldsSection;
