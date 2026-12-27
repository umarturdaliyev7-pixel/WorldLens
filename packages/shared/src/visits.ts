import type { SupabaseClient } from "@supabase/supabase-js";
import type { Client } from "./account";
import { formatCoordinates, parseCoordinates } from "./coordinates";
import type { Place, Selection } from "./types";

/** Where a photo lies in the private bucket "journal", and its size in pixels */
export interface VisitPhoto {
  path: string;
  w: number;
  h: number;
}

/** An entry of the travel journal: somewhere this person has been. Only they can see it. */
export interface Visit {
  id: string;
  /** Id in the catalogue; null for any other spot */
  place: string | null;
  name: string;
  latitude: number;
  longitude: number;
  /** YYYY-MM-DD */
  visited_on: string | null;
  note: string;
  photos: VisitPhoto[];
}

/** A photo that is not stored yet. The body is made smaller, and without its hidden data, before it gets here. */
export interface NewPhoto {
  body: Blob | Uint8Array;
  type: string;
  w: number;
  h: number;
}

export type VisitDraft = Omit<Visit, "id" | "photos"> & { id?: string; photos: (VisitPhoto | NewPhoto)[] };

export const MAX_PHOTOS = 12;
/** The longer side of a stored photo */
export const PHOTO_SIDE = 1600;
const BUCKET = "journal";
const COLUMNS = "id,place,name,latitude,longitude,visited_on,note,photos";
/** Links to photos end after this many seconds. */
const LINK_TIME = 3600;

export interface VisitState {
  owner: string | null;
  /** Newest first; null until they have loaded */
  visits: Visit[] | null;
  failed: boolean;
  /** The database does not have the journal yet */
  missing: boolean;
  /** Temporary addresses of photos, by path */
  links: Record<string, string>;
  /** How many photos the free plan has room for */
  room: number;
}

export const NO_VISITS: VisitState = { owner: null, visits: null, failed: false, missing: false, links: {}, room: 60 };

/** By date, newest first; entries without a date come last. */
export const byDate = (a: Visit, b: Visit) => (b.visited_on ?? "").localeCompare(a.visited_on ?? "") || a.name.localeCompare(b.name);

/** A name nobody has yet. Phones may lack crypto.randomUUID; the names are no secret, because the bucket is private. */
const freshName = () => globalThis.crypto?.randomUUID?.() ?? "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

const isStored = (p: VisitPhoto | NewPhoto): p is VisitPhoto => "path" in p;

function errorKey(error: { code?: string; message: string }): string {
  if (error.message.includes("visit_limit")) return "visit_limit";
  if (/JWT|permission denied|row-level/.test(error.message)) return "session";
  return error.code ? "unknown" : "network";
}

