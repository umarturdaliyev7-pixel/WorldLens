// Writes src/data/names.json: names of languages and currencies and the short units, in the nine languages of the app.
// Phones do not know all of these names (Hermes has no Intl.DisplayNames), so they come from the ICU data of Node.
//   node scripts/build-names.mjs
import { readFileSync, writeFileSync } from "node:fs";

const LOCALES = ["en", "uz", "ru", "es", "fr", "de", "ar", "zh", "ja"];
const file = (path) => new URL(path, import.meta.url);
const countries = JSON.parse(readFileSync(file("../../web/src/data/countries.json"), "utf8"));
const chosen = [...readFileSync(file("../../../packages/shared/src/store.ts"), "utf8").match(/CURRENCIES = \[([^\]]+)\]/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);

const names = (type, codes) =>
  Object.fromEntries(
    codes.sort().flatMap((code) => {
      const all = LOCALES.map((l) => new Intl.DisplayNames([l], { type, fallback: "none" }).of(code));
      return all[0] ? [[code, all.map((name) => name ?? all[0])]] : [];
    }),
  );
const unit = (unit) => LOCALES.map((l) => new Intl.NumberFormat(l, { style: "unit", unit, unitDisplay: "short" }).format(5).replace(/[5٥]/, "#"));

writeFileSync(
  file("../src/data/names.json"),
  JSON.stringify({
    locales: LOCALES,
    languages: names("language", [...new Set(countries.flatMap((c) => c.languages))]),
    currencies: names("currency", [...new Set([...countries.flatMap((c) => c.currency ?? []), ...chosen])]),
    units: { kilometer: unit("kilometer"), hour: unit("hour"), minute: unit("minute"), meter: unit("meter").with(6, "# م"), area: ["# km²", "# km²", "# км²", "# km²", "# km²", "# km²", "# كم²", "#平方公里", "# km²"] },
  }),
);
