import type { LatLng } from "../coordinates";
import { distanceBetween } from "./geo";
import type { Panorama, PanoramaProvider } from "./types";

const API = "https://api.panoramax.xyz/api/search";

interface Feature {
  id: string;
  geometry: { coordinates: [number, number] };
  links: { rel: string; id?: string }[];
  assets: Record<"hd" | "sd" | "thumb", { href: string } | undefined>;
  providers?: { name: string; roles?: string[] }[];
  properties: Record<string, unknown> & { datetime?: string; license?: string };
}

export function fromFeature(f: Feature, at: LatLng): Panorama | null {
  const { hd, sd, thumb } = f.assets;
  if (!hd) return null;
  const [lng, lat] = f.geometry.coordinates;
  const number = (key: string) => (typeof f.properties[key] === "number" ? (f.properties[key] as number) : null);
  const link = (rel: string) => f.links.find((l) => l.rel === rel)?.id ?? null;
  return {
    provider: "panoramax",
    id: f.id,
    lat,
    lng,
    distance: distanceBetween(at, { lat, lng }),
    heading: number("view:azimuth") || null, // cameras without a compass are filed as exactly 0
    pitch: number("pers:pitch") ?? 0,
    roll: number("pers:roll") ?? 0,
    date: f.properties.datetime ?? null,
    by: f.providers?.find((p) => p.roles?.includes("producer"))?.name ?? f.providers?.[0]?.name ?? "Panoramax",
    license: f.properties.license ?? "",
    page: `https://api.panoramax.xyz/#focus=pic&pic=${f.id}`,
    thumb: thumb?.href ?? null,
    images: sd ? [sd.href, hd.href] : [hd.href],
    prev: link("prev"),
    next: link("next"),
  };
}

async function query(params: Record<string, string>, at: LatLng, signal: AbortSignal): Promise<Panorama[]> {
  const res = await fetch(`${API}?${new URLSearchParams(params)}`, { signal });
  if (!res.ok) throw new Error(`Panoramax ${res.status}`);
  const { features } = (await res.json()) as { features: Feature[] };
  return features.map((f) => fromFeature(f, at)).filter((p) => p !== null);
}

/** Open street-level photos shared by people and cities. Needs no key. */
export const panoramax: PanoramaProvider = {
  id: "panoramax",
  name: "Panoramax",
  configured: true,
  async find(at, signal) {
    // Results come nearest first, and streets are photographed every few metres. Rings give choice further out too.
    const rings = [
      ["0-80", "4"],
      ["80-600", "14"],
      ["600-5000", "8"],
    ];
    const found = await Promise.all(rings.map(([range, limit]) => query({ field_of_view: "360", place_position: `${at.lng},${at.lat}`, place_distance: range, limit }, at, signal)));
    return found.flat();
  },
  async get(id, at, signal) {
    return (await query({ ids: id }, at, signal))[0] ?? null;
  },
};
