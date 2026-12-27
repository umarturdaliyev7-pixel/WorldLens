/** A place to keep small texts: localStorage in a browser and in the app. */
export interface Keep {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Store<T> {
  get(): T;
  set(update: (value: T) => T): void;
  subscribe(listener: () => void): () => void;
  fallback: T;
}

type Listen = (type: "storage", listener: () => void) => void;
/** Other tabs of the browser. The app has none. */
const tabs = globalThis as { addEventListener?: Listen; removeEventListener?: Listen; document?: unknown };

/** One value that every part of the page reads and that survives closing it. */
export function createStore<T>(keep: () => Keep, key: string, fallback: T, valid: (v: unknown) => v is T): Store<T> {
  const listeners = new Set<() => void>();
  let raw: string | null | undefined;
  let value = fallback;
  const get = () => {
    let next: string | null = null;
    try {
      next = keep().getItem(key);
    } catch {
      return value; // storage is blocked: keep values for this visit only
    }
    if (next !== raw) {
      raw = next;
      try {
        const parsed: unknown = next === null ? fallback : JSON.parse(next);
        value = valid(parsed) ? parsed : fallback;
      } catch {
        value = fallback;
      }
    }
    return value;
  };
  return {
    get,
    fallback,
    set(update) {
      const next = update(get());
      try {
        keep().setItem(key, JSON.stringify(next));
      } catch {
        value = next;
      }
      listeners.forEach((l) => l());
    },
    subscribe(l) {
      listeners.add(l);
      if (tabs.document) tabs.addEventListener?.("storage", l);
      return () => {
        listeners.delete(l);
        if (tabs.document) tabs.removeEventListener?.("storage", l);
      };
    },
  };
}

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isChanges = (v: unknown): v is Record<string, boolean> => typeof v === "object" && v !== null && !Array.isArray(v);
export const isString = (v: unknown): v is string => typeof v === "string";

/** Saved and opened places on this device. */
export function createPlaces(keep: () => Keep) {
  /** Place ids, newest first */
  const savedPlaces = createStore<string[]>(keep, "wl:saved", [], isIds);
  /** Places saved (true) or removed (false) that the account has not confirmed. Closing the page or losing the connection must not lose them. */
  const unsent = createStore<Record<string, boolean>>(keep, "wl:unsent", {}, isChanges);
  /** "c:UZ" and "p:Q243" keys, newest first */
  const recent = createStore<string[]>(keep, "wl:recent", [], isIds);
  /** Filled in by createSync(), so visitors without an account pay nothing for it. */
  const on = { saved: (() => {}) as (place: string, saved: boolean) => unknown, opened: (() => {}) as (place: string) => unknown };
  return {
    savedPlaces,
    unsent,
    recent,
    on,
    toggleSaved(id: string) {
      const saved = !savedPlaces.get().includes(id);
      savedPlaces.set((ids) => (saved ? [id, ...ids] : ids.filter((i) => i !== id)));
      unsent.set((changes) => ({ ...changes, [id]: saved }));
      on.saved(id, saved);
    },
    addRecent(key: string) {
      const isNew = recent.get()[0] !== key;
      recent.set((keys) => [key, ...keys.filter((k) => k !== key)].slice(0, 24));
      if (isNew && key.startsWith("p:")) on.opened(key.slice(2));
    },
  };
}
export type Places = ReturnType<typeof createPlaces>;

export const CURRENCIES = ["USD", "EUR", "GBP", "UZS", "RUB", "KZT", "TRY", "AED", "SAR", "CNY", "JPY", "INR", "KRW", "BRL", "MXN", "CAD", "AUD", "CHF"] as const;
