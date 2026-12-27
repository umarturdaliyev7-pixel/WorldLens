/**
 * Builds the geographic snapshot used by the web app from open sources:
 *   Wikidata (CC0)            places, coordinates, multilingual names
 *   Wikimedia Commons         photo URLs plus author + licence for each photo
 *   Wikimedia pageviews (CC0) popularity and month-over-month trend
 *   Natural Earth (PD)        cities and country borders
 *   mledoze/countries (ODbL)  country facts
 * Nothing here is typed in by hand except the list of Wikipedia titles in CURATED.
 * Responses are cached in node_modules/.cache/worldlens; pass --fresh to refetch.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "apps/web/package.json"));
const CACHE = join(root, "node_modules/.cache/worldlens");
const fresh = process.argv.includes("--fresh");
mkdirSync(CACHE, { recursive: true });

const LOCALES = ["en", "uz", "ru", "es", "fr", "de", "ar", "zh", "ja"];
const WIKIS = LOCALES.map((l) => `${l}wiki`);
const PER_COUNTRY = 4;

const CURATED = {
  landmark: ["Eiffel Tower", "Statue of Liberty", "Christ the Redeemer (statue)", "Big Ben", "Golden Gate Bridge", "Brandenburg Gate", "Burj Khalifa", "Petronas Towers", "Leaning Tower of Pisa", "Tower Bridge", "Mount Rushmore", "Times Square", "Trevi Fountain", "Hollywood Sign"],
  historical: ["Colosseum", "Machu Picchu", "Great Wall of China", "Petra", "Stonehenge", "Acropolis of Athens", "Angkor Wat", "Chichen Itza", "Giza pyramid complex", "Pompeii", "Forbidden City", "Registan", "Itchan Kala", "Moai", "Teotihuacan", "Terracotta Army", "Persepolis", "Göbekli Tepe", "Alhambra"],
  architecture: ["Sagrada Família", "Taj Mahal", "Sydney Opera House", "Hagia Sophia", "Neuschwanstein Castle", "Saint Basil's Cathedral", "Notre-Dame de Paris", "Sheikh Zayed Grand Mosque", "Marina Bay Sands", "Casa Milà", "Palace of Versailles", "Milan Cathedral", "Fushimi Inari-taisha", "Potala Palace", "Gur-e-Amir"],
  museum: ["Louvre", "British Museum", "Hermitage Museum", "Metropolitan Museum of Art", "Museo del Prado", "Rijksmuseum", "Vatican Museums", "Uffizi", "Egyptian Museum", "Tokyo National Museum", "Pergamon Museum", "National Museum of Anthropology (Mexico)"],
  mountain: ["Mount Everest", "Mount Fuji", "Matterhorn", "Mount Kilimanjaro", "K2", "Mont Blanc", "Aconcagua", "Denali", "Table Mountain", "Mount Elbrus", "Mount Ararat", "Khan Tengri", "Vinicunca"],
  nature: ["Grand Canyon", "Niagara Falls", "Great Barrier Reef", "Victoria Falls", "Iguazu Falls", "Salar de Uyuni", "Plitvice Lakes National Park", "Yellowstone National Park", "Ha Long Bay", "Galápagos Islands", "Lake Baikal", "Serengeti", "Angel Falls", "Geirangerfjord", "Pamukkale", "Zhangjiajie National Forest Park", "Uluru", "Moraine Lake"],
  beach: ["Copacabana, Rio de Janeiro", "Bondi Beach", "Waikiki", "Whitehaven Beach", "Navagio Beach", "Maya Bay", "Boracay", "Anse Source d'Argent", "Praia da Marinha", "Varadero", "Reynisfjara", "Miami Beach, Florida"],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, { optional = false } = {}) {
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
const qs = (o) => new URLSearchParams(o).toString();
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}
const sparql = async (q) => (await get("https://query.wikidata.org/sparql?" + qs({ format: "json", query: q }))).results.bindings;
const qid = (uri) => uri.split("/").pop();
const round = (n) => Math.round(n * 1e4) / 1e4;
const strip = (html = "") => html.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
/** Edited photos name the original file first, and some names come twice or with a "User:" prefix. */
const credit = (by) =>
  by
    .replace(/\S+\.(jpe?g|png|tiff?|webp)\s*:\s*/gi, "")
    .replace(/\bderivative work\s*:\s*/gi, "; ")
    .replace(/^No machine-readable author provided\.\s*(.+?)(\s+assumed.*)?$/, "$1")
    .replace(/\s*\(\s*talk\s*\)/gi, "")
    .replace(/\b(user|[a-z]{2}):(?=\S)/gi, "")
    .replace(/^(.+) \1$/, "$1")
    .replace(/\s+;/g, ";")
    .trim()
    .slice(0, 80);

