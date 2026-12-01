export const MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
export const DEFAULT_MAP_ID = 'DEMO_MAP_ID';

export const BENGALURU_DEFAULT_CENTER = {
  lat: 12.9352,
  lng: 77.6245,
};

export const CRAVEHUB_IMAGES = {
  biryani: '/src/assets/images/biryani_feast_hero_1795090841951.jpg',
  pizza: '/src/assets/images/artisan_pizza_hero_1795090834418.jpg',
  burger: '/src/assets/images/gourmet_burger_wings_1795090836544.jpg',
  andhra: '/src/assets/images/andhra_chicken_starters_1795090858634.jpg',
  southIndian: '/src/assets/images/south_indian_dosa_desserts_1795090832244.jpg',
  desserts: '/src/assets/images/bakery_sushi_desserts_1795090833431.jpg',
  asian: '/src/assets/images/asian_sushi_ramen_1795091067682.jpg',
  northIndian: '/src/assets/images/north_indian_curry_kebab_1795091083947.jpg',
  rolls: '/src/assets/images/kathi_rolls_shawarma_1795091075465.jpg',
  rider: '/src/assets/images/delivery_partner_portrait_1795091068178.jpg',
} as const;

export function notifyMapsQuotaExceeded() {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

export function checkResponseForMapsQuota(status: number, payload: unknown): boolean {
  if (status === 429) {
    notifyMapsQuotaExceeded();
    return true;
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const err = obj.error as Record<string, unknown> | undefined;
    if (
      obj.quotaExceeded === true ||
      err?.status === 'RESOURCE_EXHAUSTED' ||
      obj.status === 'OVER_QUERY_LIMIT'
    ) {
      notifyMapsQuotaExceeded();
      return true;
    }
  }
  return false;
}

export function checkSdkErrorForMapsQuota(error: unknown): boolean {
  const msg = String(error instanceof Error ? error.message : error);
  if (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  ) {
    notifyMapsQuotaExceeded();
    return true;
  }
  return false;
}

/**
 * Decodes a Google Maps encoded polyline string into an array of {lat, lng} points.
 */
export function decodePolyline(encoded: string): Array<{ lat: number; lng: number }> {
  if (!encoded) return [];
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

export function formatINR(amount: number, showDecimals = false): string {
  const value = Number.isFinite(amount) ? amount : 0;
  if (showDecimals) {
    return `₹${value.toFixed(2)}`;
  }
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}
