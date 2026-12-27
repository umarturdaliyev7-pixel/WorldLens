export const CATEGORIES = ["landmark", "historical", "architecture", "museum", "mountain", "nature", "beach"] as const;
export type Category = (typeof CATEGORIES)[number];

export const REGIONS = ["Africa", "Americas", "Asia", "Europe", "Oceania", "Antarctic"] as const;
export type Region = (typeof REGIONS)[number];

export interface WikiRef {
  lang: string;
  title: string;
}

export interface Country {
  /** ISO 3166-1 alpha-2 */
  id: string;
  /** ISO 3166-1 numeric, used by the border data */
  n3: string;
  name: string;
  /** English name, searchable in every language */
  en: string;
  /** Its names in the other languages, for the search */
  also?: string[];
  lat: number;
  lng: number;
  region: Region;
  area: number;
  currency: string | null;
  languages: string[];
  wiki: WikiRef | null;
  views: number;
}

/** The licence of a photo that staff took themselves. */
export const OWN_PHOTO = "All rights reserved";

export interface Photo {
  src: string;
  w: number;
  h: number;
  by: string;
  license: string;
  page: string;
}

export interface Place {
  /** Wikidata id, or the slug of a place added in the admin panel */
  id: string;
  name: string;
  en: string;
  /** Its names in the other languages, for the search */
  also?: string[];
  category: Category;
  country: string;
  countryName: string;
  lat: number;
  lng: number;
  img: Photo;
  wiki: WikiRef | null;
  /** Written by our editors; places from the starting catalogue show their Wikipedia article instead */
  about?: string;
  /** Chosen for the home page in the admin panel */
  featured?: true;
  /** From the reviews of members; missing when there are none */
  rating?: { average: number; count: number };
  unesco: boolean;
  views: number;
  /** A 360° photo within 1 km is known. Missing means unknown: the panorama page still looks for one. */
  pano?: true;
  /** Change in readers against the previous 30 days, percent */
  trend: number;
}

export interface City {
  name: string;
  en: string;
  /** Its names in the other languages, for the search */
  also?: string[];
  country: string;
  lat: number;
  lng: number;
  population: number;
  capital: boolean;
}

export interface GeoData {
  countries: Country[];
  places: Place[];
}

export type Selection =
  | { kind: "country"; country: Country }
  | { kind: "place"; place: Place }
  | { kind: "city"; city: City }
  | { kind: "point"; lat: number; lng: number };
