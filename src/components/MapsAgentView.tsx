import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdvancedMarker, InfoWindow, Map as GoogleMap } from '@vis.gl/react-google-maps';
import { useAuth } from '../context/AuthContext.tsx';
import {
  BENGALURU_DEFAULT_CENTER,
  checkResponseForMapsQuota,
  decodePolyline,
  DEFAULT_MAP_ID,
  MAPS_ATTRIBUTION_IDS,
} from '../lib/maps.ts';
import type { ComputedRouteResult, MapsAgentMessage, MapsPlaceResult } from '../types/index.ts';
import { PlaceAutocompleteInput } from './PlaceAutocompleteInput.tsx';
import { RouteMapLayer } from './RouteMapLayer.tsx';

interface MapsAgentViewProps {
  mapsReady: boolean;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  onBack: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const QUICK_PROMPTS = [
  'Top rated biryani & Andhra restaurants open now near Koramangala',
  'Specialty coffee cafes with high ratings near Indiranagar 100 Feet Road',
  'Late-night dessert parlors & ice cream open near Church Street',
  'Two-wheeler route from Koramangala 5th Block to Vidyarthi Bhavan Gandhi Bazaar',
];

const TRAVEL_MODES = [
  { id: 'TWO_WHEELER', label: 'Scooter', icon: 'two_wheeler' },
  { id: 'DRIVE', label: 'Car', icon: 'directions_car' },
  { id: 'WALK', label: 'Walk', icon: 'directions_walk' },
  { id: 'BICYCLE', label: 'Cycle', icon: 'pedal_bike' },
] as const;

function renderFormattedText(text: string) {
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] leading-relaxed">
      {lines.map((line, idx) => {
        const cleaned = line.replace(/^[-*•]\s*/, '');
        const isBullet = /^[-*•]\s+/.test(line.trim());
        const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
        const content = parts.map((part, pIdx) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={pIdx} className="font-bold text-on-surface">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={pIdx}>{part}</span>
          )
        );
        if (isBullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="w-1.5 h-1.5 rounded-full bg-primary-container mt-1.5 shrink-0" />
              <p className="text-on-surface/90">{content}</p>
            </div>
          );
        }
        return (
          <p key={idx} className="text-on-surface/90">
            {content}
          </p>
        );
      })}
    </div>
  );
}

