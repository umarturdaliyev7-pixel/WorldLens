import type { LatLng } from "@/lib/coordinates";
import { distanceBetween, SEARCH_RADIUS } from "./geo";
import type { Panorama, PanoramaProvider, PanoramaView, ViewEvents } from "./types";

/*
 * Google's terms (section 3.2.3) forbid showing Street View on the same screen as a map that is not Google's,
 * and forbid storing the imagery. So Street View only ever appears on the panorama page, which has no map,
 * inside Google's own viewer, and we keep nothing but the panorama id in the address.
 */

/** Browser key. Restrict it to this site's addresses in Google Cloud. */
const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? "";

export interface StreetViewData {
  copyright?: string;
  imageDate?: string;
  links?: { pano: string | null; heading: number | null }[];
  location?: { pano: string; latLng: { lat(): number; lng(): number } };
  tiles?: { centerHeading: number };
}
interface StreetViewPanorama {
  setPano(id: string): void;
  getPano(): string;
  setPov(pov: { heading: number; pitch: number }): void;
  getPov(): { heading: number; pitch: number };
  setZoom(zoom: number): void;
  getZoom(): number;
  getStatus(): string;
  setVisible(on: boolean): void;
  addListener(event: string, run: () => void): { remove(): void };
}
interface StreetViewLibrary {
  StreetViewService: new () => { getPanorama(request: object): Promise<{ data: StreetViewData }> };
  StreetViewPanorama: new (container: HTMLElement, options: object) => StreetViewPanorama;
}
type MapsWindow = Window & {
  google?: { maps: { importLibrary(name: "streetView"): Promise<StreetViewLibrary> } };
  __worldlensMaps?: () => void;
  gm_authFailure?: () => void;
};

let library: Promise<StreetViewLibrary> | null = null;
function load(): Promise<StreetViewLibrary> {
  library ??= new Promise<StreetViewLibrary>((resolve, reject) => {
    const w = window as MapsWindow;
    w.__worldlensMaps = () => w.google!.maps.importLibrary("streetView").then(resolve, reject);
    w.gm_authFailure = () => reject(new Error("Google rejected the Maps key"));
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: "weekly", loading: "async", callback: "__worldlensMaps" })}`;
    script.async = true;
    script.onerror = () => reject(new Error("Google Maps did not load"));
    document.head.append(script);
  }).catch((e) => {
    library = null;
    throw e;
  });
  return library;
}

const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

export function fromStreetView(data: StreetViewData, at: LatLng): Panorama | null {
  if (!data.location) return null;
  const { pano, latLng } = data.location;
  const point = { lat: latLng.lat(), lng: latLng.lng() };
  const ahead = data.tiles?.centerHeading ?? 0;
  const link = (heading: number) =>
    (data.links ?? [])
      .filter((l) => l.pano && l.heading !== null && turn(l.heading, heading) <= 90)
      .sort((a, b) => turn(a.heading!, heading) - turn(b.heading!, heading))[0]?.pano ?? null;
  return {
    provider: "google",
    id: pano,
    ...point,
    distance: distanceBetween(at, point),
    heading: ahead,
    pitch: 0,
    roll: 0,
    date: data.imageDate ?? null,
    by: data.copyright ?? "© Google",
    license: "",
    page: `https://www.google.com/maps/@?${new URLSearchParams({ api: "1", map_action: "pano", pano })}`,
    thumb: null,
    images: [],
    prev: link((ahead + 180) % 360),
    next: link(ahead),
  };
}

const nothingThere = (e: unknown) => (e as { code?: string })?.code === "ZERO_RESULTS";

async function lookUp(request: object, at: LatLng): Promise<Panorama | null> {
  const { StreetViewService } = await load();
  try {
    const { data } = await new StreetViewService().getPanorama(request);
    return fromStreetView(data, at);
  } catch (e) {
    if (nothingThere(e)) return null;
    throw e;
  }
}

async function mount(container: HTMLElement, events: ViewEvents): Promise<PanoramaView> {
  const { StreetViewPanorama } = await load();
  const view = new StreetViewPanorama(container, {
    visible: false,
    disableDefaultUI: true,
    linksControl: true,
    clickToGo: true,
    motionTracking: false,
    motionTrackingControl: false,
  });
  let asked = "";
  const listeners = [
    view.addListener("pov_changed", () => events.onHeading((view.getPov().heading + 360) % 360)),
    view.addListener("pano_changed", () => {
      const id = view.getPano();
      if (id && id !== asked) events.onMove((asked = id));
    }),
  ];
  return {
    show: (p, lookAt) =>
      new Promise((resolve, reject) => {
        if (asked === p.id && view.getPano() === p.id) return resolve();
        asked = p.id;
        const status = view.addListener("status_changed", () => {
          status.remove();
          if (view.getStatus() === "OK") resolve();
          else reject(new Error(`Street View: ${view.getStatus()}`));
        });
        view.setPano(p.id);
        if (lookAt !== null) view.setPov({ heading: lookAt, pitch: 0 });
        view.setVisible(true);
      }),
    zoom: (step) => view.setZoom(Math.min(4, Math.max(0, view.getZoom() + step * 0.75))),
    faceNorth: () => view.setPov({ heading: 0, pitch: 0 }),
    destroy() {
      listeners.forEach((l) => l.remove());
      view.setVisible(false);
      container.replaceChildren();
    },
  };
}

export const google: PanoramaProvider = {
  id: "google",
  name: "Google Street View",
  configured: key !== "",
  async find(at) {
    const options = { preference: "nearest", sources: ["outdoor"] };
    const near = (await lookUp({ location: at, radius: 300, ...options }, at)) ?? (await lookUp({ location: at, radius: SEARCH_RADIUS, ...options }, at));
    return near ? [near] : [];
  },
  get: (id, at) => lookUp({ pano: id }, at),
  mount,
};
