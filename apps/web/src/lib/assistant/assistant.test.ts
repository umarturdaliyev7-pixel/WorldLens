import { describe, expect, it } from "vitest";
import type { RawPlace } from "../catalogue";
import raw from "../../data/places.json";
import type { Place } from "../types";
import { readLines, readTurns } from "./protocol";
import { placesIn, readText } from "./text";
import { runTool } from "./tools";

const places = (raw as unknown as RawPlace[]).map((p) => ({ ...p, name: p.names.en, en: p.names.en, countryName: p.country, wiki: null })) as unknown as Place[];
const find = (input: unknown) => runTool("find_places", input, places).text.split("\n");

describe("looking places up", () => {
  it("combines filters and says how many there are", () => {
    const lines = find({ countries: ["uz"], unesco: true, limit: 3 });
    expect(lines.at(-1)).toMatch(/^\d of \d+$/);
    for (const line of lines.slice(0, -1)) expect(line).toMatch(/^Q\d+ \| .+ \| UZ \| \w+ \| -?[\d.]+,-?[\d.]+ \| UNESCO$/);
  });
  it("sorts by distance around a point", () => {
    const km = find({ near: { lat: 39.65, lng: 66.97 }, within_km: 400, limit: 40 }).slice(0, -1).map((l) => Number(/(\d+) km$/.exec(l)![1]));
    expect(km.length).toBeGreaterThan(1);
    expect(km).toEqual([...km].sort((a, b) => a - b));
    expect(km.at(-1)).toBeLessThanOrEqual(400);
  });
  it("finds names without their accents", () => expect(find({ words: "gobekli" })[0]).toContain("Göbekli Tepe"));
  it("explains input it cannot use", () => {
    for (const input of [null, "x", { countries: "UZ" }, { category: "castle" }, { near: { lat: 95, lng: 0 } }, { near: { lat: "a" } }, { words: 5 }]) expect(runTool("find_places", input, places).failed, JSON.stringify(input)).toBe(true);
    expect(runTool("delete_everything", {}, places).failed).toBe(true);
  });
  it("never lists more than 40", () => expect(find({ limit: 9999 })).toHaveLength(41));
});

describe("showing a route", () => {
  const [a, b] = places;
  it("accepts known places only", () => {
    expect(runTool("show_route", { title: " Two days ", days: [[a.id], [b.id]] }, places).route).toEqual({ title: "Two days", days: [[a.id], [b.id]] });
    expect(runTool("show_route", { title: "x", days: [[a.id, "Q0"]] }, places)).toMatchObject({ failed: true, text: expect.stringContaining("Q0") });
  });
  it("refuses empty and endless routes", () => {
    for (const days of [[], [[]], [[a.id], []], Array(15).fill([a.id]), [Array(11).fill(a.id)], "x", [[1]]]) expect(runTool("show_route", { title: "x", days }, places).failed, JSON.stringify(days)).toBe(true);
    expect(runTool("show_route", { days: [[a.id]] }, places).failed).toBe(true);
  });
});

describe("the conversation that is sent", () => {
  const user = (text: string) => ({ role: "user", text });
  const it_ = (text: string) => ({ role: "assistant", text });
  it("begins and ends with the visitor", () => {
    expect(readTurns([it_("Hi"), user("a"), it_("b"), user("c")])).toEqual([user("a"), it_("b"), user("c")]);
    for (const bad of [null, [], [it_("x")], [user("a"), it_("b")], [user("  ")], [{ role: "system", text: "x" }], [{ role: "user" }], Array(201).fill(user("a"))]) expect(readTurns(bad)).toBeNull();
  });
  it("is kept short", () => {
    expect(readTurns(Array(100).fill(user("a")))).toHaveLength(12);
    expect(readTurns([user("a".repeat(5000))])![0].text).toHaveLength(1000);
  });
  it("comes back line by line, however it is cut", () => {
    const [events, rest] = readLines('{"type":"search"}\n{"type":"te');
    expect(events).toEqual([{ type: "search" }]);
    expect(readLines(rest + 'xt","text":"a"}\n')).toEqual([[{ type: "text", text: "a" }], ""]);
  });
});

describe("the text of an answer", () => {
  it("has headings, lists, bold words and links to places", () => {
    expect(readText("### Day 1\nGo to **[Registan](place:Q1)** first.\nThen rest.\n\n- tea\n- **plov** and [more](https://x.y)\n\n1. one")).toEqual([
      { kind: "heading", pieces: [{ text: "Day 1" }] },
      { kind: "paragraph", pieces: [{ text: "Go to " }, { text: "Registan", strong: true, place: "Q1" }, { text: " first." }, { text: " " }, { text: "Then rest." }] },
      { kind: "list", ordered: false, items: [[{ text: "tea" }], [{ text: "plov", strong: true }, { text: " and " }, { text: "more" }]] },
      { kind: "list", ordered: true, items: [[{ text: "one" }]] },
    ]);
  });
  it("never shows half a link while it is written", () => {
    const text = "See [Registan](place:Q1";
    for (let i = 5; i <= text.length; i++) expect(readText(text.slice(0, i), true).flatMap((b) => (b.kind === "list" ? [] : b.pieces.map((p) => p.text))).join("")).toMatch(/^See ?R?[a-z]*$/);
  });
  it("lists each place once", () => expect(placesIn("[a](place:Q1) [b](place:Q2) [a](place:Q1) [c](https://x)")).toEqual(["Q1", "Q2"]));
});
