import { expect, it } from "vitest";
import ar from "./ar.json";
import de from "./de.json";
import en from "./en.json";
import es from "./es.json";
import fr from "./fr.json";
import ja from "./ja.json";
import ru from "./ru.json";
import uz from "./uz.json";
import zh from "./zh.json";

const flat = (o: object, at = ""): Record<string, string> => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[at + k, v]] : Object.entries(flat(v, `${at}${k}.`)))));
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

it("has every text of the app in nine languages", () => {
  const base = flat(en);
  for (const [locale, texts] of Object.entries({ ar, de, es, fr, ja, ru, uz, zh })) {
    const other = flat(texts);
    expect(Object.keys(other).sort(), locale).toEqual(Object.keys(base).sort());
    for (const [key, text] of Object.entries(base)) {
      expect(other[key].trim(), `${locale} ${key}`).not.toBe("");
      expect(holes(other[key]), `${locale} ${key}`).toBe(holes(text));
    }
  }
});
