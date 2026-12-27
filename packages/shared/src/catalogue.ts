import type { Category, City, Country, Photo, Place, WikiRef } from "./types";

type Localized = Record<string, string>;
export type RawPlace = Omit<Place, "name" | "en" | "wiki" | "countryName" | "about"> & { names: Localized; wiki: Localized; about?: Localized };

/** A row of public.destinations with its photos. */
export interface CatalogueRow {
  wikidata_id: string | null;
  slug: string;
  category_id: string;
  country_id: string;
  names: Localized;
  descriptions: Localized;
  wiki: Localized;
  latitude: number;
  longitude: number;
  is_unesco: boolean;
  is_featured: boolean;
  popularity: number;
  trend: number;
  has_panorama: boolean;
  rating_avg: number;
  rating_count: number;
  destination_images: { url: string; width: number; height: number; author: string; license: string; source_url: string; sort_order: number }[];
}

export const fromRow = (r: CatalogueRow): RawPlace[] => {
  const image = [...r.destination_images].sort((a, b) => a.sort_order - b.sort_order)[0];
  if (!image) return []; // every card and panel needs a photo
  const img: Photo = { src: image.url, w: image.width, h: image.height, by: image.author, license: image.license, page: image.source_url };
  return [
    {
      id: r.wikidata_id ?? r.slug,
      category: r.category_id as Category,
      country: r.country_id.trim(),
      names: r.names,
      about: r.descriptions,
      wiki: r.wiki,
      lat: r.latitude,
      lng: r.longitude,
      unesco: r.is_unesco,
      views: r.popularity,
      trend: r.trend,
      img,
      ...(r.has_panorama && { pano: true as const }),
      ...(r.is_featured && { featured: true as const }),
      ...(r.rating_count > 0 && { rating: { average: Number(r.rating_avg), count: r.rating_count } }),
    },
  ];
};

/** Rows of `destinations` as admin_import_places() in the database expects them. */
export const toImport = (p: RawPlace) => ({
  wikidata_id: p.id,
  category_id: p.category,
  country_id: p.country,
  names: p.names,
  wiki: p.wiki,
  latitude: p.lat,
  longitude: p.lng,
  is_unesco: p.unesco,
  popularity: p.views,
  trend: p.trend,
  has_panorama: Boolean(p.pano),
  image: { url: p.img.src, width: p.img.w, height: p.img.h, author: p.img.by, license: p.img.license, source_url: p.img.page },
});

/**
 * Once the starting catalogue is in the database, the database alone decides what is shown.
 * Until then, places added in the admin panel appear next to the starting ones.
 */
export function mergeCatalogue(starting: RawPlace[], rows: CatalogueRow[] | null): RawPlace[] {
  if (!rows?.length) return starting;
  const stored = rows.flatMap(fromRow);
  const known = new Set(starting.map((p) => p.id));
  if (rows.some((r) => r.wikidata_id && known.has(r.wikidata_id))) return stored;
  return [...stored, ...starting].sort((a, b) => b.views - a.views);
}

/** Columns of `destinations` that make a CatalogueRow */
export const CATALOGUE_FIELDS =
  "wikidata_id,slug,category_id,country_id,names,descriptions,wiki,latitude,longitude,is_unesco,is_featured,popularity,trend,has_panorama,rating_avg,rating_count,destination_images(url,width,height,author,license,source_url,sort_order)";

export type RawCountry = Omit<Country, "name" | "en" | "wiki" | "also"> & { names: Localized; wiki: Localized; /** "USA", "AQSH" */ short: string[] };

const pick = (names: Localized, locale: string) => names[locale] ?? names.en;
/** The names that are not on the screen, each once */
const others = (names: Localized, locale: string) => {
  const also = [...new Set(Object.values(names))].filter((n) => n !== names.en && n !== names[locale]);
  return also.length ? { also } : {};
};
const wikiRef = (wiki: Localized, locale: string): WikiRef | null => (wiki[locale] ? { lang: locale, title: wiki[locale] } : wiki.en ? { lang: "en", title: wiki.en } : null);

export const countriesIn = (countries: RawCountry[], locale: string): Country[] => countries.map(({ names, wiki, short, ...c }) => ({ ...c, name: pick(names, locale), en: names.en, also: [...(others(names, locale).also ?? []), ...short], wiki: wikiRef(wiki, locale) }));

/** Places in one language, with the names of their countries. */
export function placesIn(places: RawPlace[], countries: Country[], locale: string): Place[] {
  const countryNames = new Map(countries.map((c) => [c.id, c.name]));
  return places.map(({ names, wiki, about, ...p }) => ({
    ...p,
    name: pick(names, locale),
    en: names.en,
    ...others(names, locale),
    wiki: wikiRef(wiki, locale),
    countryName: countryNames.get(p.country) ?? p.country,
    ...(about && pick(about, locale) && { about: pick(about, locale) }),
  }));
}

export type CityRow = [name: string, country: string, lat: number, lng: number, population: number, capital: 0 | 1, local: Localized | 0];
export const citiesIn = (rows: CityRow[], locale: string): City[] =>
  rows.map(([en, country, lat, lng, population, capital, local]) => ({ en, name: (local && local[locale]) || en, ...(local && others({ ...local, en }, locale)), country, lat, lng, population, capital: capital === 1 }));
