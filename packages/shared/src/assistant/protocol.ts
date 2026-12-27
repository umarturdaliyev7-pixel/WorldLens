/** A proposed plan: ids of places for day 1, day 2 and so on */
export interface Route {
  title: string;
  days: string[][];
}

/** What the website and the app send to /api/assistant and what comes back, one JSON object per line. */
export interface Turn {
  role: "user" | "assistant";
  text: string;
}
export type AssistantEvent =
  | { type: "text"; text: string }
  /** It is looking places up */
  | { type: "search" }
  | { type: "route"; route: Route }
  /** left: questions that remain today */
  | { type: "end"; state: "done" | "cut" | "refused" | "failed"; left: number };
export type Emit = (event: AssistantEvent) => void;

export const MOST_LETTERS = 1000;
const TURNS = 12;
const ANSWER_LETTERS = 8000;

/** The conversation as it goes to the assistant, or null when it makes no sense. Older messages are left out. */
export function readTurns(input: unknown): Turn[] | null {
  if (!Array.isArray(input) || !input.length || input.length > 200) return null;
  const turns: Turn[] = [];
  for (const t of input.slice(-TURNS) as Partial<Turn>[]) {
    if ((t?.role !== "user" && t?.role !== "assistant") || typeof t.text !== "string") return null;
    const text = t.text.trim().slice(0, t.role === "user" ? MOST_LETTERS : ANSWER_LETTERS);
    if (text) turns.push({ role: t.role, text });
  }
  const first = turns.findIndex((t) => t.role === "user");
  const kept = first < 0 ? [] : turns.slice(first);
  return kept.at(-1)?.role === "user" ? kept : null;
}

/** Splits what has arrived into whole lines and the rest. */
export function readLines(buffer: string): [AssistantEvent[], string] {
  const lines = buffer.split("\n");
  const rest = lines.pop()!;
  return [lines.filter(Boolean).map((l) => JSON.parse(l) as AssistantEvent), rest];
}
