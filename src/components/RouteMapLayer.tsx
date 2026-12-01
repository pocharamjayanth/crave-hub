import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

interface RouteMapLayerProps {
  /** Full decoded route coordinates */
  routePoints: LatLngPoint[];
  /** Optional 0..1 progress index to split completed (emerald) vs remaining (saffron) route */
  progressFraction?: number;
  /** Additional points to include when auto-fitting bounds (e.g. discovered places) */
  fitPoints?: LatLngPoint[];
  /** Toggle real-time Google Maps traffic layer */
  showTraffic?: boolean;
  /** Increment to trigger an explicit recenter/fitBounds */
  recenterNonce?: number;
  /** Optional target point to pan/focus the map onto */
  focusPoint?: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  /** Imperative zoom command */
  zoomCommand?: { delta: number; nonce: number } | null;
}

/**
 * Renders live Google Maps polylines (from Routes API encodedPolyline), optional TrafficLayer,
 * automatic bounds fitting, and imperative camera controls inside @vis.gl/react-google-maps.
 */
export function RouteMapLayer({
  routePoints,
  progressFraction,
  fitPoints = [],
  showTraffic = false,
  recenterNonce = 0,
  focusPoint = null,
  zoomCommand = null,
}: RouteMapLayerProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');

  const haloLineRef = useRef<google.maps.Polyline | null>(null);
  const completedLineRef = useRef<google.maps.Polyline | null>(null);
  const remainingLineRef = useRef<google.maps.Polyline | null>(null);
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);

  // Draw or update route polylines
  useEffect(() => {
    if (!map || !mapsLib) return;

    // Clean up existing polylines
    haloLineRef.current?.setMap(null);
    completedLineRef.current?.setMap(null);
    remainingLineRef.current?.setMap(null);
    haloLineRef.current = null;
    completedLineRef.current = null;
    remainingLineRef.current = null;

    if (routePoints.length < 2) return;

    // Subtle dark outer halo for crisp legibility on bright city tiles
    haloLineRef.current = new mapsLib.Polyline({
      path: routePoints,
      geodesic: true,
      strokeColor: '#1e1b18',
      strokeOpacity: 0.22,
      strokeWeight: 9,
      zIndex: 10,
      map,
    });

    if (typeof progressFraction === 'number' && progressFraction > 0 && progressFraction < 1) {
      const splitIdx = Math.max(
        1,
        Math.min(routePoints.length - 1, Math.floor(progressFraction * (routePoints.length - 1)))
      );
      const completedPath = routePoints.slice(0, splitIdx + 1);
      const remainingPath = routePoints.slice(splitIdx);

      completedLineRef.current = new mapsLib.Polyline({
        path: completedPath,
        geodesic: true,
        strokeColor: '#006e2d',
        strokeOpacity: 0.95,
        strokeWeight: 5.5,
        zIndex: 12,
        map,
      });

      remainingLineRef.current = new mapsLib.Polyline({
        path: remainingPath,
        geodesic: true,
        strokeColor: '#fc8019',
        strokeOpacity: 0.95,
        strokeWeight: 5.5,
        zIndex: 11,
        map,
      });
    } else {
      const strokeColor = progressFraction === 1 ? '#006e2d' : '#fc8019';
      remainingLineRef.current = new mapsLib.Polyline({
        path: routePoints,
        geodesic: true,
        strokeColor,
        strokeOpacity: 0.96,
        strokeWeight: 5.5,
        zIndex: 11,
        map,
      });
    }

    return () => {
      haloLineRef.current?.setMap(null);
      completedLineRef.current?.setMap(null);
      remainingLineRef.current?.setMap(null);
    };
  }, [map, mapsLib, routePoints, progressFraction]);

  // Toggle Google Maps Traffic Layer
  useEffect(() => {
    if (!map || !mapsLib) return;
    if (showTraffic) {
      if (!trafficLayerRef.current) {
        trafficLayerRef.current = new mapsLib.TrafficLayer();
      }
      trafficLayerRef.current.setMap(map);
    } else if (trafficLayerRef.current) {
      trafficLayerRef.current.setMap(null);
    }

    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, mapsLib, showTraffic]);

  // Auto-fit map bounds when routePoints, fitPoints, or recenterNonce changes
  useEffect(() => {
    if (!map || !coreLib) return;
    const allPts = [...routePoints, ...fitPoints];
    if (allPts.length === 0) return;

    if (allPts.length === 1) {
      map.panTo(allPts[0]);
      map.setZoom(15);
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    for (const pt of allPts) {
      bounds.extend(pt);
    }
    map.fitBounds(bounds, { top: 84, right: 64, bottom: 84, left: 64 });
  }, [map, coreLib, routePoints, fitPoints, recenterNonce]);

  // Imperative focus onto a specific place/marker
  useEffect(() => {
    if (!map || !focusPoint) return;
    map.panTo({ lat: focusPoint.lat, lng: focusPoint.lng });
    if (typeof focusPoint.zoom === 'number') {
      map.setZoom(focusPoint.zoom);
    }
  }, [map, focusPoint]);

  // Imperative Zoom In / Out
  useEffect(() => {
    if (!map || !zoomCommand) return;
    const currentZoom = map.getZoom() ?? 14;
    const nextZoom = Math.max(10, Math.min(20, currentZoom + zoomCommand.delta));
    map.setZoom(nextZoom);
  }, [map, zoomCommand]);

  return null;
}
