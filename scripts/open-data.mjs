/** What the scripts that collect open data share. Answers are kept in node_modules/.cache/worldlens; pass --fresh to ask again. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(root, "node_modules/.cache/worldlens");
const fresh = process.argv.includes("--fresh");
mkdirSync(CACHE, { recursive: true });

export const LOCALES = ["en", "uz", "ru", "es", "fr", "de", "ar", "zh", "ja"];
const WIKIS = LOCALES.map((l) => `${l}wiki`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function get(url, { optional = false } = {}) {
  const file = join(CACHE, createHash("sha1").update(url).digest("hex") + ".json");
  if (!fresh && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  for (let attempt = 0; ; attempt++) {
    let status = "network";
    try {
      const res = await fetch(url, { headers: { "User-Agent": "WorldLensDataBuild/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(60000) });
      status = res.status;
      if (res.ok) {
        const json = await res.json();
        writeFileSync(file, JSON.stringify(json));
        return json;
      }
      if (res.status === 404 && optional) {
        writeFileSync(file, "null");
        return null;
      }
      if (res.status === 429) await sleep(Number(res.headers.get("retry-after") || 5) * 1000);
    } catch (e) {
      status = e.message;
    }
    if (attempt >= 4) throw new Error(`${status} ${url.slice(0, 200)}`);
    await sleep(800 * 2 ** attempt);
  }
}
export const qs = (o) => new URLSearchParams(o).toString();
export const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}
export const sparql = async (q) => (await get("https://query.wikidata.org/sparql?" + qs({ format: "json", query: q }))).results.bindings;
export const qid = (uri) => uri.split("/").pop();
export const round = (n) => Math.round(n * 1e4) / 1e4;

export async function entities(params) {
  return (await get("https://www.wikidata.org/w/api.php?" + qs({ action: "wbgetentities", format: "json", languages: LOCALES.join("|"), sitefilter: WIKIS.join("|"), ...params }))).entities;
}
export const names = (e) => Object.fromEntries(LOCALES.flatMap((l) => (e.labels?.[l] ? [[l, e.labels[l].value]] : [])));

export const write = (path, data) => { const f = join(root, "apps/web", path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(data)); console.log(path, Math.round(JSON.stringify(data).length / 1024) + " KB"); };
