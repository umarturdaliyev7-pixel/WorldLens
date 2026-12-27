import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import cities from "../../public/data/cities.json";
import countries from "../data/countries.json";
import places from "../data/places.json";
import { citiesIn, countriesIn, placesIn, type CityRow, type RawCountry, type RawPlace } from "./catalogue";
import { parseCoordinates } from "./coordinates";
import { matchRank, normalize, placesLike, search } from "./search";
import type { City, GeoData } from "./types";

describe("parseCoordinates", () => {
  it.each([
    ["39.65, 66.97", 39.65, 66.97],
    ["39.65 66.97", 39.65, 66.97],
    ["-33.8568, 151.2153", -33.8568, 151.2153],
    ["33.8568S 151.2153E", -33.8568, 151.2153],
    ["40.6892° N, 74.0445° W", 40.6892, -74.0445],
    [`48°51'30"N 2°17'40"E`, 48.8583, 2.2944],
  ])("reads %s", (input, lat, lng) => {
    const at = parseCoordinates(input);
    expect(at?.lat).toBeCloseTo(lat, 3);
    expect(at?.lng).toBeCloseTo(lng, 3);
  });
  it.each(["", "Paris", "91, 0", "10, 181", "12", "1, 2, 3"])("rejects %j", (input) => expect(parseCoordinates(input)).toBeNull());
});

describe("search", () => {
  const country = (id: string, name: string, en: string, views: number) => ({ id, name, en, views }) as GeoData["countries"][number];
  const place = (id: string, name: string, views: number) => ({ id, name, en: name, views }) as GeoData["places"][number];
  const city = (name: string, population: number) => ({ name, en: name, population, lat: population, lng: 0 }) as City;
  const geo: GeoData = { countries: [country("UZ", "Oʻzbekiston", "Uzbekistan", 5), country("GE", "Gruziya", "Georgia", 4)], places: [place("Q1", "Göreme", 9), place("Q2", "Eiffel Tower", 10)] };
  const names = (q: string, cs: City[] = []) => search(q, geo, cs).map((s) => (s.kind === "country" ? s.country.id : s.kind === "place" ? s.place.id : s.kind === "city" ? s.city.name : "point"));

  it("ignores accents and apostrophe variants", () => {
    expect(normalize("O‘zbekiston")).toBe(normalize("Oʻzbekiston"));
    expect(names("goreme")).toEqual(["Q1"]);
    expect(names("o'zbek")).toEqual(["UZ"]);
  });
  it("also finds a country by its English name", () => expect(names("uzbekistan")).toEqual(["UZ"]));
  it("puts exact matches first, then bigger cities", () => expect(names("paris", [city("Parisville", 9), city("Paris", 1), city("Paris", 5)])).toEqual(["Paris", "Paris", "Parisville"]));
  it("offers only the point for coordinates", () => expect(names("10, 20")).toEqual(["point"]));
  it("ranks word starts above matches inside a word", () => expect(matchRank("Eiffel Tower", "tower")).toBeLessThan(matchRank("Watchtower", "tower")!));
});

