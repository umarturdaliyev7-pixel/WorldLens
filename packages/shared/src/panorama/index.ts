import type { LatLng } from "../coordinates";
import { thin } from "./geo";
import type { Panorama, PanoramaProvider, ProviderId } from "./types";

/** Within this distance a panorama counts as showing the place itself. */
export const AT_PLACE = 1000;
const NEARBY = 12;
const GAP = 25;
/** Metres added when ranking. Street View is the sharpest; loose photo spheres are often taken from odd spots. */
const HANDICAP: Record<ProviderId, number> = { google: 0, mapillary: 15, panoramax: 15, commons: 40 };

export interface Found {
  /** The panorama to open first, or null when none is close enough */
  best: Panorama | null;
  nearby: Panorama[];
  /** Providers that did not answer */
  failed: ProviderId[];
}

export async function findPanoramas(at: LatLng, signal: AbortSignal, providers: PanoramaProvider[]): Promise<Found> {
  const asked = providers.filter((p) => p.configured);
  const answers = await Promise.allSettled(asked.map((p) => p.find(at, AbortSignal.any([signal, AbortSignal.timeout(15000)]))));
  signal.throwIfAborted();
  const failed = asked.filter((_, i) => answers[i].status === "rejected").map((p) => p.id);
  const all = answers.flatMap((a) => (a.status === "fulfilled" ? a.value : []));
  // Without a heading the view cannot open facing the place.
  const score = (p: Panorama) => p.distance + HANDICAP[p.provider] + (p.heading === null ? 60 : 0);
  const best = all.filter((p) => p.distance <= AT_PLACE).sort((a, b) => score(a) - score(b))[0] ?? null;
  return { best, nearby: thin(all, GAP, NEARBY), failed };
}

export const panoramaKey = (p: Pick<Panorama, "provider" | "id">) => `${p.provider}:${p.id}`;

export function parsePanoramaKey(key: string | null, providers: PanoramaProvider[]): { provider: PanoramaProvider; id: string } | null {
  const [, name, id] = /^(\w+):(.+)$/.exec(key ?? "") ?? [];
  const found = providers.find((p) => p.id === name && p.configured);
  return found && id ? { provider: found, id } : null;
}

/** Address of the panorama page for a point, and for the place when there is one. */
export function panoramaHref(at: LatLng, place?: string): string {
  return `/panorama?${place ? `place=${place}` : `at=${at.lat},${at.lng}`}`;
}
