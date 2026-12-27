import { distanceBetween } from "../panorama/geo";
import { matchRank, normalize } from "../search";
import { CATEGORIES, type Place } from "../types";
import type { Route } from "./protocol";

export type { Route };

/** What the assistant may do: look places up in our catalogue and show a day-by-day route. Its input comes from a language model, so every field is checked here. */
export const TOOLS = [
  {
    name: "find_places",
    description:
      "Search the WorldLens catalogue of real places. Every filter is optional and they combine. Returns one place per line: id | name | country code | category | latitude,longitude | UNESCO if it is a World Heritage Site | distance in km when `near` was given. Sorted by distance with `near`, otherwise by how many people read about the place. The last line says how many matched in all.",
    eager_input_streaming: true,
    input_schema: {
      type: "object" as const,
      properties: {
        countries: { type: "array", items: { type: "string" }, description: "ISO 3166-1 alpha-2 codes, such as UZ or FR" },
        category: { type: "string", enum: [...CATEGORIES] },
        words: { type: "string", description: "Part of a name, in English" },
        near: { type: "object", properties: { lat: { type: "number" }, lng: { type: "number" } }, required: ["lat", "lng"] },
        within_km: { type: "number", description: "Only with near" },
        unesco: { type: "boolean", description: "true for World Heritage Sites only" },
        limit: { type: "integer", description: "1 to 40, 15 if left out" },
      },
    },
  },
  {
    name: "show_route",
    description:
      "Show the visitor a day-by-day route as a card that they can save as a travel plan. Use it once, after find_places, whenever you propose a route of one or more days. Give every day at least one place, in the order of the visit. Only ids from find_places are accepted.",
    eager_input_streaming: true,
    input_schema: {
      type: "object" as const,
      properties: {
        title: { type: "string", description: "Short name for the plan, in the language of the visitor" },
        days: { type: "array", items: { type: "array", items: { type: "string" } }, description: "Place ids for day 1, day 2 and so on" },
      },
      required: ["title", "days"],
    },
  },
];

/** What a tool answers. route: the card to show */
export interface Outcome {
  text: string;
  failed?: true;
  route?: Route;
}

const MOST_DAYS = 14;
const MOST_A_DAY = 10;
const refuse = (text: string): Outcome => ({ text, failed: true });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown, most: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= most;

function find(input: Record<string, unknown>, places: Place[]): Outcome {
  const { countries, category, words, near, within_km, unesco, limit } = input;
  let found = places;
  if (countries !== undefined) {
    if (!Array.isArray(countries) || !countries.every((c) => typeof c === "string")) return refuse("countries must be a list of two-letter codes.");
    const wanted = new Set(countries.map((c) => c.toUpperCase()));
    if (wanted.size) found = found.filter((p) => wanted.has(p.country));
  }
  if (category !== undefined) {
    if (!CATEGORIES.some((c) => c === category)) return refuse(`category must be one of: ${CATEGORIES.join(", ")}.`);
    found = found.filter((p) => p.category === category);
  }
  if (unesco === true) found = found.filter((p) => p.unesco);
  if (words !== undefined) {
    if (typeof words !== "string") return refuse("words must be text.");
    const query = normalize(words);
    if (query) found = found.filter((p) => matchRank(p.en, query) !== null || matchRank(p.name, query) !== null);
  }
  const away = new Map<string, number>();
  if (near !== undefined) {
    if (!isObject(near) || !isNumber(near.lat, 90) || !isNumber(near.lng, 180)) return refuse("near needs lat (-90 to 90) and lng (-180 to 180).");
    const from = { lat: near.lat, lng: near.lng };
    for (const p of found) away.set(p.id, distanceBetween(from, p) / 1000);
    if (isNumber(within_km, 21000)) found = found.filter((p) => away.get(p.id)! <= within_km);
    found = [...found].sort((a, b) => away.get(a.id)! - away.get(b.id)!);
  } else found = [...found].sort((a, b) => b.views - a.views);

  if (!found.length) return { text: "No place in the catalogue matches. Try fewer filters or a neighbouring country." };
  const most = isNumber(limit, 1e6) ? Math.min(40, Math.max(1, Math.round(limit))) : 15;
  const lines = found.slice(0, most).map((p) => {
    const name = p.name === p.en ? p.en : `${p.en} (${p.name})`;
    return [p.id, name, p.country, p.category, `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`, ...(p.unesco ? ["UNESCO"] : []), ...(away.has(p.id) ? [`${Math.round(away.get(p.id)!)} km`] : [])].join(" | ");
  });
  return { text: `${lines.join("\n")}\n${lines.length} of ${found.length}` };
}

function route(input: Record<string, unknown>, places: Place[]): Outcome {
  const { title, days } = input;
  if (typeof title !== "string" || !title.trim()) return refuse("title is missing.");
  if (!Array.isArray(days) || !days.length || !days.every((d): d is string[] => Array.isArray(d) && d.every((id) => typeof id === "string"))) return refuse("days must be a list of lists of place ids.");
  if (days.length > MOST_DAYS) return refuse(`A route can have up to ${MOST_DAYS} days.`);
  if (days.some((d) => !d.length || d.length > MOST_A_DAY)) return refuse(`Every day needs 1 to ${MOST_A_DAY} places.`);
  const known = new Set(places.map((p) => p.id));
  const unknown = days.flat().filter((id) => !known.has(id));
  if (unknown.length) return refuse(`Not in the catalogue: ${unknown.slice(0, 10).join(", ")}. Use ids from find_places.`);
  return { text: "The visitor sees the route as a card with a button that saves it.", route: { title: title.trim().slice(0, 80), days } };
}

export function runTool(name: string, input: unknown, places: Place[]): Outcome {
  if (!isObject(input)) return refuse("The input must be an object.");
  if (name === "find_places") return find(input, places);
  if (name === "show_route") return route(input, places);
  return refuse(`There is no tool called ${name}.`);
}