describe("search as people type it", () => {
  const inUzbek = countriesIn(countries as unknown as RawCountry[], "uz");
  const geo: GeoData = { countries: inUzbek, places: placesIn(places as unknown as RawPlace[], inUzbek, "uz") };
  const towns = citiesIn(cities as unknown as CityRow[], "uz");
  const first = (q: string) => {
    const s = search(q, geo, towns)[0];
    return s?.kind === "country" ? s.country.id : s?.kind === "place" ? s.place.en : s?.kind === "city" ? s.city.en : undefined;
  };
  it.each([
    ["Samarqand", "Samarkand"], ["samarkand", "Samarkand"], ["Самарканд", "Samarkand"], ["Toshkent", "Tashkent"], ["Farg'ona", "Fergana"], ["Fargona", "Fergana"], ["Farg‘ona", "Fergana"],
    ["Buxoro", "Bukhara"], ["Qo'qon", "Kokand"], ["Marg'ilon", "Margilan"], ["Moskva", "Moscow"], ["Parij", "Paris"], ["Nyu-York", "New York City"], ["Pekin", "Beijing"], ["AQSH", "US"], ["Узбекистан", "UZ"], ["germany", "DE"],
  ])("finds %s", (typed, found) => expect(first(typed)).toBe(found));
  it.each([["Buhoro", "Bukhara"], ["istambul", "Istanbul"], ["Eyfel", "Eiffel Tower"], ["Samarcand", "Samarkand"]])("forgives the spelling of %s", (typed, found) => expect(first(typed)).toBe(found));
  it("finds nothing for nonsense", () => expect(first("zzzzqq")).toBeUndefined());
  it("finds the places in a country and near a city, in any language", () => {
    const names = (q: string) => {
      const like = placesLike(q, geo, towns)!;
      return geo.places.filter((p) => like.has(p.id)).map((p) => p.en);
    };
    expect(placesLike(" ", geo, towns)).toBeNull();
    for (const q of ["Samarqand", "Самарканд", "O'zbekiston", "uzbekistan"]) expect(names(q)).toContain("Registan");
    expect(names("Parij")).toContain("Eiffel Tower");
    expect(names("Samarqand")).not.toContain("Eiffel Tower");
  });
});

describe("geodata snapshot", () => {
  const ids = new Set(countries.map((c) => c.id));
  it("has unique ids", () => {
    expect(ids.size).toBe(countries.length);
    expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
  });
  it("places have valid coordinates, a known country and a licensed photo", () => {
    for (const p of places) {
      expect(Math.abs(p.lat), p.names.en).toBeLessThanOrEqual(90);
      expect(Math.abs(p.lng), p.names.en).toBeLessThanOrEqual(180);
      expect(ids.has(p.country), p.names.en).toBe(true);
      expect(p.img.license && p.img.by && p.img.page.startsWith("https://commons.wikimedia.org/"), p.names.en).toBeTruthy();
      expect(/^https:\/\/(upload|thumb)\.wikimedia\.org\/[^?]+$/.test(p.img.src), p.names.en).toBe(true);
    }
  });
  it("matches known positions", () => {
    const eiffel = places.find((p) => p.names.en === "Eiffel Tower")!;
    expect([eiffel.country, eiffel.lat, eiffel.lng]).toEqual(["FR", expect.closeTo(48.858, 2), expect.closeTo(2.294, 2)]);
    const tashkent = cities.find((c) => c[0] === "Tashkent")!;
    expect([tashkent[1], tashkent[5]]).toEqual(["UZ", 1]);
  });
});

describe("messages", () => {
  const dir = join(import.meta.dirname, "../../messages");
  const flat = (o: object, prefix = ""): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flat(v, `${prefix}${k}.`) : [[prefix + k, v] as [string, string]]));
  const load = (f: string) => flat(JSON.parse(readFileSync(join(dir, f), "utf8")));
  const holes = (s: string) => [...s.matchAll(/\{(\w+)(?=\}|, plural)/g)].map((m) => m[1]).sort().join();
  const en = new Map(load("en.json"));
  it("the admin panel has the same texts in all of its languages", () => {
    const panel = (l: string) => new Map(load(`../src/components/admin/messages/${l}.json`));
    const base = panel("en");
    for (const l of ["uz", "ru"]) {
      expect([...panel(l).keys()], l).toEqual([...base.keys()]);
      for (const [key, text] of base) expect(holes(panel(l).get(key)!), `${l} ${key}`).toBe(holes(text));
    }
  });
  it.each(readdirSync(dir))("%s has every key and the same placeholders", (f) => {
    const own = new Map(load(f));
    expect([...own.keys()].sort()).toEqual([...en.keys()].sort());
    for (const [key, text] of en) expect(holes(own.get(key)!), key).toBe(holes(text));
  });
});
