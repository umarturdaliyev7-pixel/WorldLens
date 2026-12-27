import type { Client } from "./account";

export interface ListItem {
  place: string;
  /** Plans only */
  day?: number;
  note: string;
}

/** A travel plan or a collection, as the database function my_lists() returns it. */
export interface List {
  kind: "trip" | "collection";
  id: string;
  name: string;
  is_public: boolean;
  /** Last part of the link when it is shared */
  slug: string;
  /** Time of the last change; the database refuses to overwrite a newer one */
  version: string;
  items: ListItem[];
  /** Plans only */
  start_date?: string | null;
  days?: number;
}

export type Draft = Pick<List, "kind" | "name" | "items" | "start_date" | "days">;

export const MAX_DAYS = 60;

export interface ListState {
  owner: string | null;
  lists: List[] | null;
  failed: boolean;
  /** What the free plan allows, from the admin panel */
  limits: { collections: number; trips: number; days: number };
  saving: Record<string, boolean>;
  /** Message keys (lists.errors.*) by list */
  errors: Record<string, string | undefined>;
}

export const NO_LISTS: ListState = { owner: null, lists: null, failed: false, limits: { collections: 3, trips: 3, days: 7 }, saving: {}, errors: {} };

const REFUSED = ["trip_limit", "collection_limit", "day_limit", "too_many_places", "changed_elsewhere", "not_found", "name_required"];
function errorKey(error: { code?: string; message: string }): string {
  const known = REFUSED.find((k) => error.message.includes(k));
  if (known) return known;
  if (/JWT|permission denied|row-level/.test(error.message)) return "session";
  // Without an answer from the server there is no code.
  return error.code ? "unknown" : "network";
}

/** Plans and collections of the signed-in person. lists is null until they have loaded. */
export function createLists(client: Client) {
  let state = NO_LISTS;
  const listeners = new Set<() => void>();
  const set = (next: Partial<ListState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  async function load(owner: string) {
    if (state.owner !== owner) set({ ...NO_LISTS, owner });
    else set({ failed: false });
    try {
      const c = await client();
      const [lists, settings] = await Promise.all([c.rpc("my_lists"), c.from("platform_settings").select("key,value")]);
      if (state.owner !== owner) return;
      if (lists.error) throw lists.error;
      const limit = (key: string, otherwise: number) => Number(settings.data?.find((s) => s.key === key)?.value ?? otherwise);
      set({ lists: lists.data as List[], limits: { collections: limit("free_collections", 3), trips: limit("free_trips", 3), days: limit("free_trip_days", 7) } });
    } catch (e) {
      console.warn("Plans and collections did not load.", (e as Error).message);
      if (state.owner === owner) set({ failed: true });
    }
  }

  const put = (list: List) => set({ lists: state.lists?.map((l) => (l.id === list.id ? list : l)) ?? null });

  async function send(list: Draft | List): Promise<{ list: List } | { error: string }> {
    try {
      const { data, error } = await (await client()).rpc("save_list", { p: list });
      return error ? { error: errorKey(error) } : { list: data as List };
    } catch {
      return { error: "network" };
    }
  }

  /** Saves the newest state of a list. Changes made while a save is on its way go out together right after it. */
  async function save(id: string) {
    if (state.saving[id]) return;
    set({ saving: { ...state.saving, [id]: true }, errors: { ...state.errors, [id]: undefined } });
    const finish = (error?: string) => set({ saving: { ...state.saving, [id]: false }, errors: { ...state.errors, [id]: error } });
    for (;;) {
      const sent = state.lists?.find((l) => l.id === id);
      if (!sent) return finish();
      const answer = await send(sent);
      const current = state.lists?.find((l) => l.id === id);
      if ("error" in answer) {
        // The database refused: show what it holds. Without a connection the change stays here and can be sent again.
        if (answer.error !== "network" && state.owner) await load(state.owner);
        return finish(answer.error);
      }
      if (!current || current === sent) {
        if (current) put(answer.list);
        return finish();
      }
      put({ ...current, version: answer.list.version });
    }
  }

  return {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    load,
    /** Changes a list at once on the page and then in the account. */
    change(id: string, change: (list: List) => List) {
      const list = state.lists?.find((l) => l.id === id);
      if (!list) return;
      put(change(list));
      void save(id);
    },
    retry: (id: string) => void save(id),
    async create(draft: Draft): Promise<{ list: List } | { error: string }> {
      const answer = await send(draft);
      if ("list" in answer) set({ lists: [answer.list, ...(state.lists ?? [])] });
      return answer;
    },
    async remove(id: string): Promise<string | null> {
      try {
        const { error } = await (await client()).rpc("delete_list", { p_id: id });
        if (error) return errorKey(error);
        set({ lists: state.lists?.filter((l) => l.id !== id) ?? null });
        return null;
      } catch {
        return "network";
      }
    },
  };
}

/** Moves a stop one place earlier (-1) or later (1), over the edge of its day into the next one. */
export function moveItem(list: List, index: number, step: 1 | -1): List {
  const items = [...list.items];
  const item = items[index];
  const other = items[index + step];
  const day = (item.day ?? 1) + step;
  if (list.kind === "trip" && other?.day !== item.day) {
    if (day < 1 || day > (list.days ?? 1)) return list;
    items[index] = { ...item, day };
  } else {
    if (!other) return list;
    [items[index], items[index + step]] = [other, item];
  }
  return { ...list, items };
}

/** Adds a place at the end of a day (plans) or at the end (collections). */
export function addItem(list: List, place: string, day = 1): List {
  if (list.kind === "collection") return list.items.some((i) => i.place === place) ? list : { ...list, items: [...list.items, { place, note: "" }] };
  const at = list.items.findLastIndex((i) => (i.day ?? 1) <= day) + 1;
  return { ...list, items: list.items.toSpliced(at, 0, { place, day, note: "" }) };
}

export const removeItem = (list: List, index: number): List => ({ ...list, items: list.items.toSpliced(index, 1) });

/** Puts a stop at the end of another day. */
export function setDay(list: List, index: number, day: number): List {
  const { place, note } = list.items[index];
  const moved = addItem(removeItem(list, index), place, day);
  const at = moved.items.findLastIndex((i) => i.place === place && i.day === day);
  return { ...moved, items: moved.items.with(at, { place, day, note }) };
}

/** A shorter plan keeps its places: those of the days that go away move to the last day. */
export const setDays = (list: List, days: number): List => ({ ...list, days, items: list.items.map((i) => ({ ...i, day: Math.min(i.day ?? 1, days) })) });
