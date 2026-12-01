import { useEffect, useMemo, useState } from 'react';
import { AdvancedMarker, Map as GoogleMap } from '@vis.gl/react-google-maps';
import { useAuth } from '../context/AuthContext.tsx';
import {
  BENGALURU_DEFAULT_CENTER,
  checkResponseForMapsQuota,
  CRAVEHUB_IMAGES,
  decodePolyline,
  DEFAULT_MAP_ID,
  formatINR,
  MAPS_ATTRIBUTION_IDS,
} from '../lib/maps.ts';
import type { ComputedRouteResult, OrderRecord } from '../types/index.ts';
import { RouteMapLayer } from './RouteMapLayer.tsx';

interface LiveTrackingViewProps {
  order: OrderRecord | null;
  mapsReady: boolean;
  onOrderUpdated: (updated: OrderRecord) => void;
  onExplore: () => void;
  onOpenMapsAgent: (prompt: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const PREVIEW_ORDER: OrderRecord = {
  id: -1,
  orderCode: '#CH-89421',
  userId: 0,
  restaurantId: 1,
  addressId: null,
  deliveryLabel: 'Home — Koramangala 3rd Block',
  deliveryAddressSnapshot:
    'Flat 402, Prestige Acropolis, 80ft Road, 3rd Block, Koramangala, Bengaluru 560034',
  deliveryLat: 12.9272,
  deliveryLng: 77.6275,
  deliveryInstructions: 'Leave at security gate or ring doorbell twice',
  cookingNote: 'Medium spice with extra cooling raita',
  noCutlery: true,
  paymentMethod: 'UPI',
  paymentDetail: 'PhonePe UPI',
  couponCode: 'MEGHANA100',
  itemSubtotal: 1030,
  deliveryFee: 0,
  packagingFee: 20,
  platformFee: 5,
  gstAmount: 51.5,
  tipAmount: 50,
  discountAmount: 100,
  totalAmount: 1056.5,
  status: 'on_the_way',
  deliveryPin: '4928',
  riderName: 'Ramesh Kumar',
  riderRating: 4.9,
  riderTrips: '1,240+ completed trips',
  riderVehicle: 'Electric Scooter • KA 01 EQ 4921',
  etaMinutes: 14,
  createdAt: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
  updatedAt: new Date().toISOString(),
  restaurant: {
    id: 1,
    slug: 'meghana-foods',
    name: 'Meghana Foods',
    tagline: 'Signature Andhra-style Dum Biryani & Crispy Starters',
    cuisines: 'Biryani, Andhra, South Indian',
    area: 'Koramangala 5th Block',
    city: 'Bengaluru',
    distanceKm: 2.3,
    deliveryMins: 28,
    deliveryTimeLabel: '25-30 MINS',
    rating: 4.6,
    ratingCountLabel: '12K+',
    costForTwo: 600,
    offerBadge: 'FLAT ₹100 OFF',
    offerTone: 'primary',
    isPureVeg: false,
    isBestseller: true,
    isChain: false,
    isLegendary: true,
    fssaiCertified: true,
    lat: 12.9349,
    lng: 77.6164,
    imageUrl: CRAVEHUB_IMAGES.biryani,
  },
  items: [
    {
      id: 1,
      orderId: -1,
      menuItemId: 1,
      name: 'Meghana Special Chicken Biryani',
      price: 345,
      quantity: 2,
      isVeg: false,
      customization: 'Medium Spicy • Extra Cooling Raita',
    },
    {
      id: 2,
      orderId: -1,
      menuItemId: 2,
      name: 'Boneless Andhra Chilli Chicken',
      price: 340,
      quantity: 1,
      isVeg: false,
      customization: 'Extra Andhra Spicy',
    },
  ],
};

const ORDER_STAGES = [
  {
    key: 'confirmed',
    title: 'Order Confirmed',
    subtitle: 'Kitchen accepted your ticket & queued fresh preparation',
    icon: 'receipt_long',
  },
  {
    key: 'prepared',
    title: 'Food Prepared & Sealed',
    subtitle: 'Tamper-evident thermal bag handed to delivery partner',
    icon: 'restaurant',
  },
  {
    key: 'on_the_way',
    title: 'Rider on the way',
    subtitle: 'Navigating live Bengaluru traffic toward your doorstep',
    icon: 'electric_moped',
  },
  {
    key: 'delivered',
    title: 'Delivered to Doorstep',
    subtitle: 'Order completed with 4-digit PIN verification',
    icon: 'home_pin',
  },
] as const;

const RIDER_QUICK_REPLIES = [
  'Please leave the order at the main gate.',
  'Call when you reach the apartment lobby.',
  'No need to ring the bell, thank you!',
];

export function LiveTrackingView({
  order,
  mapsReady,
  onOrderUpdated,
  onExplore,
  onOpenMapsAgent,
  onNotify,
}: LiveTrackingViewProps) {
  const { authFetch, firebaseUser } = useAuth();
  const activeOrder = order ?? PREVIEW_ORDER;
  const isPreview = activeOrder.id < 0;

  const [status, setStatus] = useState<string>(activeOrder.status);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [route, setRoute] = useState<ComputedRouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [showTraffic, setShowTraffic] = useState(true);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [zoomCommand, setZoomCommand] = useState<{ delta: number; nonce: number } | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(true);
  const [riderProgress, setRiderProgress] = useState<number>(
    activeOrder.status === 'delivered'
      ? 1
      : activeOrder.status === 'on_the_way'
      ? 0.58
      : activeOrder.status === 'prepared'
      ? 0.16
      : 0.04
  );

  // In-app communication drawers (zero window.alert)
  const [callDrawerOpen, setCallDrawerOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [helpDrawerOpen, setHelpDrawerOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<
    Array<{ id: string; sender: 'rider' | 'user'; text: string; time: string }>
  >([
    {
      id: 'm1',
      sender: 'rider',
      text: `Hi! I'm ${activeOrder.riderName}. Picked up your sealed order from ${
        activeOrder.restaurant?.name || 'the kitchen'
      } and heading toward ${activeOrder.deliveryLabel}.`,
      time: '2m ago',
    },
  ]);

  // Sync status whenever activeOrder changes
  useEffect(() => {
    setStatus(activeOrder.status);
    setRiderProgress(
      activeOrder.status === 'delivered'
        ? 1
        : activeOrder.status === 'on_the_way'
        ? 0.55
        : activeOrder.status === 'prepared'
        ? 0.15
        : 0.03
    );
  }, [activeOrder.id, activeOrder.status]);

  const restaurantCoords = useMemo(
    () => ({
      lat: activeOrder.restaurant?.lat ?? 12.9349,
      lng: activeOrder.restaurant?.lng ?? 77.6164,
    }),
    [activeOrder.restaurant?.lat, activeOrder.restaurant?.lng]
  );

  const destinationCoords = useMemo(
    () => ({
      lat: activeOrder.deliveryLat || 12.9272,
      lng: activeOrder.deliveryLng || 77.6275,
    }),
    [activeOrder.deliveryLat, activeOrder.deliveryLng]
  );

  // Fetch real live road route from Google Maps Routes API proxy
  useEffect(() => {
    let active = true;
    setRouteLoading(true);

    fetch('/api/maps/routes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: {
          lat: restaurantCoords.lat,
          lng: restaurantCoords.lng,
          label: activeOrder.restaurant?.name || 'Kitchen Pickup',
        },
        destination: {
          lat: destinationCoords.lat,
          lng: destinationCoords.lng,
          label: activeOrder.deliveryLabel,
        },
        travelMode: 'TWO_WHEELER',
      }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        checkResponseForMapsQuota(res.status, data);
        if (!active) return;
        if (res.ok && data.route) {
          setRoute(data.route);
        } else {
          setRoute(null);
        }
      })
      .catch(() => {
        if (active) setRoute(null);
      })
      .finally(() => {
        if (active) setRouteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    restaurantCoords.lat,
    restaurantCoords.lng,
    destinationCoords.lat,
    destinationCoords.lng,
    activeOrder.restaurant?.name,
    activeOrder.deliveryLabel,
  ]);

  const routePoints = useMemo(() => {
    if (route?.encodedPolyline) {
      const decoded = decodePolyline(route.encodedPolyline);
      if (decoded.length >= 2) return decoded;
    }
    return [restaurantCoords, destinationCoords];
  }, [route?.encodedPolyline, restaurantCoords, destinationCoords]);

  // Smoothly animate scooter progress along real route coordinates while on_the_way
  useEffect(() => {
    if (status !== 'on_the_way') return;
    const interval = window.setInterval(() => {
      setRiderProgress((prev) => {
        if (prev >= 0.94) return 0.94;
        return Number((prev + 0.008).toFixed(3));
      });
    }, 1800);
    return () => window.clearInterval(interval);
  }, [status]);

  const riderCoords = useMemo(() => {
    if (routePoints.length < 2) return restaurantCoords;
    const clamped = Math.max(0, Math.min(1, riderProgress));
    const exactIdx = clamped * (routePoints.length - 1);
    const low = Math.floor(exactIdx);
    const high = Math.min(routePoints.length - 1, low + 1);
    const frac = exactIdx - low;
    const a = routePoints[low];
    const b = routePoints[high];
    return {
      lat: a.lat + (b.lat - a.lat) * frac,
      lng: a.lng + (b.lng - a.lng) * frac,
    };
  }, [routePoints, riderProgress, restaurantCoords]);

  const activeStageIndex = Math.max(
    0,
    ORDER_STAGES.findIndex((s) => s.key === status)
  );

  const computedEtaMinutes = useMemo(() => {
    if (status === 'delivered') return 0;
    const baseMins = route?.durationSeconds
      ? Math.max(4, Math.round(route.durationSeconds / 60))
      : activeOrder.etaMinutes || 14;
    if (status === 'on_the_way') {
      return Math.max(2, Math.round(baseMins * (1 - riderProgress * 0.65)));
    }
    if (status === 'prepared') return baseMins + 3;
    return baseMins + 7;
  }, [status, route?.durationSeconds, activeOrder.etaMinutes, riderProgress]);

  const handleAdvanceStatus = async () => {
    const orderSequence = ['confirmed', 'prepared', 'on_the_way', 'delivered'];
    const curIdx = orderSequence.indexOf(status);
    const nextStatus = orderSequence[Math.min(orderSequence.length - 1, curIdx + 1)];
    if (nextStatus === status) return;

    const nextProgress =
      nextStatus === 'delivered' ? 1 : nextStatus === 'on_the_way' ? 0.58 : 0.16;

    if (isPreview || !firebaseUser) {
      setStatus(nextStatus);
      setRiderProgress(nextProgress);
      onNotify(`Order status updated to "${ORDER_STAGES[curIdx + 1].title}".`, 'success');
      return;
    }

    setUpdatingStatus(true);
    try {
      const res = await authFetch(`/api/orders/${activeOrder.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          etaMinutes: nextStatus === 'delivered' ? 0 : Math.max(3, computedEtaMinutes - 4),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update order status');
      setStatus(nextStatus);
      setRiderProgress(nextProgress);
      onOrderUpdated(data.order);
      onNotify(`Status saved: ${ORDER_STAGES[curIdx + 1].title}`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendChat = (textToSend?: string) => {
    const trimmed = (textToSend ?? chatInput).trim();
    if (!trimmed) return;
    const userMsg = {
      id: `u-${Date.now()}`,
      sender: 'user' as const,
      text: trimmed,
      time: 'Just now',
    };
    setChatMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setChatInput('');

    window.setTimeout(() => {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `r-${Date.now()}`,
          sender: 'rider',
          text: `Got it! Noted your instruction — I'm about ${Math.max(
            2,
            computedEtaMinutes
          )} mins away along ${route?.summary || '80ft Road'}.`,
          time: 'Just now',
        },
      ]);
    }, 650);
  };

  const handleShareStatus = () => {
    const shareText = `CraveHub Order ${activeOrder.orderCode} from ${
      activeOrder.restaurant?.name || 'CraveHub'
    } — ${status === 'delivered' ? 'Delivered' : `Arriving in ~${computedEtaMinutes} mins`} to ${
      activeOrder.deliveryLabel
    }.`;
    navigator.clipboard?.writeText(shareText).catch(() => {});
    onNotify('Live order status summary copied to clipboard!', 'success');
  };

  const fitPoints = useMemo(
    () => [restaurantCoords, destinationCoords],
    [restaurantCoords, destinationCoords]
  );

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 space-y-5">
      {/* Preview Callout if user navigated here before placing their own order */}
      {isPreview && (
        <div className="bg-primary-fixed/40 border border-primary-container/30 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-on-primary-fixed-variant">
            <span className="material-symbols-outlined text-primary-container text-[20px]">
              info
            </span>
            <span>
              Viewing live Google Maps route preview for sample order <strong>#CH-89421</strong>.
              Place an order from any Bengaluru kitchen to track your own persisted delivery.
            </span>
          </div>
          <button
            type="button"
            onClick={onExplore}
            className="shrink-0 px-4 py-1.5 rounded-full bg-primary-container text-on-primary text-xs font-bold cursor-pointer"
          >
            Start an Order
          </button>
        </div>
      )}

      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExplore}
            className="w-9 h-9 rounded-full bg-surface-container-lowest shadow-sm hover:bg-surface-container flex items-center justify-center text-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
                {activeOrder.restaurant?.name || 'CraveHub Order'}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-xs font-bold tabular-nums">
                {activeOrder.orderCode}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase ${
                  status === 'delivered'
                    ? 'bg-secondary text-on-secondary'
                    : 'bg-primary-fixed text-on-primary-fixed-variant'
                }`}
              >
                {ORDER_STAGES[activeStageIndex]?.title || status}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5">
              {activeOrder.restaurant?.area} → {activeOrder.deliveryLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() =>
              onOpenMapsAgent(
                `Show two-wheeler route and traffic conditions from ${
                  activeOrder.restaurant?.name || 'Meghana Foods Koramangala'
                } to ${activeOrder.deliveryAddressSnapshot}`
              )
            }
            className="px-3.5 py-2 rounded-full bg-surface-container-lowest hover:bg-surface-container text-on-surface text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-primary-container text-[17px]">
              directions
            </span>
            <span>Route Details</span>
          </button>
          <button
            type="button"
            onClick={handleShareStatus}
            className="px-3.5 py-2 rounded-full bg-surface-container-lowest hover:bg-surface-container text-on-surface text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">share</span>
            <span>Share Status</span>
          </button>
          <button
            type="button"
            onClick={() => setHelpDrawerOpen(true)}
            className="px-3.5 py-2 rounded-full bg-surface-container-lowest hover:bg-surface-container text-on-surface text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">support_agent</span>
            <span>Need Help</span>
          </button>
        </div>
      </div>

      {/* 60 / 40 Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT 60%: REAL INTERACTIVE GOOGLE MAP (7 cols) */}
        <div className="lg:col-span-7 relative rounded-2xl overflow-hidden shadow-lg bg-surface-container h-[520px] xl:h-[680px]">
          {mapsReady ? (
            <GoogleMap
              defaultCenter={restaurantCoords || BENGALURU_DEFAULT_CENTER}
              defaultZoom={14}
              mapId={DEFAULT_MAP_ID}
              internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
              gestureHandling="greedy"
              disableDefaultUI={true}
              className="w-full h-full"
            >
              <RouteMapLayer
                routePoints={routePoints}
                progressFraction={riderProgress}
                fitPoints={fitPoints}
                showTraffic={showTraffic}
                recenterNonce={recenterNonce}
                zoomCommand={zoomCommand}
              />

              {/* Restaurant Pickup Marker */}
              <AdvancedMarker
                position={restaurantCoords}
                title={activeOrder.restaurant?.name || 'Kitchen Pickup'}
              >
                <div className="flex flex-col items-center">
                  <div className="px-2.5 py-1 rounded-full bg-on-surface text-surface-container-lowest text-[11px] font-bold shadow-lg mb-1 whitespace-nowrap">
                    {activeOrder.restaurant?.name || 'Kitchen'}
                  </div>
                  <div className="w-9 h-9 rounded-full bg-on-surface text-primary-container border-2 border-white shadow-lg flex items-center justify-center">
                    <span className="material-symbols-outlined text-[18px]">storefront</span>
                  </div>
                </div>
              </AdvancedMarker>

              {/* Doorstep Destination Marker */}
              <AdvancedMarker
                position={destinationCoords}
                title={activeOrder.deliveryLabel}
              >
                <div className="flex flex-col items-center">
                  <div className="px-2.5 py-1 rounded-full bg-secondary text-on-secondary text-[11px] font-bold shadow-lg mb-1 whitespace-nowrap">
                    {activeOrder.deliveryLabel}
                  </div>
                  <div className="w-9 h-9 rounded-full bg-secondary text-on-secondary border-2 border-white shadow-lg flex items-center justify-center">
                    <span className="material-symbols-outlined text-[18px]">home</span>
                  </div>
                </div>
              </AdvancedMarker>

              {/* Animated Delivery Partner Scooter Marker */}
              <AdvancedMarker
                position={riderCoords}
                title={`${activeOrder.riderName} • Electric Scooter`}
                zIndex={30}
              >
                <div className="relative flex flex-col items-center">
                  <span className="absolute -inset-2 rounded-full bg-primary-container/30 animate-ping" />
                  <div className="relative w-11 h-11 rounded-full bg-primary-container text-on-primary border-[3px] border-white shadow-xl flex items-center justify-center">
                    <span className="material-symbols-outlined text-[22px]">electric_moped</span>
                  </div>
                </div>
              </AdvancedMarker>
            </GoogleMap>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-surface-container-low text-on-surface-variant">
              <span className="w-8 h-8 rounded-full border-3 border-primary-container border-t-transparent animate-spin" />
              <p className="text-xs font-semibold">Initializing live Bengaluru map...</p>
            </div>
          )}

          {/* Floating Top ETA Overlay Card */}
          <div className="absolute top-4 left-4 right-16 sm:right-auto sm:w-80 bg-surface-container-lowest/95 backdrop-blur-md rounded-2xl shadow-xl p-4 border border-outline-variant/20 pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-secondary">
                  {status === 'delivered' ? 'Order Completed' : 'Estimated Arrival'}
                </p>
                <p className="text-2xl font-extrabold text-on-surface tabular-nums leading-tight mt-0.5">
                  {status === 'delivered'
                    ? 'Delivered'
                    : `Arriving in ${computedEtaMinutes} mins`}
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-container shrink-0">
                <span className="material-symbols-outlined text-[24px]">
                  {status === 'delivered' ? 'verified' : 'electric_moped'}
                </span>
              </div>
            </div>
            <div className="mt-2.5 pt-2.5 border-t border-surface-container flex items-center justify-between text-xs text-on-surface-variant">
              <span className="truncate font-semibold">
                {routeLoading
                  ? 'Computing optimal route...'
                  : route
                  ? `Via ${route.summary}`
                  : 'Koramangala Express Route'}
              </span>
              {route && (
                <span className="font-bold text-on-surface tabular-nums shrink-0 ml-2">
                  {route.distanceLabel}
                </span>
              )}
            </div>
          </div>

          {/* Right Map Controls (Recenter, Zoom+, Zoom-, Traffic) */}
          <div className="absolute right-4 top-4 flex flex-col gap-2">
            <button
              type="button"
              title="Recenter Route"
              onClick={() => setRecenterNonce((n) => n + 1)}
              className="w-10 h-10 rounded-xl bg-surface-container-lowest/95 hover:bg-surface-container-lowest text-on-surface shadow-lg flex items-center justify-center cursor-pointer transition-transform active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]">my_location</span>
            </button>
            <button
              type="button"
              title="Zoom In"
              onClick={() => setZoomCommand({ delta: 1, nonce: Date.now() })}
              className="w-10 h-10 rounded-xl bg-surface-container-lowest/95 hover:bg-surface-container-lowest text-on-surface shadow-lg flex items-center justify-center cursor-pointer transition-transform active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]">add</span>
            </button>
            <button
              type="button"
              title="Zoom Out"
              onClick={() => setZoomCommand({ delta: -1, nonce: Date.now() })}
              className="w-10 h-10 rounded-xl bg-surface-container-lowest/95 hover:bg-surface-container-lowest text-on-surface shadow-lg flex items-center justify-center cursor-pointer transition-transform active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]">remove</span>
            </button>
            <button
              type="button"
              title={showTraffic ? 'Hide Live Traffic' : 'Show Live Traffic'}
              onClick={() => setShowTraffic((v) => !v)}
              className={`w-10 h-10 rounded-xl shadow-lg flex items-center justify-center cursor-pointer transition-all ${
                showTraffic
                  ? 'bg-primary-container text-on-primary'
                  : 'bg-surface-container-lowest/95 text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">traffic</span>
            </button>
          </div>

          {/* Bottom Route Legend Pill */}
          <div className="absolute bottom-4 left-4 bg-surface-container-lowest/95 backdrop-blur-md px-3.5 py-2 rounded-full shadow-lg flex items-center gap-3 text-[11px] font-bold text-on-surface">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-secondary" />
              Covered
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full bg-primary-container" />
              Remaining
            </span>
            <span className="hidden sm:inline text-on-surface-variant font-semibold">
              {showTraffic ? 'Traffic On' : 'Traffic Off'}
            </span>
          </div>
        </div>

        {/* RIGHT 40%: ORDER TRACKER, PIN, RIDER PROFILE & RECEIPT (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* 4-Step Vertical Progress Tracker */}
          <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-on-surface">Order Progress</h2>
              {status !== 'delivered' && (
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={handleAdvanceStatus}
                  className="px-3 py-1 rounded-full bg-primary-fixed hover:bg-primary-container hover:text-on-primary text-on-primary-fixed-variant text-[11px] font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {updatingStatus ? 'Updating...' : 'Advance Stage →'}
                </button>
              )}
            </div>

            <ol className="space-y-4">
              {ORDER_STAGES.map((stage, idx) => {
                const completed = idx < activeStageIndex || status === 'delivered';
                const current = idx === activeStageIndex && status !== 'delivered';
                return (
                  <li key={stage.key} className="relative flex items-start gap-3.5">
                    {idx < ORDER_STAGES.length - 1 && (
                      <span
                        className={`absolute left-[15px] top-8 bottom-[-16px] w-0.5 ${
                          idx < activeStageIndex ? 'bg-secondary' : 'bg-surface-container-high'
                        }`}
                      />
                    )}
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 ${
                        completed
                          ? 'bg-secondary text-on-secondary'
                          : current
                          ? 'bg-primary-container text-on-primary ring-4 ring-primary-fixed'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {completed ? 'check' : stage.icon}
                      </span>
                    </div>
                    <div className="min-w-0 pt-0.5">
                      <div className="flex items-center gap-2">
                        <p
                          className={`text-sm font-bold ${
                            completed || current ? 'text-on-surface' : 'text-on-surface-variant'
                          }`}
                        >
                          {stage.title}
                        </p>
                        {current && (
                          <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[10px] font-extrabold uppercase">
                            In Progress
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-on-surface-variant mt-0.5">{stage.subtitle}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* 4-Digit Delivery Verification PIN */}
          <div className="bg-gradient-to-r from-inverse-surface to-on-surface text-surface-container-lowest rounded-2xl p-5 shadow-md flex items-center justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-wider font-extrabold text-primary-fixed">
                Doorstep Handover PIN
              </p>
              <p className="text-xs text-surface-dim mt-1 max-w-[210px]">
                Share this 4-digit code with {activeOrder.riderName.split(' ')[0]} when receiving
                your sealed bag.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {String(activeOrder.deliveryPin || '4928')
                .padStart(4, '0')
                .slice(0, 4)
                .split('')
                .map((digit, i) => (
                  <span
                    key={i}
                    className="w-10 h-11 rounded-xl bg-surface-container-lowest/15 border border-surface-container-lowest/25 flex items-center justify-center font-mono text-xl font-extrabold text-primary-fixed tabular-nums"
                  >
                    {digit}
                  </span>
                ))}
            </div>
          </div>

          {/* Delivery Partner Profile Card */}
          <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={CRAVEHUB_IMAGES.rider}
                  alt={activeOrder.riderName}
                  className="w-14 h-14 rounded-2xl object-cover shrink-0 shadow-sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-base font-extrabold text-on-surface truncate">
                      {activeOrder.riderName}
                    </h3>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-secondary text-on-secondary text-[11px] font-bold tabular-nums">
                      {activeOrder.riderRating.toFixed(1)}
                      <span className="material-symbols-outlined material-symbols-filled text-[12px]">
                        star
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant truncate">
                    {activeOrder.riderTrips}
                  </p>
                  <p className="text-[11px] font-semibold text-primary mt-0.5 truncate">
                    {activeOrder.riderVehicle}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setCallDrawerOpen(true)}
                className="py-2.5 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-secondary text-[18px]">call</span>
                <span>Call Partner</span>
              </button>
              <button
                type="button"
                onClick={() => setChatDrawerOpen(true)}
                className="py-2.5 px-3 rounded-xl bg-primary-container hover:bg-on-primary-container text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">chat</span>
                <span>Message Rider</span>
              </button>
            </div>
          </div>

          {/* Delivery Destination Card */}
          <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-2">
            <div className="flex items-center gap-2 text-primary-container">
              <span className="material-symbols-outlined text-[20px]">location_on</span>
              <h3 className="text-sm font-extrabold text-on-surface">
                Delivering to {activeOrder.deliveryLabel}
              </h3>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              {activeOrder.deliveryAddressSnapshot}
            </p>
            {activeOrder.deliveryInstructions && (
              <div className="pt-2 flex items-center gap-1.5 text-[11px] font-semibold text-secondary">
                <span className="material-symbols-outlined text-[15px]">notes</span>
                <span>Instruction: {activeOrder.deliveryInstructions}</span>
              </div>
            )}
          </div>

          {/* Collapsible Order Items & Receipt */}
          <div className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setReceiptOpen((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-surface-container-low/50 transition-colors"
            >
              <div>
                <h3 className="text-sm font-extrabold text-on-surface">
                  Order Items &amp; Receipt
                </h3>
                <p className="text-xs text-on-surface-variant tabular-nums">
                  {activeOrder.items.reduce((sum, i) => sum + i.quantity, 0)} items • Paid{' '}
                  {formatINR(activeOrder.totalAmount, true)} via {activeOrder.paymentDetail}
                </p>
              </div>
              <span className="material-symbols-outlined text-on-surface-variant">
                {receiptOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {receiptOpen && (
              <div className="px-5 pb-5 pt-2 border-t border-surface-container space-y-3 text-xs">
                <div className="space-y-2.5">
                  {activeOrder.items.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 mt-0.5 ${
                            item.isVeg ? 'border-secondary' : 'border-tertiary'
                          }`}
                        >
                          {item.isVeg ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                          ) : (
                            <span className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[5px] border-b-tertiary" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-on-surface">
                            {item.quantity} × {item.name}
                          </p>
                          {item.customization && (
                            <p className="text-[11px] text-on-surface-variant">
                              {item.customization}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="font-bold text-on-surface tabular-nums shrink-0">
                        {formatINR(item.price * item.quantity, true)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-surface-container space-y-1.5 text-on-surface-variant">
                  <div className="flex justify-between">
                    <span>Item Subtotal</span>
                    <span className="tabular-nums font-semibold text-on-surface">
                      {formatINR(activeOrder.itemSubtotal, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery &amp; Packaging</span>
                    <span className="tabular-nums font-semibold text-on-surface">
                      {formatINR(activeOrder.deliveryFee + activeOrder.packagingFee, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform Fee &amp; GST</span>
                    <span className="tabular-nums font-semibold text-on-surface">
                      {formatINR(activeOrder.platformFee + activeOrder.gstAmount, true)}
                    </span>
                  </div>
                  {activeOrder.tipAmount > 0 && (
                    <div className="flex justify-between">
                      <span>Delivery Partner Tip</span>
                      <span className="tabular-nums font-semibold text-on-surface">
                        {formatINR(activeOrder.tipAmount, true)}
                      </span>
                    </div>
                  )}
                  {activeOrder.discountAmount > 0 && (
                    <div className="flex justify-between text-secondary font-bold">
                      <span>Coupon Discount ({activeOrder.couponCode || 'PROMO'})</span>
                      <span className="tabular-nums">
                        - {formatINR(activeOrder.discountAmount, true)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-surface-container text-sm font-extrabold text-on-surface">
                    <span>Total Paid</span>
                    <span className="tabular-nums">{formatINR(activeOrder.totalAmount, true)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Masked Call Partner Modal */}
      {callDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center space-y-4">
            <img
              src={CRAVEHUB_IMAGES.rider}
              alt={activeOrder.riderName}
              className="w-20 h-20 rounded-full object-cover mx-auto ring-4 ring-primary-fixed"
            />
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-secondary">
                Privacy-Masked Voice Relay
              </p>
              <h3 className="text-lg font-extrabold text-on-surface mt-0.5">
                {activeOrder.riderName}
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Masked Rider Line: <strong className="font-mono text-on-surface">+91 80-4920-8812</strong>
              </p>
              <p className="text-[11px] text-on-surface-variant mt-1">
                Your personal phone number remains hidden during handover.
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText('+91 80-4920-8812').catch(() => {});
                  onNotify('Masked rider number copied.', 'success');
                  setCallDrawerOpen(false);
                }}
                className="flex-1 py-2.5 rounded-xl bg-secondary text-on-secondary text-xs font-bold cursor-pointer"
              >
                Copy Relay Number
              </button>
              <button
                type="button"
                onClick={() => setCallDrawerOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Rider Chat Modal */}
      {chatDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-5 py-4 border-b border-surface-container flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img
                  src={CRAVEHUB_IMAGES.rider}
                  alt={activeOrder.riderName}
                  className="w-10 h-10 rounded-full object-cover"
                />
                <div>
                  <h3 className="text-sm font-extrabold text-on-surface">{activeOrder.riderName}</h3>
                  <p className="text-[11px] text-secondary font-semibold">
                    {activeOrder.riderVehicle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChatDrawerOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="p-4 flex-1 overflow-y-auto space-y-3 bg-surface-container-low/50">
              {chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-primary-container text-on-primary rounded-br-sm'
                        : 'bg-surface-container-lowest text-on-surface shadow-sm rounded-bl-sm'
                    }`}
                  >
                    {m.text}
                  </div>
                  <span className="text-[10px] text-on-surface-variant mt-1 px-1">{m.time}</span>
                </div>
              ))}
            </div>

            <div className="px-4 py-2.5 border-t border-surface-container flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {RIDER_QUICK_REPLIES.map((qr) => (
                <button
                  key={qr}
                  type="button"
                  onClick={() => handleSendChat(qr)}
                  className="shrink-0 px-3 py-1.5 rounded-full bg-surface-container-low hover:bg-primary-fixed text-[11px] font-semibold text-on-surface cursor-pointer"
                >
                  {qr}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="p-3 border-t border-surface-container flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Send doorstep note to rider..."
                className="flex-1 h-10 px-3.5 rounded-full bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
              <button
                type="submit"
                className="w-10 h-10 rounded-full bg-primary-container text-on-primary flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">send</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Need Help Modal */}
      {helpDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-on-surface">CraveHub Priority Support</h3>
              <button
                type="button"
                onClick={() => setHelpDrawerOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Order <strong>{activeOrder.orderCode}</strong> • Need help with timing, packaging, or
              doorstep delivery instructions?
            </p>
            <div className="space-y-2">
              {[
                'Update doorstep instructions for rider',
                'Check fresh-seal packaging guarantee',
                'Request priority callback for this order',
              ].map((issue) => (
                <button
                  key={issue}
                  type="button"
                  onClick={() => {
                    setHelpDrawerOpen(false);
                    onNotify(`Support ticket logged for ${activeOrder.orderCode}: "${issue}"`, 'success');
                  }}
                  className="w-full p-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-left text-xs font-bold text-on-surface flex items-center justify-between cursor-pointer"
                >
                  <span>{issue}</span>
                  <span className="material-symbols-outlined text-[18px] text-primary-container">
                    chevron_right
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
