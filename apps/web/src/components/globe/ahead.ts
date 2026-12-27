const EARTH = 40_075_017; // metres around the equator

/** The level of the satellite pictures Cesium will choose where one pixel shows this many metres. Follows its own formulas for flat terrain. */
export function aheadLevel(metres: number, lat: number, lowPower: boolean, max: number): number {
  const ground = Math.ceil(Math.log2((EARTH * 0.25) / 130 / (metres * (lowPower ? 3 : 2))));
  return Math.min(max, ground + Math.round(Math.log2((130 / 256 / 0.25) * Math.cos((lat * Math.PI) / 180))));
}

/** Numbers of the pictures around a point, nearest first. The half sizes are metres on the ground. */
export function tilesAround(lat: number, lng: number, z: number, halfWidth: number, halfHeight: number): { z: number; x: number; y: number }[] {
  const n = 2 ** z;
  const phi = (lat * Math.PI) / 180;
  const cx = ((lng + 180) / 360) * n;
  const cy = ((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * n;
  const size = (EARTH * Math.cos(phi)) / n;
  const tiles = [];
  for (let y = Math.max(0, Math.floor(cy - halfHeight / size)); y <= Math.min(n - 1, Math.floor(cy + halfHeight / size)); y++)
    for (let x = Math.floor(cx - halfWidth / size); x <= Math.floor(cx + halfWidth / size); x++) tiles.push({ z, x: ((x % n) + n) % n, y, far: Math.hypot(x + 0.5 - cx, y + 0.5 - cy) });
  return tiles.sort((a, b) => a.far - b.far).map(({ z, x, y }) => ({ z, x, y }));
}
