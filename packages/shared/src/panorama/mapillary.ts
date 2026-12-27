import type { LatLng } from "../coordinates";
import { distanceBetween } from "./geo";
import type { Panorama, PanoramaProvider } from "./types";

const API = "https://graph.mapillary.com";
const FIELDS = "id,geometry,computed_geometry,compass_angle,computed_compass_angle,captured_at,camera_type,thumb_256_url,thumb_2048_url,thumb_original_url,creator,sequence";

interface Image {
  id: string;
  geometry: { coordinates: [number, number] };
  computed_geometry?: { coordinates: [number, number] };
  compass_angle?: number;
  computed_compass_angle?: number;
  captured_at?: number;
  camera_type?: string;
  thumb_256_url?: string;
  thumb_2048_url?: string;
  thumb_original_url?: string;
  creator?: { username?: string };
  sequence?: string;
}

export function fromImage(image: Image, at: LatLng): Panorama | null {
  const full = image.thumb_original_url;
  if (!full || (image.camera_type !== "spherical" && image.camera_type !== "equirectangular")) return null;
  const [lng, lat] = (image.computed_geometry ?? image.geometry).coordinates;
  return {
    provider: "mapillary",
    id: image.id,
    lat,
    lng,
    distance: distanceBetween(at, { lat, lng }),
    heading: image.computed_compass_angle ?? image.compass_angle ?? null,
    pitch: 0,
    roll: 0,
    date: image.captured_at ? new Date(image.captured_at).toISOString() : null,
    by: image.creator?.username ?? "Mapillary",
    license: "CC-BY-SA-4.0",
    page: `https://www.mapillary.com/app/?pKey=${image.id}&focus=photo`,
    thumb: image.thumb_256_url ?? null,
    images: image.thumb_2048_url ? [image.thumb_2048_url, full] : [full],
    prev: null,
    next: null,
  };
}

/** token: client token from the Mapillary developer dashboard. It is meant for browsers and apps and can only read. */
export function createMapillary(token: string): PanoramaProvider {
  async function request<T>(path: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
    const res = await fetch(`${API}/${path}?${new URLSearchParams({ access_token: token, ...params })}`, { signal });
    if (!res.ok) throw new Error(`Mapillary ${res.status}`);
    return res.json();
  }
  return {
    id: "mapillary",
    name: "Mapillary",
    configured: token !== "",
    async find(at, signal) {
      // The API takes boxes under 0.01 square degrees and answers nearest to the middle first.
      const box = (half: number) => {
        const wide = half / Math.max(0.2, Math.cos((at.lat * Math.PI) / 180));
        return [at.lng - wide, at.lat - half, at.lng + wide, at.lat + half].map((n) => n.toFixed(6)).join(",");
      };
      const found = await Promise.all(
        [
          [0.001, "4"],
          [0.02, "25"],
        ].map(([half, limit]) => request<{ data: Image[] }>("images", { fields: FIELDS, is_pano: "true", bbox: box(half as number), limit: limit as string }, signal)),
      );
      return [...new Map(found.flatMap((r) => r.data).map((i) => [i.id, i])).values()].map((i) => fromImage(i, at)).filter((p) => p !== null);
    },
    async get(id, at, signal) {
      const image = await request<Image>(id, { fields: FIELDS }, signal);
      const pano = fromImage(image, at);
      if (!pano || !image.sequence) return pano;
      const { data } = await request<{ data: { id: string }[] }>("image_ids", { sequence_id: image.sequence }, signal);
      const index = data.findIndex((d) => d.id === id);
      return { ...pano, prev: data[index - 1]?.id ?? null, next: (index >= 0 && data[index + 1]?.id) || null };
    },
  };
}
