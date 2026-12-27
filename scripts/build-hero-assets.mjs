/**
 * Prepares the home page scene in apps/web/public/hero.
 *   day-*.webp      NASA Blue Marble Next Generation, December, with topography and bathymetry (public domain)
 *   surface-*.jpg   R relief, G water, B clouds. Solar System Scope (CC BY 4.0), packed by three.js
 *   backdrop-*.webp "Winter", Wikimedia Commons (CC BY 2.0)
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const out = join(dirname(fileURLToPath(import.meta.url)), "../apps/web/public/hero");
mkdirSync(out, { recursive: true });
sharp.concurrency(1);

async function download(url) {
  const res = await fetch(url, { headers: { "User-Agent": "WorldLensDataBuild/1.0" }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}
const report = (name) => (info) => console.log(name, `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`);

const day = await download("https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x5400x2700.jpg");
for (const w of [4096, 2048]) await sharp(day).resize(w, w / 2).webp({ quality: 82 }).toFile(join(out, `day-${w}.webp`)).then(report(`day-${w}`));

const surface = await download("https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/earth_bump_roughness_clouds_4096.jpg");
// The three channels are unrelated, so chroma subsampling would smear them into each other.
for (const w of [2048, 1024]) await sharp(surface).resize(w, w / 2).jpeg({ quality: 82, chromaSubsampling: "4:4:4" }).toFile(join(out, `surface-${w}.jpg`)).then(report(`surface-${w}`));

const photo = await download("https://commons.wikimedia.org/wiki/Special:FilePath/Winter_(6938288957).jpg");
// Cropped at the bottom and darkened so the lit Earth stands out. The credit is in the page footer.
const { width, height } = await sharp(photo).metadata();
const graded = await sharp(photo).extract({ left: 0, top: 0, width, height: Math.floor(height * 0.975) }).modulate({ brightness: 0.62, saturation: 0.85 }).toBuffer();
await sharp(graded).resize(2400).webp({ quality: 78 }).toFile(join(out, "backdrop-2400.webp")).then(report("backdrop-2400"));
await sharp(graded).resize({ height: 1400 }).extract({ left: 0, top: 0, width: 900, height: 1400 }).webp({ quality: 74 }).toFile(join(out, "backdrop-mobile.webp")).then(report("backdrop-mobile"));
