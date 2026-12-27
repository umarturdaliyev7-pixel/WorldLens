/**
 * Marks the places that have a 360° photo within 1 km on Wikimedia Commons.
 *   npm run panoramas:build            the categories of photo spheres, 500 files per request (about 2 minutes)
 *   npm run panoramas:build -- --scan  also asks about every place that is still unknown, slowly (about 2 hours)
 * Everything learned is cached, so a stopped run continues where it was.
 * Panoramax is left out on purpose: its API is for people looking at one spot, not for scanning a list.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(root, "apps/web/src/data/panoramas.json");
const cacheFile = join(root, "node_modules/.cache/worldlens/panoramas.json");
const places = JSON.parse(readFileSync(join(root, "apps/web/src/data/places.json"), "utf8"));
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
mkdirSync(dirname(cacheFile), { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const SPHERES = "360° panoramas with equirectangular projection";
// The same test as lib/panorama/commons.ts: a full sphere is twice as wide as high.
const isSphere = ({ imageinfo: [i] = [] }) => i?.width >= 2000 && i.width / i.height > 1.96 && i.width / i.height < 2.04;

async function ask(params) {
  for (let attempt = 1; ; attempt++) {
    let pause = 5 * attempt;
    try {
      const query = new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params });
      const res = await fetch(`https://commons.wikimedia.org/w/api.php?${query}`, { headers: { "User-Agent": "WorldLensDataBuild/1.0" }, signal: AbortSignal.timeout(30000) });
      const body = res.ok ? await res.json() : null;
      if (body && !body.error) return body;
      pause = Number(res.headers.get("retry-after")) || 10 * attempt;
      if (attempt === 8) throw new Error(body?.error?.code ?? res.status);
    } catch (e) {
      if (attempt >= 8) throw e;
    }
    await wait(1000 * pause);
  }
}

function save() {
  writeFileSync(cacheFile, JSON.stringify(cache));
  const known = places.filter((p) => cache[p.id] > 0).map((p) => p.id).sort();
  writeFileSync(file, JSON.stringify(known) + "\n");
  return known.length;
}

const metres = (a, b) => {
  const r = Math.PI / 180;
  return Math.hypot((a.lat - b.lat) * 111195, (a.lng - b.lng) * 111195 * Math.cos(a.lat * r));
};

// Position and size of one file can arrive in different parts of a long answer.
const files = new Map();
let next = {};
let requests = 0;
do {
  const body = await ask({ generator: "search", gsrnamespace: "6", gsrsearch: `deepcategory:"${SPHERES}"`, gsrlimit: "500", prop: "coordinates|imageinfo", colimit: "500", iiprop: "size", ...next });
  for (const page of body.query?.pages ?? []) files.set(page.pageid, { ...files.get(page.pageid), ...page });
  next = body.continue;
  requests++;
  await wait(4000);
} while (next);
const points = [...files.values()].filter((f) => f.coordinates && isSphere(f)).map(({ coordinates: [at] }) => ({ lat: at.lat, lng: at.lon }));
console.log(`${files.size} files in ${requests} requests`);
for (const place of places) {
  const near = points.filter((p) => metres(place, p) <= 1000).length;
  if (near) cache[place.id] = Math.max(near, cache[place.id] ?? 0);
}
console.log(`${points.length} photo spheres with a position; ${save()} of ${places.length} places have one within 1 km`);

if (process.argv.includes("--scan")) {
  for (const place of places) {
    if (cache[place.id] !== undefined) continue;
    const body = await ask({
      generator: "search",
      gsrnamespace: "6",
      gsrlimit: "20",
      gsrsearch: `nearcoord:1km,${place.lat},${place.lng} incategory:"${SPHERES}|360° panoramas"`,
      prop: "imageinfo",
      iiprop: "size",
    });
    cache[place.id] = (body.query?.pages ?? []).filter(isSphere).length;
    save();
    await wait(12000);
  }
  console.log(`After the scan: ${save()} of ${places.length}`);
}
