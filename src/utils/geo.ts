const EARTH_RADIUS_KM = 6371.0088;

export function roundCoord(value: number): number {
  return Number(value.toFixed(6));
}

export function isValidCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/**
 * Computes great-circle distance in kilometers (aligned with PostGIS geography ST_Distance).
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * PostGIS ST_MakePoint expects (longitude, latitude) order.
 */
export function toPostGISPointWKT(latitude: number, longitude: number): string {
  const lat = roundCoord(latitude);
  const lng = roundCoord(longitude);
  return `SRID=4326;POINT(${lng} ${lat})`;
}

export function buildGoogleMapsUrl(latitude: number, longitude: number): string {
  const lat = roundCoord(latitude);
  const lng = roundCoord(longitude);
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

export function formatDistanceAr(distanceKm?: number): string {
  if (distanceKm === undefined || !Number.isFinite(distanceKm)) return '';
  if (distanceKm < 1) {
    const meters = Math.max(50, Math.round(distanceKm * 1000));
    return `${meters} م`;
  }
  return `${distanceKm.toFixed(1)} كم`;
}

export function generateEventSlug(title: string, randomSuffix?: string): string {
  const normalized = title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

  const suffix =
    randomSuffix ||
    Math.random().toString(36).slice(2, 7);

  return normalized ? `${normalized}-${suffix}` : `liqaa-${suffix}`;
}
