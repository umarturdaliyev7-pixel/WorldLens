import type { LatLng } from "./coordinates";
import type { Leg } from "./roads";

/** Where a point falls in the web map grid, in tiles. */
export function tileAt(lat: number, lng: number, zoom = 14) {
  const n = 2 ** zoom;
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return { x: ((lng + 180) / 360) * n, y: ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n };
}

export const SATELLITE = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
export const tileUrl = (template: string, zoom: number, row: number, col: number) => template.replace("{z}", String(zoom)).replace("{y}", String(row)).replace("{x}", String(col));

const MARGIN = 54; // keeps the lowest stop above the source line
const MAX_ZOOM = 13;

/** Numbered stops on satellite tiles, joined in the order of the plan. roads: the way to each next stop; where there is none the line is a guess. */
export function routePicture(stops: LatLng[], roads: (Leg | null | undefined)[] | undefined, width: number, height: number) {
  // Positions on a flat world that is 1 wide. Each step takes the shorter way around, also across the Pacific.
  const points: { x: number; y: number }[] = [];
  for (const s of stops) {
    const { x, y } = tileAt(s.lat, s.lng, 0);
    const before = points.at(-1)?.x ?? x;
    points.push({ x: x + Math.round(before - x), y });
  }
  const ways = points.slice(1).map((to, i) => {
    const line = roads?.[i]?.line ?? [];
    return [
      points[i],
      ...line.map(([lng, lat]) => {
        const { x, y } = tileAt(lat, lng, 0);
        return { x: x + Math.round(points[i].x - x), y };
      }),
      to,
    ];
  });
  const all = [...points, ...ways.flat()];
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const wide = Math.max(...xs) - Math.min(...xs);
  const tall = Math.max(...ys) - Math.min(...ys);
  // Pixels for the whole world: as large as fits, but never so small that the picture has empty edges
  const world = Math.max(height, Math.min(2 ** MAX_ZOOM * 256, (width - 2 * MARGIN) / (wide || 1e-9), (height - 2 * MARGIN) / (tall || 1e-9)));
  const zoom = Math.max(1, Math.min(MAX_ZOOM, Math.round(Math.log2(world / 256))));
  const n = 2 ** zoom;
  const size = world / n;
  const left = ((Math.max(...xs) + Math.min(...xs)) / 2) * world - width / 2;
  const top = Math.max(0, Math.min(world - height, ((Math.max(...ys) + Math.min(...ys)) / 2) * world - height / 2));
  const onMap = (p: { x: number; y: number }) => ({ x: p.x * world - left, y: p.y * world - top });

  const tiles: { key: string; url: string; x: number; y: number }[] = [];
  for (let row = Math.floor(top / size); row * size < top + height && row < n; row++)
    for (let col = Math.floor(left / size); col * size < left + width; col++) tiles.push({ key: `${row},${col}`, url: tileUrl(SATELLITE, zoom, row, ((col % n) + n) % n), x: col * size - left, y: row * size - top });
  const isGuess = (i: number) => Boolean(roads?.length) && !roads![i];
  const draw = (guess: boolean) =>
    ways
      .filter((_, i) => isGuess(i) === guess)
      .map((way) => "M" + way.map((p) => `${onMap(p).x.toFixed(1)} ${onMap(p).y.toFixed(1)}`).join("L"))
      .join("");
  return { tiles, size, stops: points.map(onMap), sure: draw(false), guess: draw(true) };
}
