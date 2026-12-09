import type { LatLng } from "../api/types";

const EARTH_RADIUS_MILES = 3958.8;

export const toRadians = (deg: number) => (deg * Math.PI) / 180;
export const toDegrees = (rad: number) => (rad * 180) / Math.PI;

/** Web Mercator (EPSG:3857) y for a latitude, in radians-based units. */
export function mercatorY(latDeg: number): number {
  return Math.log(Math.tan(Math.PI / 4 + toRadians(latDeg) / 2));
}

/** Inverse of `mercatorY`. */
export function latitudeFromMercatorY(y: number): number {
  return toDegrees(2 * Math.atan(Math.exp(y)) - Math.PI / 2);
}

export function haversineMiles([lat1, lng1]: LatLng, [lat2, lng2]: LatLng): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Cumulative distance in miles at each vertex of a polyline (first entry is 0). */
export function cumulativeMiles(line: LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) {
    out.push(out[i - 1] + haversineMiles(line[i - 1], line[i]));
  }
  return out;
}

/** Point at `mile` along a polyline, given its cumulative distances. Clamps to the ends. */
export function pointAtMile(line: LatLng[], cumulative: number[], mile: number): LatLng {
  if (mile <= 0) return line[0];
  const total = cumulative[cumulative.length - 1];
  if (mile >= total) return line[line.length - 1];
  let i = 1;
  while (cumulative[i] < mile) i++;
  const span = cumulative[i] - cumulative[i - 1];
  const t = span === 0 ? 0 : (mile - cumulative[i - 1]) / span;
  const [aLat, aLng] = line[i - 1];
  const [bLat, bLng] = line[i];
  return [aLat + (bLat - aLat) * t, aLng + (bLng - aLng) * t];
}

/** Miles at which to sample: 0, step, 2·step, …, and always the destination. */
export function sampleMiles(totalMiles: number, step: number): number[] {
  const out: number[] = [];
  for (let m = 0; m < totalMiles; m += step) out.push(m);
  out.push(totalMiles);
  return out;
}