async function entities(params) {
  return (await get("https://www.wikidata.org/w/api.php?" + qs({ action: "wbgetentities", format: "json", languages: LOCALES.join("|"), sitefilter: WIKIS.join("|"), ...params }))).entities;
}
const names = (e) => Object.fromEntries(LOCALES.flatMap((l) => (e.labels?.[l] ? [[l, e.labels[l].value]] : [])));
const wikiTitles = (e) => Object.fromEntries(LOCALES.flatMap((l) => (e.sitelinks?.[`${l}wiki`] ? [[l, e.sitelinks[`${l}wiki`].title]] : [])));

// Readers over the last 30 days against the 30 days before that.
const now = new Date();
const day = (back) => new Date(now.getTime() - back * 864e5).toISOString().slice(0, 10);
async function views(titles) {
  const result = new Map();
  await pool(chunk(titles, 50), 2, async (part) => {
    const totals = new Map(part.map((t) => [t, new Map()]));
    let cont = {};
    for (let guard = 0; cont && guard < 40; guard++) {
      const j = await get("https://en.wikipedia.org/w/api.php?" + qs({ action: "query", format: "json", formatversion: "2", prop: "pageviews", pvipdays: "60", titles: part.join("|"), asof: day(0), ...cont }));
      const back = new Map((j.query.normalized ?? []).map((n) => [n.to, n.from]));
      for (const p of j.query.pages) for (const [d, v] of Object.entries(p.pageviews ?? {})) totals.get(back.get(p.title) ?? p.title)?.set(d, v ?? 0);
      cont = j.continue ?? null;
    }
    for (const [t, days] of totals) {
      const values = [...days].sort(([x], [y]) => (x < y ? -1 : 1)).map(([, v]) => v);
      const sum = (a) => a.reduce((x, y) => x + y, 0);
      result.set(t, [sum(values.slice(-30)), sum(values.slice(-60, -30))]);
    }
  });
  return result;
}

// ---------- Countries ----------
const wc = require("world-countries").filter((c) => c.ccn3 && c.cca2);
const countryQ = new Map((await sparql("SELECT ?i ?c WHERE { ?i wdt:P297 ?c . FILTER NOT EXISTS { ?i wdt:P576 [] } }")).map((b) => [b.c.value, qid(b.i.value)]));
const countryEntities = Object.assign({}, ...(await pool(chunk(wc.map((c) => countryQ.get(c.cca2)).filter(Boolean), 50), 3, (ids) => entities({ ids: ids.join("|"), props: "sitelinks" }))));
const display = Object.fromEntries(LOCALES.map((l) => [l, new Intl.DisplayNames([l], { type: "region" })]));
const countryViews = await views(wc.map((c) => countryEntities[countryQ.get(c.cca2)]?.sitelinks?.enwiki?.title).filter(Boolean));
const countries = wc.map((c) => {
  const e = countryEntities[countryQ.get(c.cca2)];
  const wiki = e ? wikiTitles(e) : {};
  return {
    id: c.cca2, n3: c.ccn3, names: Object.fromEntries(LOCALES.map((l) => [l, display[l].of(c.cca2)])),
    lat: c.latlng[0], lng: c.latlng[1], region: c.region, area: c.area, currency: Object.keys(c.currencies ?? {})[0] ?? null,
    languages: Object.keys(c.languages ?? {}), wiki, views: countryViews.get(wiki.en)?.[0] ?? 0,
  };
});
console.log("countries", countries.length);

// ---------- Places ----------
// Filtering by country and type happens here rather than in SPARQL, which times out on the joins.
const heritage = (await sparql("SELECT ?i ?links ?k WHERE { ?i wdt:P1435 wd:Q9259; wdt:P625 []; wdt:P17 ?k; wikibase:sitelinks ?links . FILTER(?links > 8) }"))
  .map((b) => ({ id: qid(b.i.value), links: Number(b.links.value), country: qid(b.k.value) }))
  .filter((h) => ![...countryQ.values()].includes(h.id));
console.log("heritage candidates", heritage.length);
const isoByQ = new Map([...countryQ].map(([iso, q]) => [q, iso]));

const wanted = new Map(); // qid -> category
const curatedTitles = Object.entries(CURATED).flatMap(([cat, ts]) => ts.map((t) => [t, cat]));
for (const part of chunk(curatedTitles, 50)) {
  const found = await entities({ sites: "enwiki", titles: part.map(([t]) => t).join("|"), props: "sitelinks", redirects: "yes" });
  const byTitle = new Map(Object.values(found).filter((e) => e.id && e.sitelinks).map((e) => [e.sitelinks.enwiki?.title, e.id]));
  for (const [t, cat] of part) byTitle.has(t) ? wanted.set(byTitle.get(t), cat) : console.warn("  no Wikidata item for", t);
}
const perCountry = {};
for (const h of heritage.sort((a, b) => b.links - a.links)) {
  const iso = isoByQ.get(h.country);
  if (!iso || wanted.has(h.id)) continue;
  const list = (perCountry[iso] ??= []);
  if (list.length >= PER_COUNTRY) continue;
  list.push(h.id);
  wanted.set(h.id, null); // category comes from the UNESCO criteria below
}
const placeEntities = Object.assign({}, ...(await pool(chunk([...wanted.keys()], 50), 3, (ids) => entities({ ids: ids.join("|"), props: "labels|descriptions|claims|sitelinks" }))));
const qToCountry = new Map([...countryQ].map(([cc, q]) => [q, cc]));
const claim = (e, p) => (e.claims?.[p] ?? []).filter((c) => c.rank !== "deprecated").sort((a, b) => (b.rank === "preferred") - (a.rank === "preferred")).map((c) => c.mainsnak.datavalue?.value).filter(Boolean);

