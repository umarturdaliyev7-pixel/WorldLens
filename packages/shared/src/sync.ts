import type { Client } from "./account";
import type { Keep, Places } from "./store";

/** Account whose places this device holds. Set after the first exchange with the database. */
const OWNER = "wl:owner";

interface Synced {
  saved: string[];
  recent: string[];
}

const withChanges = (ids: string[], changes: Record<string, boolean>) => [...Object.keys(changes).filter((id) => changes[id] && !ids.includes(id)), ...ids.filter((id) => changes[id] !== false)];

/** Keeps saved and opened places in the account. Signing in for the first time adds what this device already had. */
export function createSync({ client, keep, places, signedIn, onAccount }: { client: Client; keep(): Keep; places: Places; signedIn(): boolean; onAccount(watch: (a: { id: string }) => void): unknown }) {
  const { savedPlaces, unsent, recent } = places;
  const owner = () => {
    try {
      return keep().getItem(OWNER);
    } catch {
      return null;
    }
  };

  /** Tells the account about one change. Without a connection it stays in the list for the next visit. */
  async function send(place: string, saved: boolean) {
    const { error } = await (await client()).rpc("save_place", { p_place: place, p_saved: saved });
    if (error && !error.code) return;
    unsent.set((changes) => Object.fromEntries(Object.entries(changes).filter(([id, now]) => id !== place || now !== saved)));
    // Show what the account really holds when it refuses the change.
    if (error) savedPlaces.set((ids) => withChanges(ids, { [place]: !saved }));
  }

  async function exchange(id: string) {
    const merge = owner() !== id;
    if (!merge) for (const [place, saved] of Object.entries(unsent.get())) await send(place, saved);
    const sent = merge ? unsent.get() : {}; // the first time the whole list goes along
    const { data, error } = await (await client()).rpc("sync_places", { p_saved: savedPlaces.get(), p_recent: recent.get().flatMap((k) => (k.startsWith("p:") ? [k.slice(2)] : [])), p_merge: merge });
    if (error || !data) return;
    const stored = data as Synced;
    unsent.set((changes) => Object.fromEntries(Object.entries(changes).filter(([place, saved]) => sent[place] !== saved)));
    savedPlaces.set(() => withChanges(stored.saved, unsent.get()));
    const countries = recent.get().filter((k) => k.startsWith("c:"));
    if (merge || !recent.get().length) recent.set(() => [...stored.recent.map((p) => `p:${p}`), ...countries].slice(0, 24));
    try {
      keep().setItem(OWNER, id);
    } catch {
      // storage is blocked: the next visit merges again, which changes nothing
    }
  }

  let started = false;
  // One request after another, so an older answer never covers a newer change.
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = (work: () => Promise<void>) => void (turn = turn.then(work).catch((e: Error) => console.warn("Saved places were not sent.", e.message)));

  return {
    start() {
      if (started) return;
      started = true;
      onAccount(({ id }) => inTurn(() => exchange(id)));
      places.on.saved = (place, saved) => {
        if (signedIn()) inTurn(() => send(place, saved));
      };
      places.on.opened = async (place) => {
        if (signedIn()) await (await client()).rpc("record_visit", { p_place: place });
      };
    },
    /** After logging out, places kept in the account must not stay on a shared device. */
    forget() {
      if (!owner()) return;
      savedPlaces.set(() => []);
      unsent.set(() => ({}));
      recent.set(() => []);
      try {
        keep().removeItem(OWNER);
      } catch {
        // nothing was stored
      }
    },
  };
}