export function createVisits(client: Client) {
  let state = NO_VISITS;
  let signedAt = 0;
  const listeners = new Set<() => void>();
  const set = (next: Partial<VisitState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  /** Asks for links to photos that have none yet. */
  async function link(paths: string[]) {
    const { owner } = state;
    const wanted = paths.filter((p) => !state.links[p]);
    for (let i = 0; i < wanted.length; i += 100) {
      const { data } = await (await client()).storage.from(BUCKET).createSignedUrls(wanted.slice(i, i + 100), LINK_TIME);
      if (state.owner !== owner) return;
      set({ links: { ...state.links, ...Object.fromEntries((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : []))) } });
    }
  }
  const covers = () => (state.visits ?? []).flatMap((v) => v.photos[0]?.path ?? []);

  async function load(owner: string) {
    if (state.owner !== owner) set({ ...NO_VISITS, owner });
    else set({ failed: false });
    try {
      const c = await client();
      const [visits, room] = await Promise.all([c.from("visits").select(COLUMNS), c.from("platform_settings").select("value").eq("key", "free_photos")]);
      if (state.owner !== owner) return;
      if (visits.error) {
        // The table does not exist: the project has not had this update yet.
        if (/^(42P01|PGRST205)$/.test(visits.error.code)) return set({ visits: [], missing: true });
        throw visits.error;
      }
      set({ visits: (visits.data as Visit[]).sort(byDate), missing: false, room: Number(room.data?.[0]?.value ?? NO_VISITS.room) });
      signedAt = Date.now();
      await link(covers());
    } catch (e) {
      console.warn("The travel journal did not load.", (e as Error).message);
      if (state.owner === owner) set({ failed: true });
    }
  }

  return {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    load,
    /** Links to all photos of an entry */
    open: (visit: Visit) => link(visit.photos.map((p) => p.path)).catch(() => {}),
    /** For a photo that does not open: its link may have ended. */
    async renew(visit?: Visit) {
      if (Date.now() - signedAt < 60_000) return;
      signedAt = Date.now();
      set({ links: {} });
      await link([...covers(), ...(visit?.photos.map((p) => p.path) ?? [])]).catch(() => {});
    },
    /** Stores new photos and then the entry. If anything fails, no half of it stays behind. Returns the entry or a message key (visits.errors.*). */
    async save(draft: VisitDraft): Promise<{ visit: Visit } | { error: string }> {
      const { owner } = state;
      if (!owner) return { error: "session" };
      const added: string[] = [];
      try {
        const c = await client();
        const bucket = c.storage.from(BUCKET);
        const undo = () => (added.length ? bucket.remove(added).catch(() => {}) : undefined);
        const photos: VisitPhoto[] = [];
        for (const p of draft.photos) {
          if (isStored(p)) {
            photos.push(p);
            continue;
          }
          const path = `${owner}/${freshName()}.${p.type === "image/webp" ? "webp" : p.type === "image/png" ? "png" : "jpg"}`;
          const { error } = await bucket.upload(path, p.body, { contentType: p.type, cacheControl: "3600" });
          if (error) {
            await undo();
            return { error: /row-level|policy/i.test(error.message) ? "photo_limit" : /exceeded|too large/i.test(error.message) ? "photo_size" : "upload" };
          }
          added.push(path);
          photos.push({ path, w: p.w, h: p.h });
        }
        const { id, ...rest } = draft;
        const row = { ...rest, photos, updated_at: new Date().toISOString() };
        const { data, error } = await (id ? c.from("visits").update(row).eq("id", id) : c.from("visits").insert(row)).select(COLUMNS).single();
        if (error) {
          await undo();
          return { error: errorKey(error) };
        }
        const visit = data as Visit;
        const before = state.visits?.find((v) => v.id === id);
        const dropped = before?.photos.filter((p) => !photos.some((x) => x.path === p.path)).map((p) => p.path) ?? [];
        if (dropped.length) await bucket.remove(dropped).catch(() => {});
        set({ visits: [visit, ...(state.visits ?? []).filter((v) => v.id !== visit.id)].sort(byDate) });
        await link(visit.photos.map((p) => p.path)).catch(() => {});
        return { visit };
      } catch {
        return { error: "network" };
      }
    },
    async remove(visit: Visit): Promise<string | null> {
      try {
        const c = await client();
        const { error } = await c.from("visits").delete().eq("id", visit.id);
        if (error) return errorKey(error);
        if (visit.photos.length) await c.storage.from(BUCKET).remove(visit.photos.map((p) => p.path)).catch(() => {});
        set({ visits: state.visits?.filter((v) => v.id !== visit.id) ?? null });
        return null;
      } catch {
        return "network";
      }
    },
  };
}

/** Removes every photo of a journal, when its account goes. The rows go with the account. */
export async function removeAllPhotos(client: SupabaseClient, user: string) {
  const bucket = client.storage.from(BUCKET);
  for (let round = 0; round < 30; round++) {
    const { data } = await bucket.list(user, { limit: 100 });
    if (!data?.length) return;
    const { error } = await bucket.remove(data.map((f) => `${user}/${f.name}`));
    if (error) return;
  }
}

/** Address of "My trips" with the form open for this spot */
export function visitHref(s: Selection): string {
  if (s.kind === "place") return `/my-trips?been=${s.place.id}`;
  const at = s.kind === "country" ? s.country : s.kind === "city" ? s.city : s;
  return `/my-trips?been=${at.lat},${at.lng}${"name" in at ? `&name=${encodeURIComponent(at.name)}` : ""}`;
}

export type Spot = Pick<Visit, "place" | "name" | "latitude" | "longitude">;

/** What a selection becomes in the journal */
export function spotOf(s: Selection): Spot {
  if (s.kind === "place") return { place: s.place.id, name: s.place.name, latitude: s.place.lat, longitude: s.place.lng };
  const at = s.kind === "country" ? s.country : s.kind === "city" ? s.city : s;
  return { place: null, name: "name" in at ? at.name : formatCoordinates(at.lat, at.lng), latitude: at.lat, longitude: at.lng };
}

/** The spot in an address made by visitHref; null when there is none or nothing is known about it */
export function spotIn(params: URLSearchParams, places: Place[]): Spot | null {
  const been = params.get("been") ?? "";
  const place = places.find((p) => p.id === been);
  if (place) return spotOf({ kind: "place", place });
  const at = parseCoordinates(been);
  if (!at) return null;
  const spot = spotOf({ kind: "point", ...at });
  return { ...spot, name: params.get("name")?.trim().slice(0, 120) || spot.name };
}
