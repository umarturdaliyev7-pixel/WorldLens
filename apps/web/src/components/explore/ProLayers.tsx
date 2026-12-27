"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { Overlay } from "@/components/globe/engine";
import { Icon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";

const KINDS = ["day", "snow", "rain", "sea"] as const;
type Kind = (typeof KINDS)[number];
interface Answer {
  first: string;
  last: string;
  layers: Record<Kind, { url: string; maxLevel: number }>;
}

/** Panel with the extra layers of PRO. The server decides who gets them. */
export function ProLayers({ onChange, onClose }: { onChange(overlay: Overlay | null): void; onClose(): void }) {
  const t = useTranslations("proLayers");
  const th = useTranslations("home");
  const tp = useTranslations("panel");
  const [answer, setAnswer] = useState<Answer | "locked" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<Kind | null>(null);
  const [date, setDate] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/pro/layers").then(
      async (res) => {
        const next = res.ok ? ((await res.json()) as Answer) : res.status === 403 ? "locked" : "failed";
        if (!live) return;
        setAnswer(next);
        if (typeof next === "object") setDate((d) => d || next.last);
      },
      () => live && setAnswer("failed"),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  const show = (kind: Kind | null, date: string) => {
    setKind(kind);
    setDate(date);
    if (typeof answer !== "object" || !answer) return;
    if (kind && !(date >= answer.first && date <= answer.last)) return; // half-typed dates
    onChange(kind && { url: answer.layers[kind].url.replace("{date}", date), maxLevel: answer.layers[kind].maxLevel, solid: kind === "day" });
  };

  return (
    <section aria-label={t("title")} className="w-72 max-w-full rounded-box border border-base-300 bg-base-200/95 p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="pt-1.5 font-medium">{t("title")}</h2>
        <button className="btn btn-ghost btn-circle btn-sm -me-1 size-10" aria-label={tp("close")} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {answer === null && <div className="skeleton mt-3 h-44 w-full" aria-hidden />}
      {answer === "failed" && (
        <>
          <p className="mt-2 text-sm" role="alert">
            {t("failed")}
          </p>
          <button className="btn mt-4 h-11 border-base-300 bg-transparent font-normal" onClick={() => (setAnswer(null), setAttempt(attempt + 1))}>
            {t("retry")}
          </button>
        </>
      )}
      {answer === "locked" && (
        <>
          <p className="mt-2 text-sm leading-relaxed">{t("locked")}</p>
          <Link href="/pro" className="btn btn-primary mt-4 h-11 font-medium">
            {th("proCta")}
          </Link>
        </>
      )}
      {answer && typeof answer === "object" && (
        <>
          <fieldset className="mt-1">
            <legend className="sr-only">{t("title")}</legend>
            {[null, ...KINDS].map((k) => (
              <label key={k ?? "none"} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input type="radio" name="pro-layer" className="radio radio-primary radio-sm" checked={kind === k} onChange={() => show(k, date)} />
                {t(k ?? "none")}
              </label>
            ))}
          </fieldset>
          <label className="mt-2 block text-sm">
            {t("date")}
            <input type="date" className="input mt-1 h-11 w-full border-base-300 bg-base-100" min={answer.first} max={answer.last} value={date} onChange={(e) => show(kind, e.target.value)} />
          </label>
          <p className="mt-2 text-xs leading-relaxed text-muted">{t("note")}</p>
        </>
      )}
    </section>
  );
}
