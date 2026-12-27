"use client";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { loadCities, loadGeo } from "./geo-client";
import type { City, GeoData } from "./types";

type State = { geo: GeoData | null; cities: City[] | null; failed: boolean };

/** Countries, places and cities in the current language. With eager=false nothing loads until load() is called. */
export function useGeo(eager = true): State & { load(): void } {
  const locale = useLocale();
  const [state, setState] = useState<State>({ geo: null, cities: null, failed: false });
  const load = useCallback(() => {
    loadGeo(locale).then(
      (geo) => setState((s) => (s.geo === geo ? s : { ...s, geo, failed: false })),
      () => setState((s) => ({ ...s, failed: true })),
    );
    loadCities(locale).then(
      (cities) => setState((s) => (s.cities === cities ? s : { ...s, cities })),
      () => {}, // countries and places still work without the city list
    );
  }, [locale]);
  useEffect(() => {
    if (eager) load();
  }, [eager, load]);
  return { ...state, load };
}
