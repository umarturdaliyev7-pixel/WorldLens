import { useCallback, useState } from "react";
import type { Overlay } from "@/gl/globe";
import { askSite } from "./supabase";

export const KINDS = ["day", "snow", "rain", "sea"] as const;
export type Kind = (typeof KINDS)[number];
interface Answer {
  first: string;
  last: string;
  layers: Record<Kind, { url: string; maxLevel: number }>;
}
export interface ProLayers {
  answer: Answer | "locked" | "failed" | null;
  kind: Kind | null;
  date: string;
  overlay: Overlay | null;
  load(): void;
  show(kind: Kind | null, date: string): void;
}

/** The extra layers of PRO. The server decides who gets them. */
export function useProLayers(): ProLayers {
  const [answer, setAnswer] = useState<ProLayers["answer"]>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [date, setDate] = useState("");
  const [overlay, setOverlay] = useState<Overlay | null>(null);

  const load = useCallback(() => {
    setAnswer(null);
    askSite("/api/pro/layers", { signal: AbortSignal.timeout(15000) }).then(
      async (res) => {
        const next = res.ok ? ((await res.json()) as Answer) : res.status === 403 ? "locked" : "failed";
        setAnswer(next);
        if (typeof next === "object") setDate((d) => d || next.last);
        else {
          setKind(null);
          setOverlay(null);
        }
      },
      () => setAnswer("failed"),
    );
  }, []);
  const show = (next: Kind | null, day: string) => {
    if (!answer || typeof answer !== "object") return;
    setKind(next);
    setDate(day);
    setOverlay(next && { url: answer.layers[next].url.replace("{date}", day), maxLevel: answer.layers[next].maxLevel, solid: next === "day" });
  };
  return { answer, kind, date, overlay, load, show };
}
