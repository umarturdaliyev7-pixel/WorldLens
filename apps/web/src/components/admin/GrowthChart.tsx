"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

const H = 160;
const TOP = 12;

/** A clean number at or above the largest value, for the top of the axis */
const roof = (max: number) => {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  return ([1, 2, 4, 5, 10].find((m) => m * step >= max) ?? 10) * step;
};

/** New members for each of the last thirty days. */
export function GrowthChart({ days }: { days: { day: string; count: number }[] }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const [at, setAt] = useState<number | null>(null);
  const top = roof(Math.max(...days.map((d) => d.count)));
  const date = (day: string) => format.dateTime(new Date(`${day}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const total = days.reduce((n, d) => n + d.count, 0);
  const slot = 100 / days.length;

  return (
    <figure className="mt-4">
      <div className="relative ps-10" dir="ltr" onPointerLeave={() => setAt(null)}>
        {[top, top / 2, 0].map((v) => (
          <div key={v} className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-2" style={{ top: TOP + (1 - v / top) * H }}>
            <span className="w-8 text-end text-xs text-muted tabular-nums">{format.number(v)}</span>
            <span className="h-px flex-1 bg-base-300" />
          </div>
        ))}
        <div className="relative flex items-end" style={{ height: H + TOP }} role="img" aria-label={t("stats.growthTotal", { count: total })}>
          {days.map((d, i) => (
            <div key={d.day} className="flex h-full flex-1 items-end justify-center" onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
              <span className={`w-[calc(100%-2px)] max-w-6 rounded-t ${at === null || at === i ? "" : "opacity-50"}`} style={{ height: (d.count / top) * H, background: "var(--chart)" }} />
            </div>
          ))}
          {at !== null && (
            <div className="pointer-events-none absolute top-0 z-10 rounded-lg border border-base-300 bg-base-200 px-3 py-1.5 text-sm whitespace-nowrap" style={{ left: `${(at + 0.5) * slot}%`, transform: `translateX(${at < 5 ? "0" : at > days.length - 6 ? "-100%" : "-50%"})` }}>
              <span className="font-medium tabular-nums">{format.number(days[at].count)}</span> <span className="text-muted">{date(days[at].day)}</span>
            </div>
          )}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted">
          {[0, Math.floor((days.length - 1) / 2), days.length - 1].map((i) => (
            <span key={i}>{date(days[i].day)}</span>
          ))}
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-muted">{t("stats.growthTotal", { count: total })}</figcaption>
      <details className="mt-1 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted hover:text-base-content">{t("stats.table")}</summary>
        <table className="mt-1">
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <th scope="row" className="pe-6 text-start font-normal text-muted">
                  {date(d.day)}
                </th>
                <td className="text-end tabular-nums">{format.number(d.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
