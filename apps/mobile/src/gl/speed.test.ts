import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBorders, type BordersFile } from "@worldlens/shared/borders";
import { Globe } from "./globe";
import { Regions } from "./lines";
import { onBall, project, RAD, viewOf } from "./math";
import type { GL } from "./program";

const file = (size: string) => JSON.parse(readFileSync(createRequire(import.meta.url).resolve(`world-atlas/countries-${size}.json`), "utf8")) as BordersFile;
const exact = file("50m");
const borders = readBorders(exact);
type Lines = readonly (readonly number[])[][];

/** Counts what a graphics chip would have to do */
function chip() {
  const count = { calls: 0, corners: 0 };
  let made = 0;
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => {
      if (/^[A-Z_0-9]+$/.test(name)) return name.length;
      return (...a: number[]) => {
        count.calls++;
        if (name === "drawElements") count.corners += a[1];
        if (name === "getShaderParameter" || name === "getProgramParameter") return true;
        if (name === "getAttribLocation") return 0;
        if (name.startsWith("get") || name.startsWith("create")) return { number: made++ };
      };
    },
  }) as unknown as GL;
  return { gl, count };
}

describe("the exact borders", () => {
  it("draws every line that is on the screen, and only a part of all", () => {
    const { gl } = chip();
    const regions = new Regions(gl);
    const lines = borders.lines.coordinates as Lines;
    regions.set(lines);
    const inside = (regions as unknown as { regions: { runs: number[][][]; middle: number[] }[] }).regions.map((r) => ({ middle: r.middle, points: r.runs.flat() }));
    for (const [lat, lng, height] of [[41, 64, 0.3], [41, 64, 0.02], [-52, 178, 0.8], [71, -179, 0.5], [0, 0, 1], [-80, 20, 1]]) {
      const view = viewOf({ lat: lat * RAD, lng: lng * RAD, height }, 720, 1440, 0);
      let parts = regions.ready(view);
      for (let i = 0; !parts && i < 500; i++) parts = regions.ready(view);
      const drawn = new Set((regions as unknown as { regions: { middle: number[]; parts?: unknown[] }[] }).regions.filter((r) => r.parts?.some((p) => (parts as unknown[]).includes(p))).map((r) => r.middle));
      const lost = inside.filter((r) => !drawn.has(r.middle)).flatMap((r) => r.points).filter(([x, y]) => {
        const p = project(view, onBall(y * RAD, x * RAD));
        return p && p.x >= 0 && p.x <= 720 && p.y >= 0 && p.y <= 1440;
      });
      expect(lost).toEqual([]);
      expect(drawn.size).toBeLessThan(inside.length * 0.7);
    }
  });
  it("finds the same country as the slow way", () => {
    const { features } = feature(exact, exact.objects.countries) as unknown as { features: { id: string }[] };
    let seed = 11;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const points = [[41.3, 69.2], [-17.7, 178], [66, -170], [66, 179], [-89.9, 10], [-78, -179.9], [43.94, 12.46], [-29.6, 28.2], [89, 0], ...Array.from({ length: 60 }, () => [next() * 180 - 90, next() * 360 - 180])];
    for (const [lat, lng] of points) expect(borders.find(lat, lng)?.id).toBe(features.find((f) => geoContains(f as never, [lng, lat]))?.id);
  }, 20000);
});

describe("the work for one frame", () => {
  let frames: ((now: number) => void)[] = [];
  beforeEach(() => {
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (f: (now: number) => void) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stays small enough for a weak phone, and is reported", async () => {
    const { gl, count } = chip();
    const paces: number[] = [];
    let rests = 0;
    const globe = new Globe(gl, { layer: "satellite", reducedMotion: false, density: 1.6, ease: 1, load: async () => ({ localUri: "x" }), onState() {}, onMove() {}, onRest: () => rests++, onPace: (ms) => paces.push(ms) });
    globe.resize(576, 1152);
    globe.setBorders(readBorders(file("110m")).lines.coordinates as Lines);
    globe.setFineBorders(borders.lines.coordinates as Lines);
    let now = 0;
    const frame = async () => {
      frames.splice(0).forEach((f) => f((now += 25)));
      await new Promise((r) => setImmediate(r));
    };
    for (const [metres, calls, corners] of [[9.2e6, 400, 130000], [2e6, 900, 220000], [30000, 600, 80000], [9000, 600, 80000]]) {
      globe.flyTo(41.3, 69.25, metres, 0.2);
      for (let i = 0; i < 300 && (frames.length || i < 30); i++) await frame();
      Object.assign(count, { calls: 0, corners: 0 });
      for (let i = 0; i < 100; i++) {
        globe.drag(180, 300, i % 40 < 20 ? 3 : -3, 1);
        await frame();
      }
      expect(count.calls / 100).toBeLessThan(calls);
      expect(count.corners / 100).toBeLessThan(corners);
    }
    expect(paces.length).toBeGreaterThan(3);
    expect(paces.every((ms) => ms === 25)).toBe(true);
    // The names are not written again with every frame of a movement.
    expect(rests).toBeLessThan(12);
    globe.close();
  });

  it("goes on where the last one was after the app was in the background", () => {
    const options = { layer: "satellite" as const, reducedMotion: false, density: 2, ease: 0, load: async () => ({}), onState() {}, onMove() {}, onRest() {}, onPace() {} };
    const [first, second] = [new Globe(chip().gl, { ...options }), new Globe(chip().gl, { ...options, density: 1 })];
    first.flyTo(41.3, 69.25, 30000, 0);
    first.setPin({ lat: 41.3, lng: 69.25 });
    first.close();
    second.takeOver(first);
    expect(second.centre.lat).toBeCloseTo(41.3);
    expect(second.centre.lng).toBeCloseTo(69.25);
    expect(second.height).toBeCloseTo(30000, 0);
    second.close();
  });
});
