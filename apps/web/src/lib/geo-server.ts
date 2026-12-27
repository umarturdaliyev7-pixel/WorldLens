import "server-only";
import { cache } from "react";
import countriesRaw from "@/data/countries.json";
import metaRaw from "@/data/meta.json";
import panoramasRaw from "@/data/panoramas.json";
import placesRaw from "@/data/places.json";
import { CATALOGUE_FIELDS, countriesIn, mergeCatalogue, placesIn, type CatalogueRow, type RawCountry, type RawPlace } from "./catalogue";
import { hasSupabase, SUPABASE_KEY, SUPABASE_URL } from "./supabase/config";
import type { Country, GeoData } from "./types";

/** Pages built from the catalogue carry this tag; the admin panel renews them after every change. */
export const CATALOGUE_TAG = "catalogue";
const PAGE = 500;

export const startingPlaces = placesRaw as unknown as RawPlace[];
export const startingPanoramas = new Set(panoramasRaw as string[]);
const bundled = startingPlaces.map((p) => (startingPanoramas.has(p.id) ? { ...p, pano: true as const } : p));

/** Published places from Supabase, or null when the project has no tables yet. */
async function published(): Promise<CatalogueRow[] | null> {
  if (!hasSupabase) return null;
  const rows: CatalogueRow[] = [];
  try {
    for (let offset = 0; ; offset += PAGE) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/destinations?select=${CATALOGUE_FIELDS}&order=popularity.desc,id&limit=${PAGE}&offset=${offset}`, {
        headers: { apikey: SUPABASE_KEY },
        signal: AbortSignal.timeout(20000),
        next: { tags: [CATALOGUE_TAG], revalidate: 3600 },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Supabase answered ${res.status}`);
      const page: CatalogueRow[] = await res.json();
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  } catch (e) {
    // While building, the starting catalogue stands in. Later, failing keeps the last good page instead of replacing it.
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") throw e;
    console.warn("The catalogue did not load from Supabase; using the starting catalogue.", (e as Error).message);
    return null;
  }
}

const countriesOf = cache((locale: string): Country[] => countriesIn(countriesRaw as unknown as RawCountry[], locale));

/** The catalogue in one language, most read first. */
export const getGeo = cache(async (locale: string): Promise<GeoData> => {
  const countries = countriesOf(locale);
  return { countries, places: placesIn(mergeCatalogue(bundled, await published()), countries, locale) };
});

/** For country menus, by name. */
export const countryOptions = (locale: string) =>
  countriesOf(locale)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));

/** The 30 days the readership figures cover, formatted for the locale. */
export function readershipPeriod(locale: string): string {
  const { from, to } = metaRaw as { from: string; to: string };
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatRange(new Date(from), new Date(to));
}
