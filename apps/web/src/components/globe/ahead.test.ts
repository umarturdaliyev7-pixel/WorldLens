import { describe, expect, it } from "vitest";
import { aheadLevel, tilesAround } from "./ahead";

describe("pictures fetched before landing", () => {
  it("knows the tile of a place", () => expect(tilesAround(41.8902, 12.4922, 13, 10, 10)).toEqual([{ z: 13, x: 4380, y: 3044 }]));
  it("starts with the nearest", () => {
    const tiles = tilesAround(41.8902, 12.4922, 13, 6000, 4000);
    expect(tiles[0]).toEqual({ z: 13, x: 4380, y: 3044 });
    expect(tiles.length).toBeGreaterThan(8);
    expect(tiles.length).toBeLessThan(25);
  });
  it("continues on the other side of the date line and stops at the poles", () => {
    expect(tilesAround(0, 179.99, 8, 200_000, 1000).some((t) => t.x === 0)).toBe(true);
    expect(tilesAround(84.9, 0, 6, 1000, 3e6).every((t) => t.y >= 0)).toBe(true);
  });
  it("asks for finer pictures lower down, never finer than there are", () => {
    expect(aheadLevel(10, 40, false, 14)).toBeGreaterThan(aheadLevel(100, 40, false, 14));
    expect(aheadLevel(0.5, 40, false, 14)).toBe(14);
  });
});
