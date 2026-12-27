import { readBorders, type Borders, type BordersFile } from "@worldlens/shared/borders";
import { CATALOGUE_FIELDS, citiesIn, countriesIn, mergeCatalogue, placesIn, type CatalogueRow, type CityRow, type RawCountry, type RawPlace } from "@worldlens/shared/catalogue";
import type { City, Country, GeoData, Place } from "@worldlens/shared/types";
import { loadAbout as readAbout } from "@worldlens/shared/wiki";
import { useMemo, useSyncExternalStore } from "react";
import { hasSupabase } from "./config";
import { flagOf } from "./flag";
import { useLocale, useTranslations } from "./i18n";
import { keep } from "./keep";
import { supabase } from "./supabase";

/* eslint-disable @typescript-eslint/no-require-imports */
/** The starting catalogue travels with the app, so it opens without a connection. */
const files = {
  places: () => require("@web/src/data/places.json") as RawPlace[],
  panoramas: () => require("@web/src/data/panoramas.json") as string[],
  countries: () => require("@web/src/data/countries.json") as RawCountry[],
  meta: () => require("@web/src/data/meta.json") as { from: string; to: string },
  cities: () => require("@web/public/data/cities.json") as CityRow[],
  borders: () => require("@web/public/data/borders.json") as BordersFile,
  plainBorders: () => require("world-atlas/countries-110m.json") as BordersFile,
};
/* eslint-enable */

const KEY = "wl:catalogue";
const FRESH = 12 * 36e5;
const PAGE = 500;

let rows: CatalogueRow[] | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Shows the places of the last visit at once and asks for newer ones when they are half a day old. */
export async function startCatalogue() {
  let at = 0;
  try {
    const stored = JSON.parse(keep().getItem(KEY) ?? "null") as { at: number; rows: CatalogueRow[] } | null;
    if (stored?.rows.length) {
      rows = stored.rows;
      at = stored.at;
      listeners.forEach((l) => l());
    }
  } catch {
    // damaged: it is loaded again
  }
  if (hasSupabase && Date.now() - at > FRESH) await refreshCatalogue().catch((e: Error) => console.warn("The catalogue did not load.", e.message));
}

export async function refreshCatalogue() {
  const client = await supabase();
  const next: CatalogueRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await client.from("destinations").select(CATALOGUE_FIELDS).order("popularity", { ascending: false }).order("id").range(offset, offset + PAGE - 1);
    if (error) throw new Error(error.message);
    next.push(...(data as unknown as CatalogueRow[]));
    if (data.length < PAGE) break;
  }
  if (!next.length) return;
  rows = next;
  listeners.forEach((l) => l());
  try {
    keep().setItem(KEY, JSON.stringify({ at: Date.now(), rows }));
  } catch {
    // no room: the next start loads it again
  }
}

const memory = new Map<string, unknown>();
function once<T>(key: string, make: () => T): T {
  if (!memory.has(key)) memory.set(key, make());
  return memory.get(key) as T;
}

const bundled = () =>
  once("bundled", () => {
    const known = new Set(files.panoramas());
    return files.places().map((p) => (known.has(p.id) ? { ...p, pano: true as const } : p));
  });
const countriesOf = (locale: string): Country[] => once(`countries:${locale}`, () => countriesIn(files.countries(), locale));

/** Countries and places in the language of the app, most read first */
export function useGeo(): GeoData & { place(id: string): Place | undefined; country(id: string): Country | undefined } {
  const locale = useLocale();
  const now = useSyncExternalStore(subscribe, () => rows, () => rows);
  return useMemo(() => {
    const countries = countriesOf(locale);
    const places = placesIn(mergeCatalogue(bundled(), now), countries, locale);
    const byId = new Map(places.map((p) => [p.id, p]));
    const byCode = new Map(countries.map((c) => [c.id, c]));
    return { countries, places, place: (id) => byId.get(id), country: (id) => byCode.get(id) };
  }, [locale, now]);
}

/** Cities in the language of the app, the biggest first */
export const useCities = (): City[] => {
  const locale = useLocale();
  return once(`cities:${locale}`, () => citiesIn(files.cities(), locale));
};
/** Exact, but it takes a weak phone a moment to read them */
export const borders = (): Borders => once("borders", () => readBorders(files.borders()));
/** Enough for the whole Earth, and there at once */
export const plainBorders = (): Borders => once("plainBorders", () => readBorders(files.plainBorders()));

/** The 30 days the numbers of readers cover */
export const readershipPeriod = () => {
  const { from, to } = files.meta();
  return [new Date(from), new Date(to)] as const;
};

function onceLoaded<T>(key: string, load: () => Promise<T>): Promise<T> {
  return once(key, () =>
    load().catch((e) => {
      memory.delete(key);
      throw e;
    }),
  );
}
export const loadAbout = (lang: string, title: string) => onceLoaded(`about:${lang}:${title}`, () => readAbout(lang, title));
/** Units of each currency for one dollar, renewed once a day by the source */
export const loadRates = () =>
  onceLoaded("rates", async () => {
    const res = await fetch("https://open.er-api.com/v6/latest/USD");
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()) as { rates: Record<string, number> };
  });

/** All countries by name, for a field that may also stay empty */
export function useCountryOptions() {
  const locale = useLocale();
  const t = useTranslations("account");
  return useMemo(() => [{ value: "", title: t("countryNone") }, ...countriesOf(locale).map((c) => ({ value: c.id, title: `${flagOf(c.id)}  ${c.name}`, name: c.name })).sort((a, b) => a.name.localeCompare(b.name, locale))], [locale, t]);
}