// UNESCO criteria (vii) to (x) are the natural ones.
const criteriaOf = (e) => (e?.claims?.P2614 ?? []).map((c) => c.mainsnak.datavalue?.value?.id).filter(Boolean);
const criteriaIds = [...new Set(Object.values(placeEntities).flatMap(criteriaOf))];
const criteria = Object.assign({}, ...(await pool(chunk(criteriaIds, 50), 2, (ids) => entities({ ids: ids.join("|"), props: "labels" }))));
console.log("criteria", criteriaIds.map((q) => q + "=" + criteria[q]?.labels?.en?.value).join(", "));
const isNatural = (e) => { const all = criteriaOf(e).map((q) => criteria[q]?.labels?.en?.value ?? ""); return all.length > 0 && all.every((l) => /\((vii|viii|ix|x)\)/i.test(l)); };

let places = [];
for (const [id, curated] of wanted) {
  const e = placeEntities[id];
  const category = curated ?? (isNatural(e) ? "nature" : "historical");
  const at = e && claim(e, "P625")[0], img = e && claim(e, "P18")[0], country = e && claim(e, "P17").map((v) => qToCountry.get(v.id)).find(Boolean);
  if (!at || !img || !country || !e.labels?.en || at.globe?.split("/").pop() !== "Q2") { console.warn("  skipped", e?.labels?.en?.value ?? id); continue; }
  places.push({ id, category, country, names: names(e), lat: round(at.latitude), lng: round(at.longitude), wiki: wikiTitles(e), unesco: claim(e, "P1435").some((v) => v.id === "Q9259"), file: img });
}
const photo = new Map();
await pool(chunk(places.map((p) => p.file), 40), 3, async (files) => {
  const j = await get("https://commons.wikimedia.org/w/api.php?" + qs({ action: "query", format: "json", formatversion: "2", prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: "960", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl", titles: files.map((f) => "File:" + f).join("|") }));
  const norm = Object.fromEntries((j.query.normalized ?? []).map((n) => [n.to, n.from]));
  for (const p of j.query.pages) {
    const i = p.imageinfo?.[0];
    if (!i?.thumburl) continue;
    const m = i.extmetadata ?? {};
    photo.set((norm[p.title] ?? p.title).replace(/^File:/, ""), { src: i.thumburl.split("?")[0], w: i.thumbwidth, h: i.thumbheight, by: credit(strip(m.Artist?.value)) || "Wikimedia Commons", license: strip(m.LicenseShortName?.value), page: i.descriptionurl });
  }
});
places = places.flatMap((p) => { const img = photo.get(p.file); if (!img?.license) { console.warn("  no usable photo", p.names.en); return []; } const { file, ...rest } = p; return [{ ...rest, img }]; });
const placeViews = await views(places.map((p) => p.wiki.en).filter(Boolean));
for (const p of places) {
  const [cur, prev] = placeViews.get(p.wiki.en) ?? [0, 0];
  p.views = cur;
  p.trend = prev ? Math.round((cur / prev - 1) * 100) : 0;
}
places.sort((a, b) => b.views - a.views);
console.log("places", places.length, "countries covered", new Set(places.map((p) => p.country)).size);

// ---------- Cities ----------
const ne = await get("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places.geojson");
const cities = ne.features.map(({ properties: p, geometry: g }) => {
  const cap = p.FEATURECLA === "Admin-0 capital" ? 1 : 0;
  const local = cap || p.POP_MAX > 300000 ? Object.fromEntries(LOCALES.filter((l) => l !== "en" && l !== "uz").flatMap((l) => (p[`NAME_${l.toUpperCase()}`] ? [[l, p[`NAME_${l.toUpperCase()}`]]] : []))) : 0;
  return [p.NAME_EN || p.NAME, p.ISO_A2 === "-99" ? "" : p.ISO_A2, round(g.coordinates[1]), round(g.coordinates[0]), Math.max(0, p.POP_MAX), cap, local];
}).sort((a, b) => b[4] - a[4]);
console.log("cities", cities.length);

const write = (path, data) => { const f = join(root, "apps/web", path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(data)); console.log(path, Math.round(JSON.stringify(data).length / 1024) + " KB"); };
write("src/data/meta.json", { from: day(30), to: day(1) });
write("src/data/countries.json", countries.sort((a, b) => b.views - a.views));
write("src/data/places.json", places);
write("public/data/cities.json", cities);
