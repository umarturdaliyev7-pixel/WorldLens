"use client";
import { useEffect, useState } from "react";
import type { Leg, Mode } from "@/lib/roads";

const known = new Map<string, Leg | null>();
const AT_ONCE = 20;

/** Roads between the stops of a plan, asked from the server a few at a time and kept while the page is open. */
export function useRoads(stops: string[]) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [failed, setFailed] = useState(false);
  const [, update] = useState(0);
  const pairs = mode ? stops.slice(1).map((to, i) => [stops[i], to]) : [];
  const key = (p: string[]) => `${mode}:${p.join(">")}`;
  // The same place twice in a row is no way at all.
  const legs = pairs.map((p) => (p[0] === p[1] ? null : known.get(key(p))));
  const missing = [...new Map(pairs.filter((p) => p[0] !== p[1] && !known.has(key(p))).map((p) => [key(p), p])).values()].slice(0, AT_ONCE);
  const wanted = missing.map(key).join();

  useEffect(() => {
    if (!wanted || failed) return;
    const stop = new AbortController();
    // Waits a moment, so moving a place through the list does not ask for every position on the way.
    const timer = setTimeout(async () => {
      try {
        const asked = wanted.split(",");
        const res = await fetch("/api/pro/roads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, pairs: asked.map((k) => k.slice(k.indexOf(":") + 1).split(">")) }), signal: stop.signal });
        if (!res.ok) throw new Error(String(res.status));
        const { legs } = (await res.json()) as { legs: (Leg | null)[] };
        asked.forEach((k, i) => known.set(k, legs[i]));
        update((n) => n + 1);
      } catch {
        if (!stop.signal.aborted) setFailed(true);
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [wanted, mode, failed]);

  return {
    mode,
    legs,
    failed,
    loading: Boolean(wanted) && !failed,
    choose(next: Mode | null) {
      setFailed(false);
      setMode(next);
    },
  };
}
export type Roads = ReturnType<typeof useRoads>;
