import { clamp, dot, mercatorLat, onBall, type Vec, type View } from "./math";

/** One square of the web map */
export interface Tile {
  z: number;
  x: number;
  y: number;
}
export const tileKey = (t: Tile) => `${t.z}/${t.x}/${t.y}`;
export const parentOf = (t: Tile): Tile => ({ z: t.z - 1, x: t.x >> 1, y: t.y >> 1 });

interface Shape {
  /** Middle of the tile on the ball */
  middle: Vec;
  /** Straight distance from the middle to the farthest corner */
  reach: number;
  /** Width in the middle, in radii */
  width: number;
}
const shapes = new Map<string, Shape>();
function shapeOf(t: Tile): Shape {
  const key = tileKey(t);
  let s = shapes.get(key);
  if (!s) {
    const n = 2 ** t.z;
    const lng = (x: number) => (x / n - 0.5) * 2 * Math.PI;
    const lat = mercatorLat((t.y + 0.5) / n);
    const middle = onBall(lat, lng(t.x + 0.5));
    const corners = [0, 1].flatMap((dy) => [0, 0.5, 1].map((dx) => onBall(mercatorLat((t.y + dy) / n), lng(t.x + dx))));
    s = { middle, reach: Math.max(...corners.map((c) => Math.hypot(c[0] - middle[0], c[1] - middle[1], c[2] - middle[2]))), width: (2 * Math.PI * Math.cos(lat)) / n };
    if (shapes.size > 4000) shapes.clear();
    shapes.set(key, s);
  }
  return s;
}

/** The tiles that make up the picture, each about `size` pixels wide on the screen. The most important come first. */
export function visibleTiles(v: View, maxZoom: number, size: number): Tile[] {
  const found: { tile: Tile; far: number }[] = [];
  const far = dot(v.at, v.up);
  const horizon = Math.acos(1 / far);
  // Slopes of the four sides of the picture. It is lifted when something covers the bottom.
  const side = v.width / 2 / v.focal;
  const top = (v.height / 2 - v.lift) / v.focal;
  const bottom = (v.height / 2 + v.lift) / v.focal;
  const outside = (along: number, depth: number, slope: number, reach: number) => along - depth * slope > reach * Math.hypot(1, slope);

  const visit = (t: Tile) => {
    const { middle, reach, width } = shapeOf(t);
    const d: Vec = [middle[0] - v.at[0], middle[1] - v.at[1], middle[2] - v.at[2]];
    const away = Math.hypot(...d);
    if (t.z > 1) {
      const angle = Math.acos(clamp(dot(middle, v.up), -1, 1));
      if (angle - 2 * Math.asin(Math.min(1, reach / 2)) > horizon) return;
      const [x, y, depth] = [dot(d, v.east), dot(d, v.north), -dot(d, v.up)];
      if (outside(x, depth, side, reach) || outside(-x, depth, side, reach) || outside(y, depth, top, reach) || outside(-y, depth, bottom, reach)) return;
    }
    // Seen from the side, a tile covers fewer pixels.
    const facing = clamp(-dot(d, middle) / away, 0, 1);
    const pixels = (width / Math.max(1e-6, away - reach * 0.6)) * v.focal * (0.4 + 0.6 * facing);
    if (t.z < maxZoom && (t.z < 2 || pixels > size)) for (const dy of [0, 1]) for (const dx of [0, 1]) visit({ z: t.z + 1, x: t.x * 2 + dx, y: t.y * 2 + dy });
    else found.push({ tile: t, far: away });
  };
  visit({ z: 0, x: 0, y: 0 });
  return found.sort((a, b) => a.far - b.far).map((f) => f.tile);
}

/** How many squares the net of a tile has on each side. Small tiles are almost flat. */
export const netOf = (z: number) => (z <= 2 ? 24 : z <= 4 ? 12 : z <= 7 ? 6 : 3);

/**
 * Corners of the net, measured from the middle of the tile so that no digits are lost close to the ground, each with its spot in the picture.
 * The web map ends at 85°. The outermost tiles get one more row up to the pole, which repeats the edge of the picture.
 */
export function netPoints(t: Tile): { middle: Vec; points: Float32Array; rows: number } {
  const { middle } = shapeOf(t);
  const steps = netOf(t.z);
  const n = 2 ** t.z;
  const heights = Array.from({ length: steps + 1 }, (_, row) => ({ lat: mercatorLat((t.y + row / steps) / n), v: row / steps }));
  if (t.y === 0) heights.unshift({ lat: Math.PI / 2, v: -0.01 });
  if (t.y === n - 1) heights.push({ lat: -Math.PI / 2, v: 1.01 });
  const points = new Float32Array(heights.length * (steps + 1) * 5);
  let i = 0;
  for (const { lat, v } of heights)
    for (let col = 0; col <= steps; col++) {
      const p = onBall(lat, ((t.x + col / steps) / n - 0.5) * 2 * Math.PI);
      points.set([p[0] - middle[0], p[1] - middle[1], p[2] - middle[2], col / steps, v], i);
      i += 5;
    }
  return { middle, points, rows: heights.length - 1 };
}

/** Part of a bigger tile that shows the same ground: u, v and size in the picture of `from` */
export function windowIn(from: Tile, t: Tile): [number, number, number] {
  const n = 2 ** (t.z - from.z);
  return [(t.x - from.x * n) / n, (t.y - from.y * n) / n, 1 / n];
}
