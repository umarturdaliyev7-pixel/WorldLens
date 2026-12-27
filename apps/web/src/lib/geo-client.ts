"use client";
import { citiesIn, type CityRow } from "./catalogue";
import type { GeoData } from "./types";
import { loadAbout as readAbout } from "@worldlens/shared/wiki";

export type { About } from "@worldlens/shared/wiki";

const pending = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = pending.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load().catch((e) => {
      pending.delete(key);
      throw e;
    });
    pending.set(key, p);
  }
  return p;
}
async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

export const loadGeo = (locale: string) => once(`geo:${locale}`, () => json<GeoData>(`/data/geo/${locale}`));

export const loadCities = (locale: string) => once(`cities:${locale}`, async () => citiesIn(await json<CityRow[]>("/data/cities.json"), locale));

export const loadRates = () => once("rates", () => json<{ rates: Record<string, number> }>("/api/rates"));

export const loadAbout = (lang: string, title: string) => once(`about:${lang}:${title}`, () => readAbout(lang, title));
