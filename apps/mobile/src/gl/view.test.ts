import { describe, expect, it } from "vitest";
import type { City } from "@worldlens/shared/types";
import { pickLabels } from "./labels";
import { stripData } from "./lines";
import { HOME_HEIGHT, mercatorLat, onBall, project, RAD, unproject, viewOf } from "./math";
import { cameraAxes, phoneLook } from "./sphere";
import { netPoints, visibleTiles, windowIn } from "./tiles";

const tashkent = { lat: 41.3 * RAD, lng: 69.25 * RAD };

describe("camera over the Earth", () => {
  it("shows the point under it in the middle, and higher when a panel covers the bottom", () => {
    const at = onBall(tashkent.lat, tashkent.lng);
    const middle = project(viewOf({ ...tashkent, height: 1 }, 1000, 2000, 0), at)!;
    expect(middle.x).toBeCloseTo(500);
    expect(middle.y).toBeCloseTo(1000);
    expect(project(viewOf({ ...tashkent, height: 1 }, 1000, 2000, 300), at)!.y).toBeCloseTo(700);
  });
  it("draws north up and east to the right", () => {
    const v = viewOf({ ...tashkent, height: 0.5 }, 1000, 1000, 0);
    expect(project(v, onBall(tashkent.lat + 0.1, tashkent.lng))!.y).toBeLessThan(500);
    expect(project(v, onBall(tashkent.lat, tashkent.lng + 0.1))!.x).toBeGreaterThan(500);
  });
  it("finds the ground under a pixel again", () => {
    for (const height of [2.5, 0.3, 0.001]) {
      const v = viewOf({ ...tashkent, height }, 1080, 2160, 200);
      const p = unproject(v, 700, 900)!;
      const back = project(v, onBall(p.lat, p.lng))!;
      expect(back.x).toBeCloseTo(700, 3);
      expect(back.y).toBeCloseTo(900, 3);
    }
  });
  it("knows space and the far side", () => {
    const v = viewOf({ lat: 0, lng: 0, height: HOME_HEIGHT }, 1000, 2000, 0);
    expect(unproject(v, 500, 100)).toBeNull();
    expect(project(v, onBall(0, Math.PI))).toBeNull();
    // The whole Earth fits the width with a little room.
    expect(unproject(v, 70, 1000)).not.toBeNull();
    expect(unproject(v, 50, 1000)).toBeNull();
  });
});

describe("map tiles", () => {
  it("covers the ground in view at every height, without overlaps", () => {
    for (const height of [2.5, 0.2, 0.01, 0.0005]) {
      const v = viewOf({ ...tashkent, height }, 1080, 2000, 0);
      const tiles = visibleTiles(v, 14, 380);
      expect(tiles.length).toBeLessThan(140);
      for (const [x, y] of [[540, 1000], [60, 60], [1020, 1940], [60, 1940], [1020, 60]]) {
        const p = unproject(v, x, y);
        if (!p || Math.abs(p.lat) > 85 * RAD) continue;
        const covering = tiles.filter((t) => {
          const n = 2 ** t.z;
          const [u, w] = [(p.lng / (2 * Math.PI) + 0.5) * n, ((1 - Math.asinh(Math.tan(p.lat)) / Math.PI) / 2) * n];
          return Math.floor(u) === t.x && Math.floor(w) === t.y;
        });
        expect(covering, `${height} ${x},${y}`).toHaveLength(1);
      }
    }
  });
  it("closes the poles", () => {
    const { middle, points } = netPoints({ z: 1, x: 0, y: 0 });
    expect(points[2] + middle[2]).toBeCloseTo(1, 5);
    expect(mercatorLat(0)).toBeCloseTo(85.0511 * RAD, 5);
  });
  it("finds the part of a bigger tile", () => {
    expect(windowIn({ z: 1, x: 1, y: 0 }, { z: 3, x: 6, y: 3 })).toEqual([0.5, 0.75, 0.25]);
  });
});

describe("lines", () => {
  it("makes four corners for every piece, also over several buffers", () => {
    const line = Array.from({ length: 20001 }, (_, i) => [i / 200, 10]);
    const parts = stripData([line, [[5, 5]], []]);
    expect(parts.map((p) => p.length / 28)).toEqual([16000, 4000]);
    expect([...parts[0].slice(0, 3)]).toEqual([...new Float32Array(onBall(10 * RAD, 0))]);
  });
});

describe("city names", () => {
  const city = (name: string, population: number, x: number, capital = false) => ({ id: name, name, population, capital, lat: 0, lng: x }) as unknown as City;
  const where = (_: number, lng: number) => ({ x: lng, y: 100 });
  it("shows few from far away and never two on one spot", () => {
    const cities = [city("Big", 5e6, 100), city("Close to big", 4e6, 110), city("Small", 2e5, 400), city("Capital", 1e5, 700, true)];
    const names = (metres: number) => pickLabels(cities, metres, where, () => true).map((l) => l.city.name);
    expect(names(2e7)).toEqual([]);
    expect(names(5e6)).toEqual(["Big", "Capital"]);
    expect(names(1e5)).toEqual(["Big", "Small", "Capital"]);
  });
  it("leaves covered spots free", () => {
    expect(pickLabels([city("Big", 5e6, 100)], 1e5, where, (x) => x > 200)).toEqual([]);
  });
});

describe("looking around with the phone", () => {
  const degrees = (r: { yaw: number; pitch: number }) => [Math.round(r.yaw / RAD) + 0, Math.round(r.pitch / RAD) + 0];
  it("looks where the back of the phone points", () => {
    expect(degrees(phoneLook({ alpha: 0, beta: 90 * RAD, gamma: 0 }))).toEqual([0, 0]); // upright, facing north
    expect(degrees(phoneLook({ alpha: 90 * RAD, beta: 90 * RAD, gamma: 0 }))).toEqual([-90, 0]); // turned to the left
    expect(degrees(phoneLook({ alpha: 0, beta: 135 * RAD, gamma: 0 }))[1]).toBe(45); // leaning back, looking up
    expect(degrees(phoneLook({ alpha: 0, beta: 0, gamma: 0 }))[1]).toBe(-90); // flat on a table
  });
  it("starts without any turn", () => {
    expect(cameraAxes(0, 0).map((n) => Math.round(n) + 0)).toHaveLength(9);
  });
});
