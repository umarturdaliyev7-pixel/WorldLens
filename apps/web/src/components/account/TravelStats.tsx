"use client";
import { useFormatter, useTranslations } from "next-intl";
import type { List } from "@/lib/lists";
import { pathLength } from "@/lib/route";
import { savedPlaces } from "@/lib/store";
import { REGIONS } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";

/** PRO: what somebody's saved places and plans add up to. The page asks the database for the rights before it shows this. */
export function TravelStats({ lists }: { lists: List[] }) {
  const t = useTranslations("account.stats");
  const tr = useTranslations("regions");
  const format = useFormatter();
  const { geo } = useGeo();
  const saved = savedPlaces.use();
  if (!geo) return <div className="skeleton mt-4 h-28 w-full" aria-hidden />;

  const places = new Map(geo.places.map((p) => [p.id, p]));
  const trips = lists.filter((l) => l.kind === "trip");
  const planned = trips.map((l) => l.items.flatMap((i) => places.get(i.place) ?? []));
  const all = new Map([...saved.flatMap((id) => places.get(id) ?? []), ...lists.flatMap((l) => l.items.flatMap((i) => places.get(i.place) ?? []))].map((p) => [p.id, p]));
  if (!all.size) return <p className="mt-4 text-muted">{t("empty")}</p>;

  const regionOf = new Map(geo.countries.map((c) => [c.id, c.region]));
  const regions = REGIONS.map((r) => [r, [...all.values()].filter((p) => regionOf.get(p.country) === r).length] as const)
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1]);
  const figures = [
    ["saved", format.number(saved.length)],
    ["planned", format.number(new Set(planned.flat().map((p) => p.id)).size)],
    ["countries", format.number(new Set([...all.values()].map((p) => p.country)).size)],
    ["days", format.number(trips.reduce((sum, l) => sum + (l.days ?? 1), 0))],
    ["distance", format.number(planned.reduce((sum, p) => sum + pathLength(p), 0), { style: "unit", unit: "kilometer", maximumFractionDigits: 0 })],
  ] as const;
  return (
    <>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        {figures.map(([key, value]) => (
          <div key={key} className="flex flex-col-reverse justify-end">
            <dt className="text-sm text-muted">{t(key)}</dt>
            <dd className="text-2xl font-light tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-7 font-medium">{t("regions")}</h3>
      <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
        {regions.map(([r, n]) => (
          <li key={r}>
            {tr(r)} <span className="text-muted tabular-nums">{format.number(n)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
