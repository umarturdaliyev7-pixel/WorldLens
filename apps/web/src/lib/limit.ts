/** Keeps one visitor from calling the same thing too often. Each running copy of the server counts by itself, which is enough against a stuck page or a simple script. */
const seen = new Map<string, { count: number; until: number }>();

export function tooOften(what: string, who: string, most: number, seconds: number, now = Date.now()): boolean {
  if (seen.size > 5000) for (const [key, s] of seen) if (s.until < now) seen.delete(key);
  const key = `${what}:${who}`;
  const s = seen.get(key);
  if (!s || s.until < now) {
    seen.set(key, { count: 1, until: now + seconds * 1000 });
    return false;
  }
  return ++s.count > most;
}

/** The visitor's address as the hosting saw it: the last hop is the one that cannot be made up. */
export const visitor = (headers: Headers) => headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
