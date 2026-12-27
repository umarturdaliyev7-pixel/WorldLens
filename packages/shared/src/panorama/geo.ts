import type { LatLng } from "../coordinates";

const RAD = Math.PI / 180;
export const SEARCH_RADIUS = 5000;

export function distanceBetween(a: LatLng, b: LatLng): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Compass direction from a to b, 0 to 360. */
export function bearing(a: LatLng, b: LatLng): number {
  const d = (b.lng - a.lng) * RAD;
  const y = Math.sin(d) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(d);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** Keeps the nearest of every group of points that are closer together than gap, nearest first. */
export function thin<T extends LatLng & { distance: number }>(points: T[], gap: number, limit: number): T[] {
  const kept: T[] = [];
  for (const p of [...points].sort((a, b) => a.distance - b.distance)) {
    if (kept.length === limit) break;
    if (kept.every((k) => distanceBetween(k, p) >= gap)) kept.push(p);
  }
  return kept;
}
