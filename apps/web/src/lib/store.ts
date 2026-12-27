"use client";
import { useSyncExternalStore } from "react";
import { createPlaces, createStore, isString, type Store } from "@worldlens/shared/store";

export { CURRENCIES } from "@worldlens/shared/store";

const keep = () => localStorage;
const withHook = <T,>(store: Store<T>) => ({ ...store, use: () => useSyncExternalStore(store.subscribe, store.get, () => store.fallback) });

export const places = createPlaces(keep);
export const { toggleSaved, addRecent } = places;
export const savedPlaces = withHook(places.savedPlaces);
export const recent = withHook(places.recent);
export const currency = withHook(createStore<string>(keep, "wl:currency", "USD", isString));
