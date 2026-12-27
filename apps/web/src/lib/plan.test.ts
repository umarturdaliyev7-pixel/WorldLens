import { describe, expect, it } from "vitest";
import places from "../data/places.json";
import { toCalendar } from "./calendar";
import { addItem, moveItem, setDay, setDays, type List } from "./lists";
import { arrange, pathLength, shortestPath } from "./route";

const at = (lng: number, day = 1) => ({ lat: 0, lng, day });
const length = (stops: { lat: number; lng: number }[], order: number[]) => pathLength(order.map((i) => stops[i]));

describe("shortest order", () => {
  it("keeps the first place and sorts the rest", () => expect(shortestPath([at(0), at(30), at(10), at(20)])).toEqual([0, 2, 3, 1]));
  it("never makes a real route longer and keeps every place once", () => {
    for (let seed = 0; seed < 12; seed++) {
      const stops = Array.from({ length: 40 }, (_, i) => places[(seed * 97 + i * 131) % places.length]);
      const order = shortestPath(stops);
      expect(order[0]).toBe(0);
      expect([...order].sort((a, b) => a - b)).toEqual(stops.map((_, i) => i));
      expect(length(stops, order)).toBeLessThan(length(stops, stops.map((_, i) => i)));
    }
  });
  it("finds the best order of a few places", () => {
    const orders = (rest: number[]): number[][] => (rest.length ? rest.flatMap((x) => orders(rest.filter((y) => y !== x)).map((o) => [x, ...o])) : [[]]);
    let exact = 0;
    for (let seed = 0; seed < 20; seed++) {
      const stops = Array.from({ length: 6 }, (_, i) => places[(seed * 53 + i * 211) % places.length]);
      const best = Math.min(...orders([1, 2, 3, 4, 5]).map((o) => length(stops, [0, ...o])));
      const found = length(stops, shortestPath(stops));
      expect(found).toBeLessThan(best * 1.15);
      if (found < best + 0.1) exact++;
    }
    expect(exact).toBeGreaterThanOrEqual(15);
  });
  it("is quick enough for the longest list", () => {
    const stops = places.slice(0, 200);
    const start = performance.now();
    expect(arrange(stops.map((s) => ({ ...s, day: 1 })), 60, true)).toHaveLength(200);
    expect(performance.now() - start).toBeLessThan(5000);
  });
  it("orders each day on its own and goes on where the day before ended", () => {
    const stops = [at(0), at(40, 2), at(10), at(20, 2), at(30, 2)];
    expect(arrange(stops, 3, false)).toEqual([{ index: 0, day: 1 }, { index: 2, day: 1 }, { index: 3, day: 2 }, { index: 4, day: 2 }, { index: 1, day: 2 }]);
  });
  it("spreads places over the days and travels far between them", () => {
    const stops = [at(0), at(50), at(1), at(51), at(2), at(100)];
    expect(arrange(stops, 3, true)).toEqual([[0, 1], [2, 1], [4, 1], [1, 2], [3, 2], [5, 3]].map(([index, day]) => ({ index, day })));
    expect(arrange(stops.slice(0, 2), 7, true).map((s) => s.day)).toEqual([1, 2]);
    expect(arrange([], 3, true)).toEqual([]);
    expect(arrange([at(5), at(5), at(5), at(5)], 2, true).map((s) => s.day)).toEqual([1, 1, 2, 2]);
  });
});

describe("editing a plan", () => {
  const plan = (...items: [string, number][]): List => ({ kind: "trip", id: "", name: "", is_public: false, slug: "", version: "", days: 3, items: items.map(([place, day]) => ({ place, day, note: place })) });
  const short = (l: List) => l.items.map((i) => `${i.place}${i.day}`).join(" ");
  const list = plan(["a", 1], ["b", 1], ["c", 3]);
  it("moves a stop within its day and over its edge", () => {
    expect(short(moveItem(list, 0, 1))).toBe("b1 a1 c3");
    expect(short(moveItem(list, 1, 1))).toBe("a1 b2 c3");
    expect(short(moveItem(list, 2, -1))).toBe("a1 b1 c2");
    expect(moveItem(list, 0, -1)).toBe(list);
    expect(moveItem(list, 2, 1)).toBe(list);
  });
  it("adds to the end of a day and keeps the note when the day changes", () => {
    expect(short(addItem(list, "d", 1))).toBe("a1 b1 d1 c3");
    expect(short(addItem(list, "d", 2))).toBe("a1 b1 d2 c3");
    const moved = setDay(list, 0, 3);
    expect(short(moved)).toBe("b1 c3 a3");
    expect(moved.items[2].note).toBe("a");
  });
  it("moves places of removed days to the last day", () => expect(short(setDays(list, 2))).toBe("a1 b1 c2"));
  it("holds a place once in a collection", () => {
    const c: List = { ...list, kind: "collection", items: [{ place: "a", note: "" }] };
    expect(addItem(c, "a")).toBe(c);
    expect(addItem(c, "b").items).toHaveLength(2);
  });
});

describe("calendar file", () => {
  const file = toCalendar({ id: "p1", name: "Ipak, yo‘li", start: "2027-02-27", version: "2026-12-26T10:00:00.123456+00:00" }, [
    { name: "Registon; maydoni", country: "O‘zbekiston", lat: 39.65, lng: 66.97, day: 3, note: "Birinchi qator\nikkinchi qator, juda uzun izoh: " + "ў".repeat(60) },
  ]);
  const unfolded = file.replaceAll("\r\n ", "");
  it("puts each stop on its day", () => {
    expect(unfolded).toContain("DTSTART;VALUE=DATE:20270301\r\nDTEND;VALUE=DATE:20270302");
    expect(unfolded).toContain("DTSTAMP:20261226T100000Z");
  });
  it("escapes text and folds long lines", () => {
    expect(unfolded).toContain("SUMMARY:Registon\\; maydoni\r\n");
    expect(unfolded).toContain("X-WR-CALNAME:Ipak\\, yo‘li");
    expect(unfolded).toContain("DESCRIPTION:Birinchi qator\\nikkinchi qator\\, juda");
    for (const line of file.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
