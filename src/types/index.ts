export interface Restaurant {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  cuisines: string;
  area: string;
  city: string;
  distanceKm: number;
  deliveryMins: number;
  deliveryTimeLabel: string;
  rating: number;
  ratingCountLabel: string;
  costForTwo: number;
  offerBadge: string;
  offerTone: string;
  isPureVeg: boolean;
  isBestseller: boolean;
  isChain: boolean;
  isLegendary: boolean;
  fssaiCertified: boolean;
  lat: number;
  lng: number;
  imageUrl: string;
}

export interface MenuItem {
  id: number;
  restaurantId: number;
  category: string;
  name: string;
  description: string;
  price: number;
  rating: number;
  ratingCountLabel: string;
  isVeg: boolean;
  isBestseller: boolean;
  isSpicy: boolean;
  badge: string | null;
  customizable: boolean;
  imageUrl: string;
}

export interface Coupon {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  discountType: 'percent' | 'flat' | string;
  discountValue: number;
  maxDiscount: number;
  minOrder: number;
  restaurantSlug: string | null;
  badgeTone: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string;
}

export interface SavedAddress {
  id: number;
  userId: number;
  label: string;
  addressLine: string;
  landmark: string;
  deliveryMins: number;
  lat: number;
  lng: number;
  placeId: string | null;
  isDefault: boolean;
}

export interface OrderItemRecord {
  id: number;
  orderId: number;
  menuItemId: number | null;
  name: string;
  price: number;
  quantity: number;
  isVeg: boolean;
  customization: string;
}

export interface OrderRecord {
  id: number;
  orderCode: string;
  userId: number;
  restaurantId: number;
  addressId: number | null;
  deliveryLabel: string;
  deliveryAddressSnapshot: string;
  deliveryLat: number;
  deliveryLng: number;
  deliveryInstructions: string;
  cookingNote: string;
  noCutlery: boolean;
  paymentMethod: string;
  paymentDetail: string;
  couponCode: string | null;
  itemSubtotal: number;
  deliveryFee: number;
  packagingFee: number;
  platformFee: number;
  gstAmount: number;
  tipAmount: number;
  discountAmount: number;
  totalAmount: number;
  status: 'confirmed' | 'prepared' | 'on_the_way' | 'delivered' | string;
  deliveryPin: string;
  riderName: string;
  riderRating: number;
  riderTrips: string;
  riderVehicle: string;
  etaMinutes: number;
  createdAt: string;
  updatedAt: string;
  restaurant: Restaurant | null;
  items: OrderItemRecord[];
}

export interface CartItem {
  key: string;
  menuItemId: number;
  name: string;
  price: number;
  quantity: number;
  isVeg: boolean;
  customization: string;
  imageUrl: string;
}

export interface MapsPlaceResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  userRatingCount?: number;
  openNow?: boolean;
  primaryType?: string;
  googleMapsUri?: string;
  editorialSummary?: string;
  priceLevel?: string;
}

export interface RouteStep {
  maneuver: string;
  instructions: string;
  distanceMeters: number;
  durationText: string;
}

export interface ComputedRouteResult {
  distanceMeters: number;
  distanceLabel: string;
  durationSeconds: number;
  durationLabel: string;
  encodedPolyline: string;
  summary: string;
  origin: { lat: number; lng: number; label?: string };
  destination: { lat: number; lng: number; label?: string };
  steps: RouteStep[];
  travelMode: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets?: Array<{ text: string; uri?: string }>;
}

export interface MapsAgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: GroundingSource[];
  places?: MapsPlaceResult[];
  route?: ComputedRouteResult | null;
  timestamp: string;
}

export type AppView = 'explore' | 'restaurant' | 'checkout' | 'tracking' | 'agent' | 'offers';
