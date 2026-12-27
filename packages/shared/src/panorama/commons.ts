import type { LatLng } from "../coordinates";
import { distanceBetween } from "./geo";
import type { Panorama, PanoramaProvider } from "./types";

const API = "https://commons.wikimedia.org/w/api.php";
const CATEGORIES = "360° panoramas with equirectangular projection|360° panoramas";
const STEP = 1920;

interface Page {
  title: string;
  missing?: boolean;
  coordinates?: { lat: number; lon: number }[];
  imageinfo?: {
    url: string;
    thumburl: string;
    descriptionurl: string;
    width: number;
    height: number;
    size: number;
    extmetadata?: Record<string, { value: string } | undefined>;
  }[];
}

const plain = (html = "") =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

export function fromPage(page: Page, at: LatLng): Panorama | null {
  const info = page.imageinfo?.[0];
  const point = page.coordinates?.[0];
  if (!info || !point) return null;
  // The category also holds cylindrical strips and "little planets". Only a full sphere is twice as wide as high.
  const ratio = info.width / info.height;
  if (ratio < 1.96 || ratio > 2.04 || info.width < 2000) return null;
  const meta = (key: string) => plain(info.extmetadata?.[key]?.value);
  const thumb = info.thumburl.split("?")[0];
  const large = info.width <= 8192 && info.size < 15e6 ? info.url.split("?")[0] : thumb.replace(`/${STEP}px-`, "/3840px-");
  const day = /\d{4}(-\d\d(-\d\d)?)?/.exec(meta("DateTimeOriginal"))?.[0] ?? null;
  return {
    provider: "commons",
    id: page.title.replace(/^File:/, ""),
    lat: point.lat,
    lng: point.lon,
    distance: distanceBetween(at, { lat: point.lat, lng: point.lon }),
    heading: null,
    pitch: 0,
    roll: 0,
    date: day,
    by: meta("Artist").slice(0, 80) || "Wikimedia Commons",
    license: meta("LicenseShortName"),
    page: info.descriptionurl,
    thumb: thumb.replace(`/${STEP}px-`, "/500px-"),
    images: [thumb, large],
    prev: null,
    next: null,
  };
}

async function query(params: Record<string, string>, at: LatLng, signal: AbortSignal): Promise<Panorama[]> {
  const search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    prop: "imageinfo|coordinates",
    colimit: "50",
    iiprop: "url|size|extmetadata",
    iiurlwidth: String(STEP),
    iiextmetadatafilter: "Artist|LicenseShortName|DateTimeOriginal",
    ...params,
  });
  const res = await fetch(`${API}?${search}`, { signal });
  if (!res.ok) throw new Error(`Commons ${res.status}`);
  const { query: result } = (await res.json()) as { query?: { pages?: Page[] } };
  return (result?.pages ?? []).map((p) => fromPage(p, at)).filter((p) => p !== null);
}

/** Freely licensed photo spheres on Wikimedia Commons. Needs no key. */
export const commons: PanoramaProvider = {
  id: "commons",
  name: "Wikimedia Commons",
  configured: true,
  find: (at, signal) => query({ generator: "search", gsrnamespace: "6", gsrlimit: "40", gsrsearch: `nearcoord:3km,${at.lat},${at.lng} incategory:"${CATEGORIES}"` }, at, signal),
  async get(id, at, signal) {
    return (await query({ titles: `File:${id}` }, at, signal))[0] ?? null;
  },
};
