import { createPlaces, createStore, CURRENCIES, isString, type Store } from "@worldlens/shared/store";
import { useSyncExternalStore } from "react";

/** Small texts that stay on this phone. polyfills.ts puts a localStorage backed by SQLite in place. */
export const keep = () => localStorage;

export const useStore = <T>(store: Store<T>) => useSyncExternalStore(store.subscribe, store.get, () => store.fallback);

export const places = createPlaces(keep);
export const { savedPlaces, recent, toggleSaved, addRecent } = places;

export const currency = createStore<string>(keep, "wl:currency", "USD", (v): v is string => CURRENCIES.some((c) => c === v));

export type Look = "system" | "dark" | "light";
export const look = createStore<Look>(keep, "wl:look", "system", (v): v is Look => v === "system" || v === "dark" || v === "light");

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
/** How much this phone can draw, see GlobeView. -1 until it is known. */
export const globeLevel = createStore<number>(keep, "wl:globe", -1, (v): v is number => v === -1 || isCount(v));
/** Times in a row that the globe was started and the app ended before it was drawn */
export const globeStarts = createStore<number>(keep, "wl:globe-starts", 0, isCount);

/** The language that was chosen in the app; empty means the phone's own */
export const chosenLocale = createStore<string>(keep, "wl:locale", "", isString);
