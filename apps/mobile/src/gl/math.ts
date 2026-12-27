export type Vec = [number, number, number];
export const RAD = Math.PI / 180;
/** Metres in one unit: the Earth is a ball with radius 1 here. */
export const EARTH = 6371000;

/** Point on the ball. x points to 0° E, y to 90° E and z to the north pole. */
export const onBall = (lat: number, lng: number): Vec => [Math.cos(lat) * Math.cos(lng), Math.cos(lat) * Math.sin(lng), Math.sin(lat)];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
/** The same direction, between -180° and 180° */
export const wrap = (lng: number) => lng - Math.round(lng / (2 * Math.PI)) * 2 * Math.PI;
/** Latitude of a height on the web map: 0 is the top, 1 the bottom */
export const mercatorLat = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));

/** Where the camera is: straight above a point, north up. height is in radii of the Earth. */
export interface Camera {
  lat: number;
  lng: number;
  height: number;
}

/** What drawing and touching need to know about the camera. All numbers have double precision. */
export interface View {
  at: Vec;
  east: Vec;
  north: Vec;
  up: Vec;
  /** Pixels per unit at distance 1 */
  focal: number;
  width: number;
  height: number;
  /** Pixels by which the middle of the picture moves up, when something covers the bottom */
  lift: number;
}

const FOV = 45 * RAD;
export function viewOf(c: Camera, width: number, height: number, lift: number): View {
  const up = onBall(c.lat, c.lng);
  const far = 1 + c.height;
  // Measured on the shorter side, so the ball fits a phone held either way.
  return {
    at: [up[0] * far, up[1] * far, up[2] * far],
    up,
    east: [-Math.sin(c.lng), Math.cos(c.lng), 0],
    north: [-Math.sin(c.lat) * Math.cos(c.lng), -Math.sin(c.lat) * Math.sin(c.lng), Math.cos(c.lat)],
    focal: Math.min(width, height) / 2 / Math.tan(FOV / 2),
    width,
    height,
    lift,
  };
}

/** Pixel of a point on the ball, or null when it is behind the horizon. */
export function project(v: View, p: Vec): { x: number; y: number } | null {
  if (dot(p, v.at) < 1) return null;
  const d: Vec = [p[0] - v.at[0], p[1] - v.at[1], p[2] - v.at[2]];
  const depth = -dot(d, v.up);
  if (depth <= 0) return null;
  return { x: v.width / 2 + (dot(d, v.east) / depth) * v.focal, y: v.height / 2 - v.lift - (dot(d, v.north) / depth) * v.focal };
}

/** The point on the ball under a pixel, or null when the pixel shows space. */
export function unproject(v: View, x: number, y: number): { lat: number; lng: number } | null {
  const a = (x - v.width / 2) / v.focal;
  const b = (v.height / 2 - v.lift - y) / v.focal;
  const far = dot(v.at, v.up);
  // Ray (a, b, -1) from height `far` over the middle of the ball
  const qa = a * a + b * b + 1;
  const inside = far * far - qa * (far * far - 1);
  if (inside < 0) return null;
  const t = (far - Math.sqrt(inside)) / qa;
  const [e, n, u] = [a * t, b * t, far - t];
  const p: Vec = [0, 1, 2].map((i) => v.east[i] * e + v.north[i] * n + v.up[i] * u) as Vec;
  return { lat: Math.asin(clamp(p[2], -1, 1)), lng: Math.atan2(p[1], p[0]) };
}

/** Height from which the whole Earth fills the shorter side of the screen almost to the edge */
export const HOME_HEIGHT = 1 / Math.sin(Math.atan(0.88 * Math.tan(FOV / 2))) - 1;

/** Where the sun stands in the zenith now */
export function sunAt(now: Date): Vec {
  const day = (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.UTC(now.getUTCFullYear(), 0, 0)) / 864e5;
  const lat = -23.44 * RAD * Math.cos(((2 * Math.PI) / 365.25) * (day + 10));
  const lng = Math.PI - ((now.getUTCHours() + now.getUTCMinutes() / 60) / 24) * 2 * Math.PI;
  return onBall(lat, lng);
}
