import { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { checkSdkErrorForMapsQuota } from '../lib/maps.ts';

export interface SelectedPlacePayload {
  addressLine: string;
  name: string;
  lat: number;
  lng: number;
  placeId?: string;
}

interface PlaceAutocompleteInputProps {
  placeholder?: string;
  onSelect: (place: SelectedPlacePayload) => void;
  onInputChange?: (value: string) => void;
  defaultValue?: string;
}

/**
 * Modern Places API (New) Autocomplete using AutocompleteSuggestion + Place.fetchFields
 * with session tokens for optimal billing and zero legacy API usage.
 */
export function PlaceAutocompleteInput({
  placeholder = 'Search street, apartment, or Bengaluru landmark...',
  onSelect,
  onInputChange,
  defaultValue = '',
}: PlaceAutocompleteInputProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState(defaultValue);
  const [suggestions, setSuggestions] = useState<
    Array<{
      id: string;
      mainText: string;
      secondaryText: string;
      prediction: google.maps.places.PlacePrediction;
    }>
  >([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(defaultValue);
  }, [defaultValue]);

  useEffect(() => {
    if (placesLib && !sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }
  }, [placesLib]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const request: google.maps.places.AutocompleteRequest = {
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['in'],
          locationBias: {
            north: 13.15,
            south: 12.78,
            east: 77.78,
            west: 77.45,
          },
        };
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);

        const mapped = (raw || [])
          .map((item, idx) => {
            const pred = item.placePrediction;
            if (!pred) return null;
            return {
              id: pred.placeId || String(idx),
              mainText: pred.mainText?.text || pred.text?.text || '',
              secondaryText: pred.secondaryText?.text || '',
              prediction: pred,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        setSuggestions(mapped);
        setOpen(mapped.length > 0);
      } catch (err) {
        checkSdkErrorForMapsQuota(err);
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [placesLib, query]);

  const handleChoose = async (prediction: google.maps.places.PlacePrediction, labelText: string) => {
    setOpen(false);
    setQuery(labelText);
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'id'],
      });
      const loc = place.location;
      if (loc) {
        onSelect({
          name: place.displayName || labelText,
          addressLine: place.formattedAddress || labelText,
          lat: loc.lat(),
          lng: loc.lng(),
          placeId: place.id,
        });
      }
      if (placesLib) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
    } catch (err) {
      checkSdkErrorForMapsQuota(err);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <span className="material-symbols-outlined absolute left-3.5 text-primary-container text-[20px]">
          location_searching
        </span>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            onInputChange?.(e.target.value);
            setOpen(true);
          }}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className="w-full h-11 pl-11 pr-9 rounded-xl bg-surface-container-low text-sm text-on-surface placeholder:text-on-surface-variant/70 border border-outline-variant/40 focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary-container/30 transition-all"
        />
        {loading && (
          <span className="absolute right-3 w-4 h-4 rounded-full border-2 border-primary-container border-t-transparent animate-spin" />
        )}
      </div>

      {open && suggestions.length > 0 && (
        <ul className="absolute z-50 left-0 right-0 mt-1.5 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/30 overflow-hidden max-h-64 overflow-y-auto">
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleChoose(item.prediction, `${item.mainText}${item.secondaryText ? ', ' + item.secondaryText : ''}`)}
                className="w-full px-3.5 py-2.5 text-left hover:bg-surface-container-low flex items-start gap-2.5 transition-colors border-b border-surface-container last:border-b-0"
              >
                <span className="material-symbols-outlined text-primary-container text-[18px] mt-0.5 shrink-0">
                  location_on
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface truncate">{item.mainText}</p>
                  {item.secondaryText && (
                    <p className="text-xs text-on-surface-variant truncate">{item.secondaryText}</p>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
