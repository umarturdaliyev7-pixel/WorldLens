import { afterEach, describe, expect, it, vi } from "vitest";
import { cameraAxes } from "@/components/panorama/sphere";
import { tileAt } from "@/components/panorama/SatelliteStill";
import { findPanoramas, panoramaHref, parsePanoramaKey } from ".";
import { commons, fromPage } from "./commons";
import { bearing, distanceBetween, thin } from "./geo";
import { fromStreetView } from "./google";
import { fromImage } from "./mapillary";
import { fromFeature, panoramax } from "./panoramax";
import type { Panorama, PanoramaProvider } from "./types";

const EIFFEL = { lat: 48.8583, lng: 2.2945 };
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());

// Shapes below are cut from real answers of the services.
const feature = {
  id: "c8672abe",
  geometry: { coordinates: [2.29499, 48.85766] as [number, number] },
  links: [{ rel: "prev", id: "65cf20e0" }, { rel: "next", id: "10cc064e" }, { rel: "self" }],
  assets: { hd: { href: "https://p.example/hd.jpg" }, sd: { href: "https://p.example/sd.jpg" }, thumb: { href: "https://p.example/t.jpg" } },
  providers: [{ name: "Cyril5C", roles: ["producer"] }],
  properties: { datetime: "2024-09-15T17:04:13+00:00", license: "CC-BY-SA-4.0", "view:azimuth": 53, "pers:roll": -8.4, "pers:pitch": 2.9 },
};
const page = (width: number, height: number) => ({
  title: "File:Front de Seine.jpg",
  coordinates: [{ lat: 48.850761, lon: 2.285612 }],
  imageinfo: [
    {
      url: "https://upload.wikimedia.org/x/Front.jpg",
      thumburl: "https://thumb.wikimedia.org/x/Front.jpg/1920px-Front.jpg?utm_source=commons",
      descriptionurl: "https://commons.wikimedia.org/wiki/File:Front.jpg",
      width,
      height,
      size: 9e6,
      extmetadata: { Artist: { value: '<a href="https://flickr.com">Alexandre &amp; co</a>' }, LicenseShortName: { value: "CC BY-SA 2.0" }, DateTimeOriginal: { value: "2007-04-15 12:00" } },
    },
  ],
});