export function MapsAgentView({
  mapsReady,
  initialPrompt,
  onConsumeInitialPrompt,
  onBack,
  onNotify,
}: MapsAgentViewProps) {
  const { activeLocation } = useAuth();

  const [activeTab, setActiveTab] = useState<'chat' | 'route'>('chat');
  const [promptInput, setPromptInput] = useState('');
  const [loading, setLoading] = useState(false);

  // Route Planner fields
  const [originText, setOriginText] = useState(activeLocation.label);
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | null>({
    lat: activeLocation.lat,
    lng: activeLocation.lng,
  });
  const [destText, setDestText] = useState('');
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [travelMode, setTravelMode] = useState<'TWO_WHEELER' | 'DRIVE' | 'WALK' | 'BICYCLE'>(
    'TWO_WHEELER'
  );

  // Live Map state synchronized with Agent & Route results
  const [messages, setMessages] = useState<MapsAgentMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Welcome to **CraveHub Maps Concierge**. Ask me about real Bengaluru restaurants open now, verified Google Maps ratings & reviews, or live turn-by-turn scooter, car, and walking directions around **${activeLocation.label}**.`,
      timestamp: 'Now',
    },
  ]);
  const [activePlaces, setActivePlaces] = useState<MapsPlaceResult[]>([]);
  const [activeRoute, setActiveRoute] = useState<ComputedRouteResult | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<MapsPlaceResult | null>(null);
  const [showTraffic, setShowTraffic] = useState(false);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [zoomCommand, setZoomCommand] = useState<{ delta: number; nonce: number } | null>(null);
  const [focusPoint, setFocusPoint] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const initialConsumedRef = useRef<string | null>(null);

  const runAgentQuery = useCallback(
    async (
      queryText: string,
      opts?: { originQuery?: string; destinationQuery?: string; mode?: string }
    ) => {
      const trimmed = queryText.trim();
      if (!trimmed) return;

      const userMsg: MapsAgentMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, userMsg]);
      setLoading(true);
      setSelectedPlace(null);

      try {
        const res = await fetch('/api/agent/maps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: trimmed,
            lat: activeLocation.lat || BENGALURU_DEFAULT_CENTER.lat,
            lng: activeLocation.lng || BENGALURU_DEFAULT_CENTER.lng,
            originQuery: opts?.originQuery,
            destinationQuery: opts?.destinationQuery,
            travelMode: opts?.mode || travelMode,
          }),
        });

        const data = await res.json().catch(() => ({}));
        checkResponseForMapsQuota(res.status, data);

        if (!res.ok) {
          throw new Error(data.error || 'Could not retrieve live Google Maps data.');
        }

        const places: MapsPlaceResult[] = Array.isArray(data.places) ? data.places : [];
        const route: ComputedRouteResult | null = data.route || null;

        if (places.length > 0) {
          setActivePlaces(places);
        }
        if (route) {
          setActiveRoute(route);
        } else if (places.length > 0) {
          setActiveRoute(null);
        }

        const assistantMsg: MapsAgentMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.text || 'Here are the verified Google Maps results.',
          sources: Array.isArray(data.sources) ? data.sources : [],
          places,
          route,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach Maps Concierge.';
        onNotify(msg, 'error');
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: msg,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [activeLocation.lat, activeLocation.lng, travelMode, onNotify]
  );

  // Auto-run prefilled prompt if triggered from a restaurant or tracking screen
  useEffect(() => {
    if (initialPrompt && initialConsumedRef.current !== initialPrompt) {
      initialConsumedRef.current = initialPrompt;
      setActiveTab('chat');
      runAgentQuery(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, runAgentQuery, onConsumeInitialPrompt]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleComputeDirectRoute = async () => {
    if (!destText.trim() && !destCoords) {
      onNotify('Choose or enter a Bengaluru destination first.', 'error');
      return;
    }

    setLoading(true);
    setSelectedPlace(null);
    try {
      const originPayload = originCoords
        ? { lat: originCoords.lat, lng: originCoords.lng, label: originText || activeLocation.label }
        : { address: `${originText || activeLocation.label}, Bengaluru, India` };

      const destPayload = destCoords
        ? { lat: destCoords.lat, lng: destCoords.lng, label: destText }
        : { address: `${destText}, Bengaluru, India` };

      const res = await fetch('/api/maps/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: originPayload,
          destination: destPayload,
          travelMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      checkResponseForMapsQuota(res.status, data);

      if (!res.ok || !data.route) {
        throw new Error(data.error || 'Could not compute route between these locations.');
      }

      const route: ComputedRouteResult = data.route;
      setActiveRoute(route);
      setActivePlaces([]);
      onNotify(`Route ready: ${route.distanceLabel} • ${route.durationLabel}`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Route computation failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDirectionsToPlace = async (place: MapsPlaceResult) => {
    setActiveTab('route');
    setDestText(place.name);
    setDestCoords({ lat: place.lat, lng: place.lng });
    setOriginText(activeLocation.label);
    setOriginCoords({ lat: activeLocation.lat, lng: activeLocation.lng });
    setSelectedPlace(null);

    setLoading(true);
    try {
      const res = await fetch('/api/maps/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: {
            lat: activeLocation.lat,
            lng: activeLocation.lng,
            label: activeLocation.label,
          },
          destination: {
            lat: place.lat,
            lng: place.lng,
            label: place.name,
          },
          travelMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      checkResponseForMapsQuota(res.status, data);
      if (res.ok && data.route) {
        setActiveRoute(data.route);
        onNotify(`Directions to ${place.name}: ${data.route.durationLabel}`, 'success');
      }
    } catch {
      onNotify('Unable to calculate directions to this place.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const routePoints = useMemo(() => {
    if (!activeRoute?.encodedPolyline) return [];
    return decodePolyline(activeRoute.encodedPolyline);
  }, [activeRoute?.encodedPolyline]);

  const fitPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    for (const p of activePlaces) {
      pts.push({ lat: p.lat, lng: p.lng });
    }
    if (activeRoute) {
      pts.push({ lat: activeRoute.origin.lat, lng: activeRoute.origin.lng });
      pts.push({ lat: activeRoute.destination.lat, lng: activeRoute.destination.lng });
    }
    return pts;
  }, [activePlaces, activeRoute]);

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 space-y-5">
      {/* Page Title Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-full bg-surface-container-lowest shadow-sm hover:bg-surface-container flex items-center justify-center text-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
                Google Maps Places &amp; Routes Concierge
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-extrabold uppercase">
                Real-Time Data
              </span>
            </div>
            <p className="text-xs text-on-surface-variant">
              Grounded in live Google Maps Places, reviews, hours &amp; traffic-aware Routes API
            </p>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL: AGENT CHAT & ROUTE PLANNER (5 cols) */}
        <div className="lg:col-span-5 bg-surface-container-lowest rounded-2xl shadow-md border border-outline-variant/20 overflow-hidden flex flex-col h-[640px] lg:h-[680px]">
          {/* Mode Tabs */}
          <div className="p-2 bg-surface-container-low border-b border-surface-container grid grid-cols-2 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-surface-container-lowest text-primary-container shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">explore</span>
              <span>Ask Places &amp; Food</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('route')}
              className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'route'
                  ? 'bg-surface-container-lowest text-primary-container shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">directions</span>
              <span>Routes &amp; Directions</span>
            </button>
          </div>

          {activeTab === 'chat' ? (
            <>
              {/* Quick Chips */}
              <div className="px-4 py-2.5 border-b border-surface-container flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    disabled={loading}
                    onClick={() => runAgentQuery(qp)}
                    className="shrink-0 px-3 py-1.5 rounded-full bg-surface-container-low hover:bg-primary-fixed hover:text-on-primary-fixed-variant text-[11px] font-semibold text-on-surface transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {qp.length > 44 ? `${qp.slice(0, 44)}…` : qp}
                  </button>
                ))}
              </div>

              {/* Conversation Thread */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[94%] rounded-2xl p-3.5 ${
                        msg.role === 'user'
                          ? 'bg-primary-container text-on-primary rounded-br-sm text-xs font-semibold'
                          : 'bg-surface-container-low text-on-surface rounded-bl-sm space-y-3 w-full'
                      }`}
                    >
                      {msg.role === 'user' ? msg.text : renderFormattedText(msg.text)}

                      {/* Live Discovered Places Cards */}
                      {msg.places && msg.places.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-outline-variant/20">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-on-surface-variant">
                            Mapped Places ({msg.places.length})
                          </p>
                          <div className="space-y-1.5">
                            {msg.places.slice(0, 4).map((place, pIdx) => (
                              <div
                                key={place.id || pIdx}
                                onClick={() => {
                                  setActivePlaces(msg.places || []);
                                  setSelectedPlace(place);
                                  setFocusPoint({
                                    lat: place.lat,
                                    lng: place.lng,
                                    zoom: 16,
                                    nonce: Date.now(),
                                  });
                                }}
                                className="p-2.5 rounded-xl bg-surface-container-lowest hover:ring-1 hover:ring-primary-container transition-all cursor-pointer flex items-start justify-between gap-2 shadow-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="w-5 h-5 rounded-full bg-primary-container text-on-primary text-[10px] font-extrabold flex items-center justify-center shrink-0">
                                      {pIdx + 1}
                                    </span>
                                    <p className="text-xs font-bold text-on-surface truncate">
                                      {place.name}
                                    </p>
                                    {typeof place.rating === 'number' && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-secondary text-on-secondary text-[10px] font-bold tabular-nums">
                                        {place.rating.toFixed(1)}★
                                      </span>
                                    )}
                                    {typeof place.openNow === 'boolean' && (
                                      <span
                                        className={`text-[10px] font-bold ${
                                          place.openNow ? 'text-secondary' : 'text-tertiary'
                                        }`}
                                      >
                                        {place.openNow ? 'Open now' : 'Closed'}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-on-surface-variant truncate mt-0.5 pl-6">
                                    {place.address}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDirectionsToPlace(place);
                                  }}
                                  title="Get Directions"
                                  className="shrink-0 w-7 h-7 rounded-lg bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center hover:bg-primary-container hover:text-on-primary transition-colors cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[16px]">
                                    directions
                                  </span>
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Inline Route Summary if agent answered a route question */}
                      {msg.route && (
                        <div className="p-3 rounded-xl bg-surface-container-lowest border border-primary-container/30 space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-extrabold text-on-surface">
                            <span className="flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-primary-container text-[17px]">
                                route
                              </span>
                              {msg.route.distanceLabel} • {msg.route.durationLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRoute(msg.route!);
                                setActiveTab('route');
                              }}
                              className="text-primary-container hover:underline text-[11px] cursor-pointer"
                            >
                              View Steps →
                            </button>
                          </div>
                          <p className="text-[11px] text-on-surface-variant">
                            Via {msg.route.summary}
                          </p>
                        </div>
                      )}

                      {/* Mandatory Google Maps Grounding Sources & Review Snippets */}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="pt-2 border-t border-outline-variant/20 space-y-2">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-on-surface-variant flex items-center gap-1">
                            <span className="material-symbols-outlined text-[13px] text-secondary">
                              verified
                            </span>
                            Sources from Google Maps
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.sources.map((src, sIdx) => (
                              <a
                                key={`${src.uri}-${sIdx}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-lowest border border-outline-variant/40 hover:border-primary-container text-[11px] font-bold text-on-surface hover:text-primary-container transition-colors"
                              >
                                <span className="material-symbols-outlined text-[13px] text-primary-container">
                                  location_on
                                </span>
                                <span className="max-w-[160px] truncate">{src.title}</span>
                                <span className="material-symbols-outlined text-[12px]">
                                  open_in_new
                                </span>
                              </a>
                            ))}
                          </div>
                          {msg.sources.some((s) => s.reviewSnippets && s.reviewSnippets.length > 0) && (
                            <div className="space-y-1.5">
                              {msg.sources
                                .flatMap((s) =>
                                  (s.reviewSnippets || []).map((r) => ({
                                    place: s.title,
                                    text: r.text,
                                    uri: r.uri || s.uri,
                                  }))
                                )
                                .slice(0, 2)
                                .map((rev, rIdx) => (
                                  <a
                                    key={rIdx}
                                    href={rev.uri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block p-2 rounded-lg bg-surface-container-lowest/80 text-[11px] text-on-surface-variant hover:text-on-surface transition-colors italic"
                                  >
                                    “{rev.text.slice(0, 140)}
                                    {rev.text.length > 140 ? '…' : ''}” —{' '}
                                    <span className="not-italic font-bold text-on-surface">
                                      {rev.place}
                                    </span>
                                  </a>
                                ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] text-on-surface-variant mt-1 px-1">
                      {msg.timestamp}
                    </span>
                  </div>
                ))}

                {loading && (
                  <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-surface-container-low text-xs font-semibold text-on-surface-variant w-fit">
                    <span className="w-4 h-4 rounded-full border-2 border-primary-container border-t-transparent animate-spin" />
                    <span>Querying live Google Maps places &amp; routes...</span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!promptInput.trim() || loading) return;
                  const q = promptInput;
                  setPromptInput('');
                  runAgentQuery(q);
                }}
                className="p-3 border-t border-surface-container bg-surface-container-lowest flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="Ask about places, open hours, or directions..."
                  className="flex-1 h-11 px-4 rounded-full bg-surface-container-low text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
                <button
                  type="submit"
                  disabled={loading || !promptInput.trim()}
                  className="h-11 px-4 rounded-full bg-primary-container hover:bg-on-primary-container text-on-primary text-xs font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <span>Ask</span>
                  <span className="material-symbols-outlined text-[16px]">send</span>
                </button>
              </form>
            </>
          ) : (
            /* ROUTE & DIRECTIONS PLANNER TAB */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-4 space-y-3 border-b border-surface-container shrink-0">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Origin
                  </label>
                  <PlaceAutocompleteInput
                    defaultValue={originText}
                    placeholder="Start point in Bengaluru..."
                    onInputChange={(val) => {
                      setOriginText(val);
                      setOriginCoords(null);
                    }}
                    onSelect={(p) => {
                      setOriginText(p.name);
                      setOriginCoords({ lat: p.lat, lng: p.lng });
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Destination
                  </label>
                  <PlaceAutocompleteInput
                    defaultValue={destText}
                    placeholder="Where to? e.g. Vidyarthi Bhavan, Indiranagar..."
                    onInputChange={(val) => {
                      setDestText(val);
                      setDestCoords(null);
                    }}
                    onSelect={(p) => {
                      setDestText(p.name);
                      setDestCoords({ lat: p.lat, lng: p.lng });
                    }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {TRAVEL_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTravelMode(m.id)}
                      className={`py-2 px-2 rounded-xl flex flex-col items-center gap-0.5 text-[11px] font-bold transition-all cursor-pointer ${
                        travelMode === m.id
                          ? 'bg-primary-container text-on-primary shadow-sm'
                          : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">{m.icon}</span>
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleComputeDirectRoute}
                  className="w-full py-3 rounded-xl bg-on-surface hover:bg-primary text-surface-container-lowest text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[18px]">route</span>
                  <span>{loading ? 'Calculating Live Route...' : 'Compute Directions'}</span>
                </button>
              </div>

              {/* Turn-by-Turn Directions Result */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeRoute ? (
                  <>
                    <div className="p-4 rounded-xl bg-primary-fixed/40 border border-primary-container/25 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary">
                          Live Route ({activeRoute.travelMode.replace('_', ' ')})
                        </p>
                        <p className="text-xl font-extrabold text-on-surface tabular-nums">
                          {activeRoute.durationLabel}{' '}
                          <span className="text-sm font-bold text-on-surface-variant">
                            ({activeRoute.distanceLabel})
                          </span>
                        </p>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          Via {activeRoute.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRecenterNonce((n) => n + 1)}
                        className="px-3 py-1.5 rounded-full bg-surface-container-lowest text-xs font-bold text-on-surface shadow-sm cursor-pointer"
                      >
                        Fit Map
                      </button>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-on-surface-variant">
                        Turn-by-Turn Directions ({activeRoute.steps.length} steps)
                      </p>
                      {activeRoute.steps.length === 0 ? (
                        <p className="text-xs text-on-surface-variant">
                          Direct route ready on the map.
                        </p>
                      ) : (
                        <ol className="space-y-2">
                          {activeRoute.steps.map((step, idx) => (
                            <li
                              key={idx}
                              className="p-3 rounded-xl bg-surface-container-low flex items-start gap-3 text-xs"
                            >
                              <span className="w-6 h-6 rounded-full bg-surface-container-lowest text-primary-container font-extrabold flex items-center justify-center shrink-0 text-[11px] shadow-xs">
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-on-surface leading-snug">
                                  {step.instructions}
                                </p>
                                <p className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
                                  {step.distanceMeters >= 1000
                                    ? `${(step.distanceMeters / 1000).toFixed(1)} km`
                                    : `${step.distanceMeters} m`}{' '}
                                  • {step.durationText}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="py-12 text-center space-y-2">
                    <span className="material-symbols-outlined text-4xl text-outline-variant">
                      alt_route
                    </span>
                    <p className="text-sm font-bold text-on-surface">Plan any Bengaluru route</p>
                    <p className="text-xs text-on-surface-variant max-w-xs mx-auto">
                      Select an origin and destination above or click any place pin from the agent
                      to view traffic-aware directions.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT PANEL: SYNCHRONIZED LIVE GOOGLE MAP (7 cols) */}
        <div className="lg:col-span-7 relative rounded-2xl overflow-hidden shadow-lg bg-surface-container h-[520px] lg:h-[680px]">
          {mapsReady ? (
            <GoogleMap
              defaultCenter={{
                lat: activeLocation.lat || BENGALURU_DEFAULT_CENTER.lat,
                lng: activeLocation.lng || BENGALURU_DEFAULT_CENTER.lng,
              }}
              defaultZoom={13}
              mapId={DEFAULT_MAP_ID}
              internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
              gestureHandling="greedy"
              disableDefaultUI={true}
              className="w-full h-full"
            >
              <RouteMapLayer
                routePoints={routePoints}
                fitPoints={fitPoints}
                showTraffic={showTraffic}
                recenterNonce={recenterNonce}
                focusPoint={focusPoint}
                zoomCommand={zoomCommand}
              />

              {/* Current Delivery Base Marker */}
              <AdvancedMarker
                position={{
                  lat: activeLocation.lat || BENGALURU_DEFAULT_CENTER.lat,
                  lng: activeLocation.lng || BENGALURU_DEFAULT_CENTER.lng,
                }}
                title={`Your Location: ${activeLocation.label}`}
              >
                <div className="w-8 h-8 rounded-full bg-on-surface text-surface-container-lowest border-2 border-white shadow-lg flex items-center justify-center">
                  <span className="material-symbols-outlined text-[16px]">person_pin_circle</span>
                </div>
              </AdvancedMarker>

              {/* Discovered Places Markers */}
              {activePlaces.map((place, idx) => (
                <AdvancedMarker
                  key={place.id || idx}
                  position={{ lat: place.lat, lng: place.lng }}
                  title={place.name}
                  onClick={() => setSelectedPlace(place)}
                >
                  <div className="flex flex-col items-center cursor-pointer group">
                    <div className="px-2 py-0.5 rounded-full bg-surface-container-lowest text-on-surface text-[10px] font-extrabold shadow-md mb-1 max-w-[130px] truncate border border-outline-variant/30 group-hover:bg-primary-container group-hover:text-on-primary transition-colors">
                      {place.name}
                    </div>
                    <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary border-2 border-white shadow-lg flex items-center justify-center text-xs font-extrabold">
                      {idx + 1}
                    </div>
                  </div>
                </AdvancedMarker>
              ))}

              {/* Route Endpoints */}
              {activeRoute && (
                <>
                  <AdvancedMarker
                    position={{ lat: activeRoute.origin.lat, lng: activeRoute.origin.lng }}
                    title={activeRoute.origin.label || 'Origin'}
                  >
                    <div className="px-2.5 py-1 rounded-full bg-secondary text-on-secondary text-[11px] font-extrabold border-2 border-white shadow-lg">
                      Start
                    </div>
                  </AdvancedMarker>
                  <AdvancedMarker
                    position={{
                      lat: activeRoute.destination.lat,
                      lng: activeRoute.destination.lng,
                    }}
                    title={activeRoute.destination.label || 'Destination'}
                  >
                    <div className="px-2.5 py-1 rounded-full bg-primary-container text-on-primary text-[11px] font-extrabold border-2 border-white shadow-lg">
                      Destination
                    </div>
                  </AdvancedMarker>
                </>
              )}

              {/* Place InfoWindow */}
              {selectedPlace && (
                <InfoWindow
                  position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
                  onCloseClick={() => setSelectedPlace(null)}
                >
                  <div className="max-w-[230px] p-1 space-y-1.5 text-on-surface">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-extrabold leading-tight">{selectedPlace.name}</h4>
                      {typeof selectedPlace.rating === 'number' && (
                        <span className="px-1.5 py-0.5 rounded bg-secondary text-on-secondary text-[10px] font-bold shrink-0">
                          {selectedPlace.rating.toFixed(1)}★
                        </span>
                      )}
                    </div>
                    {selectedPlace.primaryType && (
                      <p className="text-[11px] font-semibold text-primary">
                        {selectedPlace.primaryType}
                      </p>
                    )}
                    <p className="text-[11px] text-on-surface-variant leading-snug">
                      {selectedPlace.address}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDirectionsToPlace(selectedPlace)}
                        className="px-2.5 py-1 rounded-lg bg-primary-container text-on-primary text-[11px] font-bold cursor-pointer"
                      >
                        Directions
                      </button>
                      {selectedPlace.googleMapsUri && (
                        <a
                          href={selectedPlace.googleMapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-primary hover:underline"
                        >
                          Google Maps ↗
                        </a>
                      )}
                    </div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-surface-container-low text-on-surface-variant">
              <span className="w-8 h-8 rounded-full border-3 border-primary-container border-t-transparent animate-spin" />
              <p className="text-xs font-semibold">Loading Google Maps workspace...</p>
            </div>
          )}

          {/* Map Controls */}
          <div className="absolute right-4 top-4 flex flex-col gap-2">
            <button
              type="button"
              title="Fit All Results"
              onClick={() => setRecenterNonce((n) => n + 1)}
              className="w-10 h-10 rounded-xl bg-surface-container-lowest/95 hover:bg-surface-container-lowest text-on-surface shadow-lg flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">my_location</span>
            </button>
            <button
              type="button"
              title="Zoom In"
              onClick={() => setZoomCommand({ delta: 1, nonce: Date.now() })}
              className="w-10 h-10 rounded-xl bg-surface-container-lowest/95 hover:bg-surface-container-lowest text-on-surface shadow-lg flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">add</span>
            </button>
            <button
              type="button"
              title="Zoom Out"
              onClick={() => setZoomCommand({ delta: -1, nonce: Date.now() })}
              className="w-10 h-10 rounded-xl bg-surface-container-lowest/95 hover:bg-surface-container-lowest text-on-surface shadow-lg flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">remove</span>
            </button>
            <button
              type="button"
              title="Toggle Traffic Layer"
              onClick={() => setShowTraffic((v) => !v)}
              className={`w-10 h-10 rounded-xl shadow-lg flex items-center justify-center cursor-pointer ${
                showTraffic
                  ? 'bg-primary-container text-on-primary'
                  : 'bg-surface-container-lowest/95 text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">traffic</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
