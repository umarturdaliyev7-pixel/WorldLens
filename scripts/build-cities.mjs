/**
 * Builds apps/web/public/data/cities.json:
 *   Natural Earth (PD)  cities of the world
 *   Wikidata (CC0)      their names in our languages, and the towns of the countries in HOME
 * Pass --fresh to ask the sources again.
 */
import { chunk, get, LOCALES, pool, qid, round, sparql, write } from "./open-data.mjs";

/** Natural Earth has only the big cities. Where most of our travellers live, they look for the small ones too. */
const HOME = { UZ: "Q265" };
/** City, big city, town, urban-type settlement, settlement */
const KINDS = ["Q515", "Q1549591", "Q3957", "Q2989457", "Q486972"];
/** Districts, regions, the republic of Karakalpakstan, ruins, rivers and enclaves are no towns, even when they are called settlements as well. */
const OTHERS = ["Q2631599", "Q842420", "Q15642541", "Q839954", "Q15661340", "Q4022", "Q171441", "Q12357832"];
/** Villages that hardly any Wikipedia writes about stay out. */
const ARTICLES = 5;
/** People here type names in Russian as well. */
const RUSSIAN = new Set(["UZ", "KZ", "KG", "TJ", "TM", "RU", "BY", "UA", "AZ", "AM", "GE", "MD"]);
const BIG = 300000;
const NEAR = 0.06; // degrees

/** "Pop (shahar)", "Sagar, Madxya Pradesh" and "New York shahri" are titles of articles, not names. */
const plain = (label) => label.replace(/\s*[(,،（].*$/, "");
/** A label in the other alphabet, or that of a district, is a mistake. */
const uzbek = (label) => (label && !/[\u0400-\u04ff:/]| (tumani|viloyati|gubernatorligi)$/.test(label) ? plain(label).replace(/ shahri$/, "") : undefined);
const NO_TOWN = / District$| exclave$|^Karakalpakstan$/;

const ne = await get("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places.geojson");
const known = ne.features.map(({ properties: p, geometry: g }) => ({
  id: /^Q\d+$/.test(p.WIKIDATAID ?? "") ? p.WIKIDATAID : null,
  en: p.NAME_EN || p.NAME,
  country: p.ISO_A2 === "-99" ? "" : p.ISO_A2,
  lat: round(g.coordinates[1]),
  lng: round(g.coordinates[0]),
  population: Math.max(0, p.POP_MAX),
  capital: p.FEATURECLA === "Admin-0 capital" ? 1 : 0,
  local: Object.fromEntries(LOCALES.flatMap((l) => (l !== "en" && l !== "uz" && p[`NAME_${l.toUpperCase()}`] ? [[l, p[`NAME_${l.toUpperCase()}`]]] : []))),
}));

const ids = new Set(known.map((c) => c.id));
for (const [country, item] of Object.entries(HOME)) {
  const rows = await sparql(`SELECT ?i ?at ?pop WHERE { VALUES ?t { ${KINDS.map((k) => "wd:" + k).join(" ")} } ?i wdt:P17 wd:${item}; wdt:P31 ?t; wdt:P625 ?at; wikibase:sitelinks ?s . FILTER(?s >= ${ARTICLES}) FILTER NOT EXISTS { VALUES ?o { ${OTHERS.map((o) => "wd:" + o).join(" ")} } ?i wdt:P31 ?o } OPTIONAL { ?i wdt:P1082 ?pop } }`);
  for (const b of rows) {
    const id = qid(b.i.value);
    const [lng, lat] = b.at.value.match(/-?[\d.]+/g).map(Number);
    if (ids.has(id) || known.some((c) => c.country === country && Math.hypot(c.lat - lat, c.lng - lng) < NEAR && c.population >= Number(b.pop?.value ?? 0) * 3)) continue;
    ids.add(id);
    known.push({ id, country, lat: round(lat), lng: round(lng), population: Number(b.pop?.value ?? 0), capital: 0 });
  }
}

// The query service answers hundreds at once; the other interface soon asks to slow down.
const labels = {};
await pool(chunk([...ids].filter(Boolean), 300), 2, async (part) => {
  const rows = await sparql(`SELECT ?i ?l WHERE { VALUES ?i { ${part.map((id) => "wd:" + id).join(" ")} } ?i rdfs:label ?l FILTER(LANG(?l) IN (${LOCALES.map((l) => `"${l}"`).join(", ")})) }`);
  for (const b of rows) (labels[qid(b.i.value)] ??= {})[b.l["xml:lang"]] = b.l.value;
});
// The bigger one of two with the same name side by side stays.
known.sort((a, b) => b.population - a.population);
const seen = new Map();
const cities = known
  .flatMap((c) => {
    const label = labels[c.id] ?? {};
    const uz = uzbek(label.uz);
    const en = c.en ?? (label.en ? plain(label.en) : uz);
    if (!en || (!c.local && NO_TOWN.test(en))) return [];
    const key = `${uz ?? en}|${c.country}`;
    const same = seen.get(key) ?? [];
    if (same.some((s) => Math.hypot(s.lat - c.lat, s.lng - c.lng) < 0.4)) return [];
    seen.set(key, [...same, c]);
    const all = c.capital || c.population > BIG || HOME[c.country] ? { ...label, ...c.local } : RUSSIAN.has(c.country) ? { ru: c.local?.ru ?? label.ru } : {};
    const local = Object.fromEntries(LOCALES.map((l) => [l, l === "uz" ? uz : all[l]]).flatMap(([l, name]) => (l !== "en" && name && plain(name) !== en ? [[l, plain(name)]] : [])));
    return [[en, c.country, c.lat, c.lng, c.population, c.capital, Object.keys(local).length ? local : 0]];
  })
  .sort((a, b) => b[4] - a[4]);
console.log("cities", cities.length, "with an Uzbek name", cities.filter((c) => c[6]?.uz).length);
write("public/data/cities.json", cities);