describe("distances", () => {
  it("measures metres and compass directions", () => {
    expect(distanceBetween({ lat: 48.8583, lng: 2.2945 }, { lat: 48.8606, lng: 2.3376 })).toBeCloseTo(3164, -2);
    expect(bearing({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(0);
    expect(bearing({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(90);
    expect(bearing({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 })).toBeCloseTo(90);
    expect(bearing({ lat: 0, lng: 0 }, { lat: 0, lng: -1 })).toBeCloseTo(270);
  });
  it("thins out photos taken a few steps apart", () => {
    const row = [0, 2, 4, 40, 42, 90].map((m) => ({ lat: 0, lng: m / 111195, distance: m }));
    expect(thin(row, 25, 10).map((p) => p.distance)).toEqual([0, 40, 90]);
    expect(thin(row, 25, 2)).toHaveLength(2);
  });
});

describe("providers", () => {
  it("reads Panoramax", () => {
    expect(fromFeature(feature, EIFFEL)).toMatchObject({ provider: "panoramax", heading: 53, roll: -8.4, pitch: 2.9, by: "Cyril5C", license: "CC-BY-SA-4.0", prev: "65cf20e0", next: "10cc064e", images: ["https://p.example/sd.jpg", "https://p.example/hd.jpg"] });
    expect(fromFeature({ ...feature, properties: {} }, EIFFEL)!.heading).toBeNull();
    expect(fromFeature({ ...feature, properties: { "view:azimuth": 0 } }, EIFFEL)!.heading).toBeNull();
  });
  it("asks Panoramax for the point in longitude, latitude order", async () => {
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ features: [feature] }));
    vi.stubGlobal("fetch", fetch);
    expect(await panoramax.find(EIFFEL, signal)).toHaveLength(3);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("place_position")).toBe("2.2945,48.8583");
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("field_of_view")).toBe("360");
  });
  it("reads Commons and refuses pictures that are not a full sphere", () => {
    expect(fromPage(page(7500, 3750), EIFFEL)).toMatchObject({ by: "Alexandre & co", date: "2007-04-15", heading: null, images: ["https://thumb.wikimedia.org/x/Front.jpg/1920px-Front.jpg", "https://upload.wikimedia.org/x/Front.jpg"] });
    expect(fromPage(page(10000, 5000), EIFFEL)!.images[1]).toBe("https://thumb.wikimedia.org/x/Front.jpg/3840px-Front.jpg");
    expect(fromPage(page(9000, 1500), EIFFEL)).toBeNull();
    expect(fromPage(page(4000, 4000), EIFFEL)).toBeNull();
    expect(fromPage({ ...page(7500, 3750), coordinates: undefined }, EIFFEL)).toBeNull();
  });
  it("reads Mapillary and skips flat photos", () => {
    const image = { id: "1", geometry: { coordinates: [2.29, 48.85] as [number, number] }, computed_compass_angle: 12, camera_type: "spherical", thumb_original_url: "https://m.example/o.jpg", captured_at: 1.7e12 };
    expect(fromImage(image, EIFFEL)).toMatchObject({ provider: "mapillary", heading: 12, images: ["https://m.example/o.jpg"], date: "2023-11-14T22:13:20.000Z" });
    expect(fromImage({ ...image, camera_type: "perspective" }, EIFFEL)).toBeNull();
  });
  it("finds the way ahead and back in Street View links", () => {
    const at = { lat: () => 48.8583, lng: () => 2.2945 };
    const data = { location: { pano: "here", latLng: at }, tiles: { centerHeading: 350 }, links: [{ pano: "back", heading: 175 }, { pano: "side", heading: 80 }, { pano: "ahead", heading: 5 }] };
    expect(fromStreetView(data, EIFFEL)).toMatchObject({ id: "here", next: "ahead", prev: "back", images: [] });
    expect(fromStreetView({ location: { pano: "x", latLng: at } }, EIFFEL)).toMatchObject({ prev: null, next: null });
  });
});

describe("finding panoramas", () => {
  const pano = (id: string, metres: number, provider: Panorama["provider"] = "panoramax") => ({ provider, id, lat: 0, lng: metres / 111195, distance: metres, heading: 90 }) as Panorama;
  const fake = (id: Panorama["provider"], answer: Panorama[] | Error, configured = true): PanoramaProvider => ({
    id,
    name: id,
    configured,
    find: async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    },
    get: async () => null,
  });
  const at = { lat: 0, lng: 0 };

  it("opens the nearest and lists the rest by distance", async () => {
    const found = await findPanoramas(at, signal, [fake("panoramax", [pano("b", 300), pano("a", 50)]), fake("commons", [pano("c", 45, "commons")])]);
    expect(found.best?.id).toBe("a");
    expect(found.nearby.map((p) => p.id)).toEqual(["c", "b"]);
    expect(found.failed).toEqual([]);
  });
  it("prefers a panorama that can face the place", async () => {
    const blind = { ...pano("blind", 40), heading: null };
    expect((await findPanoramas(at, signal, [fake("panoramax", [blind, pano("seeing", 80)])])).best?.id).toBe("seeing");
    expect((await findPanoramas(at, signal, [fake("panoramax", [blind])])).best?.id).toBe("blind");
  });
  it("does not pass off a distant panorama as the place", async () => {
    const found = await findPanoramas(at, signal, [fake("panoramax", [pano("far", 2400)])]);
    expect(found.best).toBeNull();
    expect(found.nearby).toHaveLength(1);
  });
  it("still answers when one source is down, and names it", async () => {
    const found = await findPanoramas(at, signal, [fake("panoramax", new Error("503")), fake("commons", [pano("c", 45, "commons")])]);
    expect(found).toMatchObject({ failed: ["panoramax"], best: { id: "c" } });
  });
  it("never asks a provider without a key", async () => {
    const found = await findPanoramas(at, signal, [fake("google", new Error("must not run"), false)]);
    expect(found.failed).toEqual([]);
  });
  it("reads addresses and ignores unknown or unconfigured providers", () => {
    expect(parsePanoramaKey("commons:Front de Seine: Paris.jpg")).toEqual({ provider: commons, id: "Front de Seine: Paris.jpg" });
    expect(parsePanoramaKey("google:abc")).toBeNull();
    expect(parsePanoramaKey("evil:abc")).toBeNull();
    expect(parsePanoramaKey(null)).toBeNull();
    expect(panoramaHref(EIFFEL)).toBe("/panorama?at=48.8583,2.2945");
    expect(panoramaHref(EIFFEL, "Q243")).toBe("/panorama?place=Q243");
  });
});

describe("drawing", () => {
  it("keeps the camera axes at right angles", () => {
    const m = cameraAxes(12, -8.4);
    const [r, u, f] = [m.slice(0, 3), m.slice(3, 6), m.slice(6, 9)];
    const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
    for (const [a, b, v] of [[r, u, 0], [r, f, 0], [u, f, 0], [r, r, 1], [u, u, 1], [f, f, 1]] as const) expect(dot(a, b)).toBeCloseTo(v);
    expect(cameraAxes(0, 0)).toEqual([1, -0, 0, 0, 1, -0, 0, 0, 1]);
  });
  it("finds the satellite tile of a point", () => {
    const { x, y } = tileAt(EIFFEL.lat, EIFFEL.lng, 14);
    expect([Math.floor(x), Math.floor(y)]).toEqual([8296, 5636]);
  });
});
