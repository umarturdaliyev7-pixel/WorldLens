import "server-only";
import { unstable_cache } from "next/cache";
import type { Leg, Mode } from "@worldlens/shared/roads";
import { track } from "./monitor";
import { simplify, pathLength } from "./route";

export * from "@worldlens/shared/roads";

/** Geoapify works the roads out, from OpenStreetMap data. Its key stays on the server. */
const KEY = process.env.GEOAPIFY_API_KEY;
const API = process.env.GEOAPIFY_API_URL || "https://api.geoapify.com";
export const hasRoads = Boolean(KEY);

interface Spot {
  id: string;
  lat: number;
  lng: number;
}

/** Longer stretches, in kilometres, are not asked: nobody walks them, and long answers cost much more. */
const FAR: Record<Mode, number> = { drive: 4000, bicycle: 1000, walk: 200 };

const ask = unstable_cache(
  (mode: Mode, from: string, to: string): Promise<Leg | null> => track("geoapify", async () => {
    const res = await fetch(`${API}/v1/routing?waypoints=${from}|${to}&mode=${mode}&apiKey=${KEY}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    const data = (await res.json().catch(() => null)) as { message?: string; features?: { properties: { distance: number; time: number }; geometry: { coordinates: [number, number][][] } }[] } | null;
    const way = data?.features?.[0];
    if (res.ok && way) {
      const line = way.geometry.coordinates.flat();
      return { km: way.properties.distance / 1000, minutes: Math.round(way.properties.time / 60), line: simplify(line, 300).map(([lng, lat]) => [Number(lng.toFixed(4)), Number(lat.toFixed(4))]) };
    }
    // Two places without a road between them, such as islands, are an answer. A bad key or an empty quota is not.
    if (res.ok || [400, 404, 422].includes(res.status)) {
      console.warn(`No ${mode} route ${from} to ${to}: ${data?.message ?? res.status}`);
      return null;
    }
    throw new Error(`Geoapify answered ${res.status}: ${data?.message ?? ""}`);
  }),
  ["roads"],
  { revalidate: 30 * 86400 },
);

export async function road(mode: Mode, a: Spot, b: Spot): Promise<Leg | null> {
  if (pathLength([a, b]) > FAR[mode]) return null;
  return ask(mode, `${a.lat},${a.lng}`, `${b.lat},${b.lng}`);
}
