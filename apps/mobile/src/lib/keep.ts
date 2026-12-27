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

/** The language that was chosen in the app; empty means the phone's own */
export const chosenLocale = createStore<string>(keep, "wl:locale", "", isString);
