import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  createOrder,
  createUserAddress,
  deleteUserAddress,
  getOrCreateUser,
  getOrderByIdForUser,
  getRestaurantBySlug,
  listCoupons,
  listOrdersForUser,
  listRestaurants,
  listUserAddresses,
  listUserBookmarkIds,
  toggleUserBookmark,
  updateOrderStatusForUser,
} from './src/db/queries.ts';
import { getGeminiClient } from './src/lib/gemini.ts';
import { AuthRequest, optionalAuth, requireAuth } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAPS_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

function getMapsApiKey(): string {
  return process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '';
}

function isQuotaError(status: number, payload: unknown): boolean {
  if (status === 429) return true;
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const err = obj.error as Record<string, unknown> | undefined;
    if (err?.status === 'RESOURCE_EXHAUSTED') return true;
    if (obj.status === 'OVER_QUERY_LIMIT') return true;
  }
  return false;
}

function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '1 min';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} mins`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0.1 km';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

async function searchPlacesViaApi(params: {
  textQuery: string;
  lat?: number;
  lng?: number;
  radius?: number;
  openNow?: boolean;
  minRating?: number;
  includedType?: string;
  pageSize?: number;
}) {
  const apiKey = getMapsApiKey();
  if (!apiKey) {
    return { status: 503, quotaExceeded: false, error: 'Google Maps API key not configured.', places: [] };
  }

  const body: Record<string, unknown> = {
    textQuery: params.textQuery,
    pageSize: Math.min(Math.max(params.pageSize ?? 6, 1), 12),
    languageCode: 'en',
    regionCode: 'IN',
  };

  if (typeof params.lat === 'number' && typeof params.lng === 'number') {
    body.locationBias = {
      circle: {
        center: { latitude: params.lat, longitude: params.lng },
        radius: Math.min(Math.max(params.radius ?? 6000, 500), 50000),
      },
    };
  }
  if (params.openNow) body.openNow = true;
  if (typeof params.minRating === 'number' && params.minRating > 0) body.minRating = params.minRating;
  if (params.includedType) body.includedType = params.includedType;

  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.shortFormattedAddress',
    'places.location',
    'places.rating',
    'places.userRatingCount',
    'places.priceLevel',
    'places.primaryTypeDisplayName',
    'places.currentOpeningHours.openNow',
    'places.googleMapsUri',
    'places.editorialSummary',
  ].join(',');

  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': fieldMask,
      'X-Goog-Maps-Solution-ID': MAPS_ATTRIBUTION_ID,
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const quotaExceeded = isQuotaError(response.status, data);
    return {
      status: quotaExceeded ? 429 : response.status,
      quotaExceeded,
      error: (data.error as { message?: string } | undefined)?.message || 'Places search failed',
      places: [],
    };
  }

  const rawPlaces = Array.isArray(data.places) ? data.places : [];
  const places = rawPlaces
    .filter((p: Record<string, unknown>) => p.location && typeof (p.location as Record<string, unknown>).latitude === 'number')
    .map((p: Record<string, unknown>) => {
      const loc = p.location as { latitude: number; longitude: number };
      const displayName = p.displayName as { text?: string } | undefined;
      const primaryType = p.primaryTypeDisplayName as { text?: string } | undefined;
      const hours = p.currentOpeningHours as { openNow?: boolean } | undefined;
      const summary = p.editorialSummary as { text?: string } | undefined;
      return {
        id: String(p.id || ''),
        name: displayName?.text || 'Unnamed Place',
        address: String(p.shortFormattedAddress || p.formattedAddress || ''),
        lat: loc.latitude,
        lng: loc.longitude,
        rating: typeof p.rating === 'number' ? p.rating : undefined,
        userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
        openNow: typeof hours?.openNow === 'boolean' ? hours.openNow : undefined,
        primaryType: primaryType?.text,
        googleMapsUri: typeof p.googleMapsUri === 'string' ? p.googleMapsUri : undefined,
        editorialSummary: summary?.text,
        priceLevel: typeof p.priceLevel === 'string' ? p.priceLevel : undefined,
      };
    });

  return { status: 200, quotaExceeded: false, places };
}

async function computeRouteViaApi(params: {
  origin: { lat: number; lng: number; label?: string } | { address: string };
  destination: { lat: number; lng: number; label?: string } | { address: string };
  travelMode?: string;
  avoidTolls?: boolean;
  avoidHighways?: boolean;
}) {
  const apiKey = getMapsApiKey();
  if (!apiKey) {
    return { status: 503, quotaExceeded: false, error: 'Google Maps API key not configured.', route: null };
  }

  const allowedModes = ['DRIVE', 'TWO_WHEELER', 'WALK', 'BICYCLE'];
  const travelMode = allowedModes.includes(String(params.travelMode || '').toUpperCase())
    ? String(params.travelMode).toUpperCase()
    : 'TWO_WHEELER';

  const makeWaypoint = (pt: { lat: number; lng: number } | { address: string }) =>
    'address' in pt
      ? { address: pt.address }
      : { location: { latLng: { latitude: pt.lat, longitude: pt.lng } } };

  const body: Record<string, unknown> = {
    origin: makeWaypoint(params.origin),
    destination: makeWaypoint(params.destination),
    travelMode,
    computeAlternativeRoutes: false,
    languageCode: 'en-US',
    units: 'METRIC',
  };

  if (travelMode === 'DRIVE' || travelMode === 'TWO_WHEELER') {
    body.routingPreference = 'TRAFFIC_AWARE';
    body.routeModifiers = {
      avoidTolls: Boolean(params.avoidTolls),
      avoidHighways: Boolean(params.avoidHighways),
      avoidFerries: false,
    };
  }

  const fieldMask = [
    'routes.duration',
    'routes.distanceMeters',
    'routes.polyline.encodedPolyline',
    'routes.description',
    'routes.legs.startLocation',
    'routes.legs.endLocation',
    'routes.legs.steps.navigationInstruction',
    'routes.legs.steps.distanceMeters',
    'routes.legs.steps.staticDuration',
  ].join(',');

  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': fieldMask,
      'X-Goog-Maps-Solution-ID': MAPS_ATTRIBUTION_ID,
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const quotaExceeded = isQuotaError(response.status, data);
    return {
      status: quotaExceeded ? 429 : response.status,
      quotaExceeded,
      error: (data.error as { message?: string } | undefined)?.message || 'Route calculation failed',
      route: null,
    };
  }

  const routes = Array.isArray(data.routes) ? data.routes : [];
  const first = routes[0] as Record<string, unknown> | undefined;
  if (!first) {
    return { status: 200, quotaExceeded: false, route: null };
  }

  const durationStr = String(first.duration || '0s');
  const durationSeconds = Number(durationStr.replace(/s$/i, '')) || 0;
  const distanceMeters = Number(first.distanceMeters || 0);
  const encodedPolyline = String((first.polyline as { encodedPolyline?: string } | undefined)?.encodedPolyline || '');
  const legs = Array.isArray(first.legs) ? (first.legs as Array<Record<string, unknown>>) : [];
  const leg0 = legs[0];
  const rawSteps = Array.isArray(leg0?.steps) ? (leg0.steps as Array<Record<string, unknown>>) : [];

  const startLoc = (leg0?.startLocation as { latLng?: { latitude: number; longitude: number } } | undefined)?.latLng;
  const endLoc = (leg0?.endLocation as { latLng?: { latitude: number; longitude: number } } | undefined)?.latLng;

  const originLat = startLoc?.latitude ?? ('lat' in params.origin ? params.origin.lat : 12.9352);
  const originLng = startLoc?.longitude ?? ('lng' in params.origin ? params.origin.lng : 77.6245);
  const destLat = endLoc?.latitude ?? ('lat' in params.destination ? params.destination.lat : 12.9345);
  const destLng = endLoc?.longitude ?? ('lng' in params.destination ? params.destination.lng : 77.6101);

  const steps = rawSteps
    .map((s) => {
      const nav = s.navigationInstruction as { maneuver?: string; instructions?: string } | undefined;
      const stepSecs = Number(String(s.staticDuration || '0s').replace(/s$/i, '')) || 0;
      return {
        maneuver: nav?.maneuver || 'STRAIGHT',
        instructions: nav?.instructions || '',
        distanceMeters: Number(s.distanceMeters || 0),
        durationText: formatDurationSeconds(stepSecs),
      };
    })
    .filter((s) => s.instructions.length > 0);

  return {
    status: 200,
    quotaExceeded: false,
    route: {
      distanceMeters,
      distanceLabel: formatDistanceMeters(distanceMeters),
      durationSeconds,
      durationLabel: formatDurationSeconds(durationSeconds),
      encodedPolyline,
      summary: String(first.description || 'Optimal City Route'),
      origin: {
        lat: originLat,
        lng: originLng,
        label: 'label' in params.origin ? params.origin.label : 'address' in params.origin ? params.origin.address : 'Origin',
      },
      destination: {
        lat: destLat,
        lng: destLng,
        label: 'label' in params.destination ? params.destination.label : 'address' in params.destination ? params.destination.address : 'Destination',
      },
      steps,
      travelMode,
    },
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '2mb' }));

  // Public runtime Maps config for client @vis.gl/react-google-maps APIProvider
  app.get('/api/maps/config', (_req, res) => {
    res.json({ apiKey: getMapsApiKey() });
  });

  // Catalog endpoints backed by Cloud SQL PostgreSQL
  app.get('/api/restaurants', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const items = await listRestaurants();
      let bookmarkedIds: number[] = [];
      if (req.user?.uid && req.user?.email) {
        const user = await getOrCreateUser(req.user.uid, req.user.email, req.user.name);
        bookmarkedIds = await listUserBookmarkIds(user.id);
      }
      res.json({ restaurants: items, bookmarkedIds });
    } catch (error) {
      console.error('GET /api/restaurants failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load restaurants' });
    }
  });

  app.get('/api/restaurants/:slug', async (req, res) => {
    try {
      const data = await getRestaurantBySlug(req.params.slug);
      if (!data) {
        return res.status(404).json({ error: 'Restaurant not found' });
      }
      res.json(data);
    } catch (error) {
      console.error('GET /api/restaurants/:slug failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load restaurant menu' });
    }
  });

  app.get('/api/coupons', async (_req, res) => {
    try {
      const items = await listCoupons();
      res.json({ coupons: items });
    } catch (error) {
      console.error('GET /api/coupons failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load coupons' });
    }
  });

  // Authenticated User Profile, Addresses, Bookmarks & Orders (PostgreSQL + Firebase Auth)
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@users.cravehub.in`;
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const user = await getOrCreateUser(uid, email, name);
      const [userAddresses, bookmarkedIds, userOrders] = await Promise.all([
        listUserAddresses(user.id),
        listUserBookmarkIds(user.id),
        listOrdersForUser(user.id),
      ]);
      res.json({
        user,
        addresses: userAddresses,
        bookmarkedIds,
        orders: userOrders,
      });
    } catch (error) {
      console.error('GET /api/me failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load profile' });
    }
  });

  app.get('/api/addresses', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const items = await listUserAddresses(user.id);
      res.json({ addresses: items });
    } catch (error) {
      console.error('GET /api/addresses failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load addresses' });
    }
  });

  app.post('/api/addresses', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const { label, addressLine, landmark, deliveryMins, lat, lng, placeId, isDefault } = req.body || {};
      if (!label || !addressLine || typeof lat !== 'number' || typeof lng !== 'number') {
        return res.status(400).json({ error: 'Label, address, and location coordinates are required.' });
      }
      const created = await createUserAddress({
        userId: user.id,
        label: String(label).slice(0, 40),
        addressLine: String(addressLine).slice(0, 300),
        landmark: landmark ? String(landmark).slice(0, 120) : '',
        deliveryMins: typeof deliveryMins === 'number' ? deliveryMins : 25,
        lat,
        lng,
        placeId: placeId ? String(placeId) : undefined,
        isDefault: Boolean(isDefault),
      });
      res.status(201).json({ address: created });
    } catch (error) {
      console.error('POST /api/addresses failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save address' });
    }
  });

  app.delete('/api/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const addressId = Number(req.params.id);
      if (!Number.isInteger(addressId)) {
        return res.status(400).json({ error: 'Invalid address ID' });
      }
      await deleteUserAddress(user.id, addressId);
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/addresses/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to remove address' });
    }
  });

  app.post('/api/bookmarks/toggle', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const restaurantId = Number(req.body?.restaurantId);
      if (!Number.isInteger(restaurantId)) {
        return res.status(400).json({ error: 'Valid restaurantId is required.' });
      }
      const bookmarked = await toggleUserBookmark(user.id, restaurantId);
      const bookmarkedIds = await listUserBookmarkIds(user.id);
      res.json({ bookmarked, bookmarkedIds });
    } catch (error) {
      console.error('POST /api/bookmarks/toggle failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update bookmark' });
    }
  });

  app.get('/api/orders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const items = await listOrdersForUser(user.id);
      res.json({ orders: items });
    } catch (error) {
      console.error('GET /api/orders failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch orders' });
    }
  });

  app.post('/api/orders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const payload = req.body || {};
      if (!payload.restaurantId || !Array.isArray(payload.items) || payload.items.length === 0) {
        return res.status(400).json({ error: 'Order must include a restaurant and at least one item.' });
      }

      const created = await createOrder({
        userId: user.id,
        restaurantId: Number(payload.restaurantId),
        addressId: payload.addressId ? Number(payload.addressId) : null,
        deliveryLabel: String(payload.deliveryLabel || 'Home'),
        deliveryAddressSnapshot: String(payload.deliveryAddressSnapshot || 'Koramangala 5th Block, Bengaluru'),
        deliveryLat: Number(payload.deliveryLat ?? 12.9345),
        deliveryLng: Number(payload.deliveryLng ?? 77.6101),
        deliveryInstructions: String(payload.deliveryInstructions || 'Leave at door'),
        cookingNote: String(payload.cookingNote || ''),
        noCutlery: payload.noCutlery !== false,
        paymentMethod: String(payload.paymentMethod || 'UPI'),
        paymentDetail: String(payload.paymentDetail || 'PhonePe UPI'),
        couponCode: payload.couponCode ? String(payload.couponCode) : null,
        itemSubtotal: Number(payload.itemSubtotal || 0),
        deliveryFee: Number(payload.deliveryFee || 0),
        packagingFee: Number(payload.packagingFee || 20),
        platformFee: Number(payload.platformFee || 5),
        gstAmount: Number(payload.gstAmount || 0),
        tipAmount: Number(payload.tipAmount || 0),
        discountAmount: Number(payload.discountAmount || 0),
        totalAmount: Number(payload.totalAmount || 0),
        etaMinutes: Number(payload.etaMinutes || 16),
        items: payload.items.map((item: Record<string, unknown>) => ({
          menuItemId: item.menuItemId ? Number(item.menuItemId) : null,
          name: String(item.name || ''),
          price: Number(item.price || 0),
          quantity: Math.max(1, Number(item.quantity || 1)),
          isVeg: Boolean(item.isVeg),
          customization: String(item.customization || ''),
        })),
      });

      res.status(201).json({ order: created });
    } catch (error) {
      console.error('POST /api/orders failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create order' });
    }
  });

  app.get('/api/orders/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId)) {
        return res.status(400).json({ error: 'Invalid order ID' });
      }
      const order = await getOrderByIdForUser(orderId, user.id);
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }
      res.json({ order });
    } catch (error) {
      console.error('GET /api/orders/:id failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch order' });
    }
  });

  app.patch('/api/orders/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(req.user!.uid, req.user!.email || '', req.user!.name);
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId)) {
        return res.status(400).json({ error: 'Invalid order ID' });
      }
      const { status, etaMinutes } = req.body || {};
      const updated = await updateOrderStatusForUser(
        orderId,
        user.id,
        String(status || 'on_the_way'),
        typeof etaMinutes === 'number' ? etaMinutes : undefined
      );
      if (!updated) {
        return res.status(404).json({ error: 'Order not found' });
      }
      res.json({ order: updated });
    } catch (error) {
      console.error('PATCH /api/orders/:id/status failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update order status' });
    }
  });

  // Google Maps Platform Server Proxies (CF1 Compliant)
  app.post('/api/maps/places/search', async (req, res) => {
    try {
      const { textQuery, lat, lng, radius, openNow, minRating, includedType, pageSize } = req.body || {};
      if (!textQuery || typeof textQuery !== 'string') {
        return res.status(400).json({ error: 'textQuery is required' });
      }
      const result = await searchPlacesViaApi({
        textQuery,
        lat: typeof lat === 'number' ? lat : 12.9352,
        lng: typeof lng === 'number' ? lng : 77.6245,
        radius,
        openNow,
        minRating,
        includedType,
        pageSize,
      });
      if (result.status !== 200) {
        return res.status(result.status).json({
          error: result.error,
          quotaExceeded: result.quotaExceeded,
        });
      }
      res.json({ places: result.places });
    } catch (error) {
      console.error('POST /api/maps/places/search failed:', error);
      res.status(500).json({ error: 'Failed to search Google Maps places' });
    }
  });

  app.post('/api/maps/routes', async (req, res) => {
    try {
      const { origin, destination, travelMode, avoidTolls, avoidHighways } = req.body || {};
      if (!origin || !destination) {
        return res.status(400).json({ error: 'Origin and destination are required' });
      }
      const result = await computeRouteViaApi({
        origin,
        destination,
        travelMode,
        avoidTolls,
        avoidHighways,
      });
      if (result.status !== 200) {
        return res.status(result.status).json({
          error: result.error,
          quotaExceeded: result.quotaExceeded,
        });
      }
      res.json({ route: result.route });
    } catch (error) {
      console.error('POST /api/maps/routes failed:', error);
      res.status(500).json({ error: 'Failed to compute route' });
    }
  });

  // Google Maps Places, Routes & Directions AI Agent (Gemini Maps Grounding + Live Places/Routes)
  app.post('/api/agent/maps', async (req, res) => {
    try {
      const {
        prompt,
        lat = 12.9352,
        lng = 77.6245,
        originQuery,
        destinationQuery,
        travelMode = 'TWO_WHEELER',
      } = req.body || {};

      if (!prompt || typeof prompt !== 'string') {
        return res.status(400).json({ error: 'A question or location query is required.' });
      }

      const ai = getGeminiClient();

      // Detect route intent either via explicit planner fields or natural language ("from X to Y", "directions to Y")
      let resolvedOriginText: string | null = originQuery ? String(originQuery).trim() : null;
      let resolvedDestText: string | null = destinationQuery ? String(destinationQuery).trim() : null;

      if (!resolvedDestText) {
        const fromToMatch = prompt.match(/(?:from)\s+(.+?)\s+(?:to)\s+(.+?)(?:\?|$|\.|by\s|via\s)/i);
        if (fromToMatch) {
          resolvedOriginText = fromToMatch[1].trim();
          resolvedDestText = fromToMatch[2].trim();
        } else {
          const toMatch = prompt.match(/(?:directions|route|navigate|how far|travel time|distance)\s+(?:to|towards)\s+(.+?)(?:\?|$|\.)/i);
          if (toMatch) {
            resolvedDestText = toMatch[1].trim();
          }
        }
      }

      const isRouteQuery = Boolean(resolvedDestText);

      // Run Gemini with Google Maps Grounding in parallel with real Google Maps REST enrichment
      const geminiPromise = ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `You are CraveHub's Bengaluru Google Maps Concierge specializing in real places, restaurants, cafes, neighborhoods, routes, and travel directions.
Answer concisely and helpfully using verified Google Maps data. Use clean bullet points for places or route highlights. Never fabricate ratings, addresses, or travel times.
User's current area coordinates: (${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}) in Bengaluru, India.
User request: ${prompt}`,
              },
            ],
          },
        ],
        config: {
          tools: [{ googleMaps: {} }],
          toolConfig: {
            retrievalConfig: {
              latLng: {
                latitude: Number(lat),
                longitude: Number(lng),
              },
            },
          },
        },
      });

      let computedRoute = null;
      let discoveredPlaces: Array<Record<string, unknown>> = [];
      let quotaExceeded = false;

      if (isRouteQuery && resolvedDestText) {
        const [originSearch, destSearch] = await Promise.all([
          resolvedOriginText
            ? searchPlacesViaApi({ textQuery: `${resolvedOriginText}, Bengaluru`, lat, lng, pageSize: 1 })
            : Promise.resolve({ status: 200, quotaExceeded: false, places: [] }),
          searchPlacesViaApi({ textQuery: `${resolvedDestText}, Bengaluru`, lat, lng, pageSize: 1 }),
        ]);

        if (originSearch.quotaExceeded || destSearch.quotaExceeded) {
          quotaExceeded = true;
        }

        const originPt =
          originSearch.places[0]
            ? { lat: originSearch.places[0].lat, lng: originSearch.places[0].lng, label: originSearch.places[0].name }
            : { lat: Number(lat), lng: Number(lng), label: 'Koramangala (Current Location)' };

        const destPt = destSearch.places[0]
          ? { lat: destSearch.places[0].lat, lng: destSearch.places[0].lng, label: destSearch.places[0].name }
          : null;

        if (destPt) {
          discoveredPlaces = [
            ...(originSearch.places[0] ? [originSearch.places[0]] : []),
            destSearch.places[0],
          ];
          const routeRes = await computeRouteViaApi({
            origin: originPt,
            destination: destPt,
            travelMode,
          });
          if (routeRes.quotaExceeded) quotaExceeded = true;
          computedRoute = routeRes.route;
        }
      } else {
        const placesRes = await searchPlacesViaApi({
          textQuery: prompt,
          lat: Number(lat),
          lng: Number(lng),
          radius: 8000,
          pageSize: 6,
        });
        if (placesRes.quotaExceeded) quotaExceeded = true;
        discoveredPlaces = placesRes.places;
      }

      let answerText = '';
      const sources: Array<{
        title: string;
        uri: string;
        placeId?: string;
        reviewSnippets?: Array<{ text: string; uri?: string }>;
      }> = [];

      try {
        const response = await geminiPromise;
        answerText = response.text || '';

        const groundingMeta = response.candidates?.[0]?.groundingMetadata;
        const chunks = groundingMeta?.groundingChunks || [];
        const seenUris = new Set<string>();

        for (const chunk of chunks) {
          const mapsData = (chunk as {
            maps?: {
              title?: string;
              uri?: string;
              placeId?: string;
              placeAnswerSources?: {
                reviewSnippets?: Array<{ reviewText?: string; text?: string; googleMapsUri?: string }>;
              };
            };
          }).maps;

          if (mapsData?.uri && !seenUris.has(mapsData.uri)) {
            seenUris.add(mapsData.uri);
            const rawSnippets = mapsData.placeAnswerSources?.reviewSnippets || [];
            const reviewSnippets = rawSnippets
              .map((s) => ({
                text: String(s.reviewText || s.text || '').trim(),
                uri: s.googleMapsUri,
              }))
              .filter((s) => s.text.length > 0)
              .slice(0, 2);

            sources.push({
              title: mapsData.title || 'View on Google Maps',
              uri: mapsData.uri,
              placeId: mapsData.placeId,
              reviewSnippets: reviewSnippets.length > 0 ? reviewSnippets : undefined,
            });
          }
        }
      } catch (aiError) {
        console.error('Gemini Maps grounding error:', aiError);
        if (computedRoute) {
          answerText = `Here is the live Google Maps route from **${computedRoute.origin.label}** to **${computedRoute.destination.label}**: **${computedRoute.distanceLabel}** (${computedRoute.durationLabel} via ${computedRoute.summary}).`;
        } else if (discoveredPlaces.length > 0) {
          answerText = `I found **${discoveredPlaces.length} verified places** on Google Maps matching your request near Bengaluru. Select any pin on the map or card below to explore ratings, status, and directions.`;
        } else {
          throw aiError;
        }
      }

      // Append live Places links into sources if Gemini returned none
      if (sources.length === 0 && discoveredPlaces.length > 0) {
        for (const p of discoveredPlaces) {
          if (typeof p.googleMapsUri === 'string') {
            sources.push({
              title: String(p.name || 'Google Maps Place'),
              uri: p.googleMapsUri,
              placeId: typeof p.id === 'string' ? p.id : undefined,
            });
          }
        }
      }

      if (!answerText) {
        answerText = 'I checked Google Maps for your request. Explore the mapped pins and sources below.';
      }

      res.json({
        text: answerText,
        sources,
        places: discoveredPlaces,
        route: computedRoute,
        quotaExceeded,
      });
    } catch (error) {
      console.error('POST /api/agent/maps failed:', error);
      res.status(500).json({
        error: 'Unable to fetch live Google Maps insights right now. Please try again.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CraveHub server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CraveHub server:', err);
  process.exit(1);
});
