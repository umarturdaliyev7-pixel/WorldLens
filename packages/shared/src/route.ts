import type { LatLng } from "./coordinates";
import { distanceBetween } from "./panorama/geo";

/** Length of a path in kilometres, in straight lines. */
export const pathLength = (points: LatLng[]) => points.slice(1).reduce((sum, p, i) => sum + distanceBetween(points[i], p), 0) / 1000;

/** Improves a path by turning parts of it around until nothing gets shorter. The first point stays where it is. */
function untangle(path: number[], far: number[][]): number[] {
  const p = [...path];
  const leg = (a: number, b: number) => (b < p.length ? far[p[a]][p[b]] : 0);
  for (let better = true, pass = 0; better && pass < 60; pass++) {
    better = false;
    for (let i = 1; i < p.length - 1; i++)
      for (let j = i + 1; j < p.length; j++) {
        const after = far[p[i - 1]][p[j]] + (j + 1 < p.length ? far[p[i]][p[j + 1]] : 0);
        if (after < leg(i - 1, i) + leg(j, j + 1) - 0.001) {
          p.splice(i, j - i + 1, ...p.slice(i, j + 1).reverse());
          better = true;
        }
      }
  }
  return p;
}

/** Order (as indexes) of a short path through all points that begins at the first one. Never longer than the order given. */
export function shortestPath(points: LatLng[]): number[] {
  const given = points.map((_, i) => i);
  if (points.length < 3) return given;
  const far = points.map((a) => points.map((b) => distanceBetween(a, b)));
  const near = [0];
  const left = new Set(given.slice(1));
  while (left.size) {
    const at = near[near.length - 1];
    const next = [...left].reduce((a, b) => (far[at][b] < far[at][a] ? b : a));
    near.push(next);
    left.delete(next);
  }
  const length = (path: number[]) => path.slice(1).reduce((sum, p, i) => sum + far[path[i]][p], 0);
  return [given, untangle(given, far), untangle(near, far)].reduce((a, b) => (length(b) < length(a) - 0.001 ? b : a));
}

/** Cuts a path into days of similar size, preferably where the next place is far away. Returns the day of each point. */
function splitDays(path: LatLng[], days: number): number[] {
  const n = path.length;
  const parts = Math.min(days, n);
  const legs = path.slice(1).map((p, i) => distanceBetween(path[i], p));
  const weight = legs.reduce((a, b) => a + b, 0) / Math.max(1, legs.length) || 1;
  const cost = (from: number, to: number) => {
    let sum = weight * (to - from - n / parts) ** 2;
    for (let i = from; i < to - 1; i++) sum += legs[i];
    return sum;
  };
  // best[to]: the cheapest way to put the first `to` points into the days so far, and where its last day begins
  let best = Array.from({ length: n + 1 }, (_, to) => (to ? cost(0, to) : Infinity));
  const begins: number[][] = [Array(n + 1).fill(0)];
  for (let day = 1; day < parts; day++) {
    const next = Array(n + 1).fill(Infinity) as number[];
    const start = Array(n + 1).fill(0) as number[];
    for (let to = day + 1; to <= n; to++)
      for (let from = day; from < to; from++) {
        const total = best[from] + cost(from, to);
        if (total < next[to]) [next[to], start[to]] = [total, from];
      }
    best = next;
    begins.push(start);
  }
  const result = Array(n).fill(1) as number[];
  for (let day = parts, to = n; day > 0; day--) {
    const from = begins[day - 1][to];
    result.fill(day, from, to);
    to = from;
  }
  return result;
}

/**
 * Puts the stops of a plan in a short order. The first stop stays first.
 * With spread=false every stop keeps its day; otherwise the whole route is spread over the days.
 */
export function arrange(stops: (LatLng & { day: number })[], days: number, spread: boolean): { index: number; day: number }[] {
  if (!stops.length) return [];
  if (spread) {
    const path = shortestPath(stops);
    const day = splitDays(path.map((i) => stops[i]), days);
    return path.map((index, i) => ({ index, day: day[i] }));
  }
  const result: { index: number; day: number }[] = [];
  const indexes = stops.map((_, i) => i);
  for (const day of [...new Set(stops.map((s) => s.day))].sort((a, b) => a - b)) {
    const own = indexes.filter((i) => stops[i].day === day);
    const last = result.at(-1)?.index;
    // Each day goes on from where the day before ended.
    const from = last === undefined ? own : [last, ...own];
    const order = shortestPath(from.map((i) => stops[i])).map((i) => from[i]);
    result.push(...(last === undefined ? order : order.slice(1)).map((index) => ({ index, day })));
  }
  return result;
}

/** Leaves out points that hardly change the shape of a line (Douglas and Peucker). detail: how many steps the larger side of the line has. */
export function simplify<P extends [number, number]>(line: P[], detail: number): P[] {
  if (line.length < 3) return line;
  const side = (i: 0 | 1) => line.reduce((m, p) => Math.max(m, p[i]), -Infinity) - line.reduce((m, p) => Math.min(m, p[i]), Infinity);
  const allowed = Math.max(side(0), side(1)) / detail;
  const keep = new Set([0, line.length - 1]);
  const parts: [number, number][] = [[0, line.length - 1]];
  while (parts.length) {
    const [from, to] = parts.pop()!;
    const [ax, ay] = line[from];
    const [dx, dy] = [line[to][0] - ax, line[to][1] - ay];
    const length = Math.hypot(dx, dy);
    let far = allowed;
    let at = 0;
    for (let i = from + 1; i < to; i++) {
      const [x, y] = [line[i][0] - ax, line[i][1] - ay];
      const away = length ? Math.abs(x * dy - y * dx) / length : Math.hypot(x, y);
      if (away > far) [far, at] = [away, i];
    }
    if (at) {
      keep.add(at);
      parts.push([from, at], [at, to]);
    }
  }
  return line.filter((_, i) => keep.has(i));
}
