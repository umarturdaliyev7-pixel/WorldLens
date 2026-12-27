import type { City } from "@worldlens/shared/types";

export interface Label {
  city: City;
  x: number;
  y: number;
  /** Half of the space the name takes */
  half: number;
}
const MOST = 45;
const LINE = 22;

/** Chinese and Japanese signs are as wide as they are high. */
const widthOf = (name: string) => [...name].reduce((sum, sign) => sum + (sign.codePointAt(0)! > 0x2e80 ? 14 : 7.8), 0);

/**
 * City names for the area in view only, more of them the closer the camera is.
 * cities: the biggest first. where: the spot on the screen, or null on the other side of the Earth. free: whether a name of that width is not covered there.
 */
export function pickLabels(cities: readonly City[], metres: number, where: (lat: number, lng: number) => { x: number; y: number } | null, free: (x: number, y: number, half: number) => boolean): Label[] {
  if (metres > 9e6) return [];
  const least = metres > 4e6 ? 3e6 : metres > 1.5e6 ? 6e5 : metres > 5e5 ? 1e5 : 0;
  const shown: Label[] = [];
  for (const city of cities) {
    if (city.population < least && !(city.capital && metres < 6e6)) continue;
    const at = where(city.lat, city.lng);
    if (!at) continue;
    const half = widthOf(city.name) / 2 + 6;
    if (!free(at.x, at.y, half)) continue;
    if (shown.some((s) => Math.abs(s.x - at.x) < s.half + half && Math.abs(s.y - at.y) < LINE)) continue;
    shown.push({ city, ...at, half });
    if (shown.length === MOST) break;
  }
  return shown;
}
