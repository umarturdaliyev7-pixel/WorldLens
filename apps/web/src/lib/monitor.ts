import { after } from "next/server";
import { hasSecret, secretRpc } from "./supabase/secret";

/** Counts calls to outside services and errors, and adds them to the database now and then. Shown in the admin panel. */
interface Usage {
  calls: number;
  failures: number;
  ms: number;
  units_in: number;
  units_out: number;
  error: string | null;
}
interface Problem {
  key: string;
  source: Source;
  message: string;
  path: string;
  count: number;
}
export type Source = "server" | "browser" | "mobile";
export type Service = "polar" | "geoapify" | "rates" | "ai" | "push";

const EVERY = 15000;
const usage = new Map<Service, Usage>();
const problems = new Map<string, Problem>();
let sentAt = 0;

/** Addresses, keys and long numbers can belong to a person, so they are taken out before anything is kept. */
export const clean = (text: string, most: number) =>
  text
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]")
    .replace(/[\w-]{24,}(\.[\w-]+)*/g, "[key]")
    .replace(/([?&][\w-]+=)[^&\s"']+/g, "$1…")
    .replace(/\d{7,}/g, "[number]")
    .slice(0, most);

export async function flush() {
  if (!hasSecret || (!usage.size && !problems.size)) return;
  const p_usage = [...usage].map(([service, u]) => ({ service, ...u }));
  const p_errors = [...problems.values()];
  usage.clear();
  problems.clear();
  sentAt = Date.now();
  // Figures are not worth failing for.
  await secretRpc("record_platform", { p_usage, p_errors }).catch((e: Error) => console.warn("Figures were not stored:", e.message));
}

function flushSoon() {
  if (!hasSecret || Date.now() - sentAt < EVERY) return;
  sentAt = Date.now();
  try {
    after(flush); // once the answer has gone out
  } catch {
    void flush(); // not inside a request
  }
}

/** Runs one call to an outside service and remembers how it went. units: for example the tokens of an AI answer */
export async function track<T>(service: Service, work: () => Promise<T>, units?: (result: T) => [number, number]): Promise<T> {
  const start = Date.now();
  const now: Usage = { calls: 1, failures: 0, ms: 0, units_in: 0, units_out: 0, error: null };
  try {
    const result = await work();
    if (units) [now.units_in, now.units_out] = units(result);
    return result;
  } catch (e) {
    now.failures = 1;
    now.error = clean((e as Error).message || String(e), 300);
    throw e;
  } finally {
    now.ms = Date.now() - start;
    const u = usage.get(service);
    usage.set(service, u ? { calls: u.calls + 1, failures: u.failures + now.failures, ms: u.ms + now.ms, units_in: u.units_in + now.units_in, units_out: u.units_out + now.units_out, error: now.error ?? u.error } : now);
    flushSoon();
  }
}

export function recordError(source: Source, message: string, path = "") {
  const text = clean(message || "Unknown error", 500);
  const key = `${source}:${hash(text)}`;
  const known = problems.get(key);
  if (known) known.count++;
  else if (problems.size < 100) problems.set(key, { key, source, message: text, path: clean(path, 200), count: 1 });
  flushSoon();
}

const hash = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
