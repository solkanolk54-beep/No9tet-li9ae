import { haversineDistanceKm } from './geo';

export interface GeoPointItem {
  id: string;
  latitude: number;
  longitude: number;
}

export type MapClusterNode<T extends GeoPointItem> =
  | {
      type: 'single';
      item: T;
    }
  | {
      type: 'cluster';
      id: string;
      count: number;
      latitude: number;
      longitude: number;
      items: T[];
      bounds: [[number, number], [number, number]];
    };

function projectToWorldPx(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, latitude));
  const worldSize = 256 * Math.pow(2, zoom);
  const x = ((longitude + 180) / 360) * worldSize;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
  return { x, y };
}

/**
 * Fast Web-Mercator spatial grid clustering for smooth zoomed-out map rendering.
 * At zoom >= minClusterZoom (default 9), returns all individual markers without clustering.
 */
export function clusterPointsByZoom<T extends GeoPointItem>(
  items: T[],
  zoom: number,
  options: { minClusterZoom?: number; gridPx?: number } = {}
): MapClusterNode<T>[] {
  const minClusterZoom = options.minClusterZoom ?? 9;
  const gridPx = options.gridPx ?? 44;

  if (zoom >= minClusterZoom || items.length <= 1) {
    return items.map((item) => ({ type: 'single', item }));
  }

  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const { x, y } = projectToWorldPx(item.latitude, item.longitude, zoom);
    const cellX = Math.floor(x / gridPx);
    const cellY = Math.floor(y / gridPx);
    const key = `${cellX}:${cellY}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const nodes: MapClusterNode<T>[] = [];
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.length === 1) {
      nodes.push({ type: 'single', item: bucket[0] });
      continue;
    }

    let latSum = 0;
    let lngSum = 0;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;

    for (const item of bucket) {
      latSum += item.latitude;
      lngSum += item.longitude;
      if (item.latitude < minLat) minLat = item.latitude;
      if (item.latitude > maxLat) maxLat = item.latitude;
      if (item.longitude < minLng) minLng = item.longitude;
      if (item.longitude > maxLng) maxLng = item.longitude;
    }

    nodes.push({
      type: 'cluster',
      id: `cluster_${zoom}_${key}`,
      count: bucket.length,
      latitude: Number((latSum / bucket.length).toFixed(6)),
      longitude: Number((lngSum / bucket.length).toFixed(6)),
      items: bucket,
      bounds: [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
    });
  }

  return nodes;
}

/**
 * Determines whether the "Search this area" button should appear after panning away.
 */
export function shouldShowSearchAreaButton(
  viewportCenter: { latitude: number; longitude: number },
  activeQueryCenter: { latitude: number; longitude: number },
  thresholdKm = 3
): boolean {
  return (
    haversineDistanceKm(
      viewportCenter.latitude,
      viewportCenter.longitude,
      activeQueryCenter.latitude,
      activeQueryCenter.longitude
    ) >= thresholdKm
  );
}
