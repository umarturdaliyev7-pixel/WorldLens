/** Copies third-party static files (Cesium runtime, flags, borders) out of node_modules into public/. */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pub = join(dirname(fileURLToPath(import.meta.url)), "../public");
const require = createRequire(import.meta.url);
const pkg = (name) => dirname(require.resolve(`${name}/package.json`));

const stamp = join(pub, "cesium/.version");
const version = require("cesium/package.json").version;
if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== version) {
  const build = join(pkg("cesium"), "Build/Cesium");
  for (const dir of ["Assets", "ThirdParty", "Workers"]) cpSync(join(build, dir), join(pub, "cesium", dir), { recursive: true });
  cpSync(join(build, "Cesium.js"), join(pub, "cesium/Cesium.js"));
  mkdirSync(join(pub, "data"), { recursive: true });
  cpSync(join(pkg("flag-icons"), "flags/4x3"), join(pub, "flags"), { recursive: true });
  cpSync(join(pkg("world-atlas"), "countries-50m.json"), join(pub, "data/borders.json"));
  writeFileSync(stamp, version);
  console.log(`Copied Cesium ${version}, flags and borders into public/`);
}
