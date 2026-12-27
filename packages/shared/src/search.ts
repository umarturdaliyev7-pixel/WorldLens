import { parseCoordinates } from "./coordinates";
import type { City, GeoData, Selection } from "./types";

/** Lower-cases and removes accents and apostrophe variants so "Goreme" finds "Göreme" and "Oʻzbekiston" finds "O'zbekiston". */
export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ʻʼ‘’'`]/g, "")
    .toLowerCase()
    .trim();

/** 0 = exact, 1 = starts with, 2 = a word starts with, 3 = contains, null = no match */
export function matchRank(name: string, query: string): number | null {
  const n = normalize(name);
  if (n === query) return 0;
  if (n.startsWith(query)) return 1;
  const at = n.indexOf(query);
  if (at < 0) return null;
  return /[\s\-(,]/.test(n[at - 1]) ? 2 : 3;
}

export function search(input: string, geo: GeoData, cities: City[], limit = 8): Selection[] {
  const point = parseCoordinates(input);
  if (point) return [{ kind: "point", ...point }];
  const query = normalize(input);
  if (!query) return [];

  const hits: { rank: number; type: number; weight: number; item: Selection }[] = [];
  const add = (names: [string, string], type: number, weight: number, item: Selection) => {
    const ranks = names.map((n) => matchRank(n, query)).filter((r) => r !== null);
    if (ranks.length) hits.push({ rank: Math.min(...ranks), type, weight, item });
  };
  for (const country of geo.countries) add([country.name, country.en], 0, country.views, { kind: "country", country });
  for (const place of geo.places) add([place.name, place.en], 1, place.views, { kind: "place", place });
  for (const city of cities) add([city.name, city.en], 2, city.population, { kind: "city", city });
  return hits
    .sort((a, b) => a.rank - b.rank || a.type - b.type || b.weight - a.weight)
    .slice(0, limit)
    .map((h) => h.item);
}

export const selectionKey = (s: Selection) =>
  s.kind === "country" ? `c:${s.country.id}` : s.kind === "place" ? `p:${s.place.id}` : s.kind === "city" ? `t:${s.city.lat},${s.city.lng}` : `x:${s.lat},${s.lng}`;

/** Address of the selection on the explore page. */
export function exploreHref(s: Selection): string {
  if (s.kind === "country") return `/explore?country=${s.country.id}`;
  if (s.kind === "place") return `/explore?place=${s.place.id}`;
  const { lat, lng } = s.kind === "city" ? s.city : s;
  return `/explore?at=${lat},${lng}`;
}
