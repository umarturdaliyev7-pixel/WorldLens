import { parseCoordinates } from "./coordinates";
import { pathLength } from "./route";
import type { City, GeoData, Selection } from "./types";

const PLAIN = /^[ \w.,()]*$/;
/** Lower-cases and removes accents, hyphens and apostrophe variants so "Goreme" finds "Göreme" and "Oʻzbekiston" finds "O'zbekiston". */
export const normalize = (s: string) =>
  PLAIN.test(s)
    ? s.toLowerCase().trim()
    : s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[ʻʼ‘’'`´]/g, "")
        .replace(/[-‐–]/g, " ")
        .toLowerCase()
        .trim();

function rankOf(name: string, query: string): number | null {
  if (name === query) return 0;
  const at = name.indexOf(query);
  if (at < 0) return null;
  if (!at) return 1;
  return /[\s(,]/.test(name[at - 1]) ? 2 : 3;
}
/** 0 = exact, 1 = starts with, 2 = a word starts with, 3 = contains, null = no match */
export const matchRank = (name: string, query: string) => rankOf(normalize(name), query);

interface Named {
  name: string;
  en: string;
  also?: string[];
}
const ready = new WeakMap<readonly Named[], string[][]>();
/** The names of every item, ready to compare: its own, the English one, then the other languages. Made once, because there are too many for every letter that is typed. */
function namesOf(items: readonly Named[]): string[][] {
  let names = ready.get(items);
  if (!names) ready.set(items, (names = items.map((i) => [i.name, i.en, ...(i.also ?? [])].map(normalize))));
  return names;
}
/** Does the slow part of the first search ahead of time. */
export const prepareSearch = (...lists: (readonly Named[])[]) => lists.forEach(namesOf);

/** A match in a language that is not on the screen comes after the same match in one that is, and has to start a word. */
function best(names: string[], query: string): number | null {
  let least: number | null = null;
  names.forEach((name, i) => {
    let rank = rankOf(name, query);
    if (rank === null) return;
    if (i > 1) {
      if (rank === 3) return;
      rank += 0.5;
    }
    if (least === null || rank < least) least = rank;
  });
  return least;
}

/** Letters that sound alike become one, so "Buhoro" meets "Buxoro" and "Eyfel" meets "Eiffel". */
const sound = (s: string) =>
  s
    .replace(/kh|x/g, "h")
    .replace(/ck|q|c(?!h)/g, "k")
    .replace(/ph/g, "f")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/(.)\1/g, "$1");
/** The first letter of that, without the work for the rest */
const LIKE: Record<string, string> = { x: "h", q: "k", w: "v", y: "i" };
const firstSound = (s: string, at: number) => {
  const [letter, h] = [s[at], s[at + 1] === "h"];
  if (letter === "k") return h ? "h" : "k";
  if (letter === "c") return h ? "c" : "k";
  return letter === "p" && h ? "f" : (LIKE[letter] ?? letter);
};

/** So many letters more than typed may a word have to be meant */
const LONGER = 3;
/** Letters to change until `name` starts with `query`, or null when there are more than `most` */
function typos(name: string, query: string, most: number): number | null {
  let row = Array.from({ length: query.length + 1 }, (_, i) => i);
  let least = row[query.length];
  for (let n = 0; n < Math.min(name.length, query.length + most); n++) {
    const next = [n + 1];
    for (let q = 1; q <= query.length; q++) next[q] = Math.min(row[q] + 1, next[q - 1] + 1, row[q - 1] + (name[n] === query[q - 1] ? 0 : 1));
    row = next;
    least = Math.min(least, row[query.length]);
  }
  return least <= most ? least : null;
}
function alike(names: string[], query: string, most: number): number | null {
  let least: number | null = null;
  for (const name of names)
    for (let start = 0; start >= 0 && start < name.length; ) {
      const space = name.indexOf(" ", start);
      if (firstSound(name, start) === query[0]) {
        // As many words as were typed
        let end = space;
        for (let words = query.split(" ").length; words > 1 && end >= 0; words--) end = name.indexOf(" ", end + 1);
        const word = sound(name.slice(start, end < 0 ? undefined : end));
        const wrong = word.length > query.length + LONGER ? null : typos(word, query, most);
        if (wrong !== null && (least === null || wrong < least)) least = wrong;
      }
      start = space < 0 ? -1 : space + 1;
    }
  return least;
}

function look(query: string, geo: GeoData, cities: City[], limit: number, rank: (names: string[]) => number | null): Selection[] {
  const hits: { rank: number; type: number; weight: number; item: Selection }[] = [];
  const add = <T extends Named>(items: T[], type: number, weight: (i: T) => number, select: (i: T) => Selection) =>
    namesOf(items).forEach((names, i) => {
      const found = rank(names);
      if (found !== null) hits.push({ rank: found, type, weight: weight(items[i]), item: select(items[i]) });
    });
  add(geo.countries, 0, (c) => c.views, (country) => ({ kind: "country", country }));
  add(geo.places, 1, (p) => p.views, (place) => ({ kind: "place", place }));
  add(cities, 2, (c) => c.population, (city) => ({ kind: "city", city }));
  return hits
    .sort((a, b) => a.rank - b.rank || a.type - b.type || b.weight - a.weight)
    .slice(0, limit)
    .map((h) => h.item);
}

/** Countries, places and cities by a name in any of our languages. When nothing has that name, those that are spelled almost like it. */
export function search(input: string, geo: GeoData, cities: City[], limit = 8): Selection[] {
  const point = parseCoordinates(input);
  if (point) return [{ kind: "point", ...point }];
  const query = normalize(input);
  if (!query) return [];
  const found = look(query, geo, cities, limit, (names) => best(names, query));
  const heard = sound(query);
  if (found.length || heard.length < 4) return found;
  const most = heard.length < 8 ? 1 : 2;
  return look(query, geo, cities, Math.min(limit, 5), (names) => alike(names, heard, most));
}

/** A place this many kilometres from a city belongs to its search results */
const NEAR_CITY = 40;
const close = (city: City, place: { lat: number; lng: number }) => Math.abs(city.lat - place.lat) < 0.5 && pathLength([city, place]) < NEAR_CITY;

/** The ids of the places that have this name, lie in a country with it, or near a city with it. null when nothing is typed. */
export function placesLike(input: string, geo: GeoData, cities: City[]): Set<string> | null {
  const query = normalize(input);
  if (!query) return null;
  const named = <T extends Named>(items: T[], most: number) => {
    const names = namesOf(items);
    return items.filter((_, i) => (best(names[i], query) ?? 9) < most);
  };
  const collect = (countries: string[], places: string[], near: City[]) => {
    const [inside, own] = [new Set(countries), new Set(places)];
    return new Set(geo.places.filter((p) => own.has(p.id) || inside.has(p.country) || near.some((c) => close(c, p))).map((p) => p.id));
  };
  const found = collect(
    named(geo.countries, 9).map((c) => c.id),
    named(geo.places, 9).map((p) => p.id),
    query.length > 2 ? named(cities, 2) : [],
  );
  if (found.size) return found;
  const guess = search(input, geo, cities);
  return collect(
    guess.flatMap((s) => (s.kind === "country" ? [s.country.id] : [])),
    guess.flatMap((s) => (s.kind === "place" ? [s.place.id] : [])),
    guess.flatMap((s) => (s.kind === "city" ? [s.city] : [])),
  );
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
