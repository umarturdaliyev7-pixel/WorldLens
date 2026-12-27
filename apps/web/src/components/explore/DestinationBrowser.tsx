"use client";
import { useLocale, useTranslations } from "next-intl";
import { useDeferredValue, useMemo, useState } from "react";
import { PlaceCard } from "@/components/home/PlaceCard";
import { pathLength } from "@/lib/route";
import { matchRank, normalize } from "@/lib/search";
import { CATEGORIES, REGIONS, type Place } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";
import { useTyped } from "@/lib/use-typed";

const PAGE = 24;
const SORTS = ["Popular", "Rating", "Name"] as const;
/** A place this many kilometres from a city belongs to its search results */
const NEAR_CITY = 40;

export function DestinationBrowser({ first, total }: { first: Place[]; total: number }) {
  const t = useTranslations();
  const locale = useLocale();
  const { geo, cities } = useGeo();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("all");
  const [region, setRegion] = useState("all");
  const [pano, setPano] = useState(false);
  const [sort, setSort] = useState<string>("Popular");
  const [limit, setLimit] = useState(PAGE);
  const nameField = useTyped<HTMLInputElement>(name, setName);
  const categoryField = useTyped<HTMLSelectElement>(category, setCategory);
  const regionField = useTyped<HTMLSelectElement>(region, setRegion);
  const sortField = useTyped<HTMLSelectElement>(sort, setSort);
  const query = normalize(useDeferredValue(name));
  const filtered = query !== "" || category !== "all" || region !== "all" || pano;

  const found = useMemo(() => {
    if (!geo) return null;
    const regions = new Map(geo.countries.map((c) => [c.id, c.region as string]));
    const near = query.length > 2 ? (cities ?? []).filter((c) => [c.name, c.en].some((n) => normalize(n).startsWith(query))) : [];
    const list = geo.places.filter(
      (p) =>
        (category === "all" || p.category === category) &&
        (region === "all" || regions.get(p.country) === region) &&
        (!pano || p.pano) &&
        (!query || [p.name, p.en, p.countryName].some((n) => matchRank(n, query) !== null) || near.some((c) => Math.abs(c.lat - p.lat) < 0.5 && pathLength([c, p]) < NEAR_CITY)),
    );
    // The catalogue itself is in order of readers
    if (sort === "Rating") return list.sort((a, b) => (b.rating?.average ?? 0) - (a.rating?.average ?? 0) || (b.rating?.count ?? 0) - (a.rating?.count ?? 0));
    return sort === "Name" ? list.sort((a, b) => a.name.localeCompare(b.name, locale)) : list;
  }, [geo, cities, category, region, pano, query, sort, locale]);
  const shown = found ? found.slice(0, limit) : first;
  const count = found?.length ?? total;
  const change = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setLimit(PAGE);
  };
  const control = "h-12 w-full border-base-300 bg-base-200 focus:outline-primary";

  return (
    <>
      <form role="search" className="mt-8 grid gap-4 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr]" onSubmit={(e) => e.preventDefault()}>
        <label className="space-y-1.5 text-sm sm:max-lg:col-span-3">
          {t("list.name")}
          <input ref={nameField} type="search" className={`input text-base ${control}`} value={name} onChange={change(setName)} />
        </label>
        <label className="space-y-1.5 text-sm">
          {t("list.category")}
          <select ref={categoryField} className={`select text-base ${control}`} value={category} onChange={change(setCategory)}>
            {["all" as const, ...CATEGORIES].map((c) => (
              <option key={c} value={c}>
                {t(`categories.${c}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          {t("list.region")}
          <select ref={regionField} className={`select text-base ${control}`} value={region} onChange={change(setRegion)}>
            {["all" as const, ...REGIONS].map((r) => (
              <option key={r} value={r}>
                {t(`regions.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          {t("list.sort")}
          <select ref={sortField} className={`select text-base ${control}`} value={sort} onChange={change(setSort)}>
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`list.sort${s}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 sm:col-span-3 lg:col-span-4">
          <input
            type="checkbox"
            className="checkbox checkbox-primary"
            checked={pano}
            onChange={(e) => {
              setPano(e.target.checked);
              setLimit(PAGE);
            }}
          />
          {t("list.panorama")}
        </label>
      </form>
      <div className="mt-6 flex min-h-11 flex-wrap items-center gap-4">
        <p role="status">{count ? t("list.results", { count }) : t("list.none")}</p>
        {filtered && (
          <button
            className="btn btn-ghost font-normal text-primary"
            onClick={() => {
              setName("");
              setCategory("all");
              setRegion("all");
              setPano(false);
              setLimit(PAGE);
            }}
          >
            {t("list.clear")}
          </button>
        )}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
        {shown.map((p) => (
          <PlaceCard key={p.id} place={p} />
        ))}
      </div>
      {found && found.length > limit && (
        <button className="btn mx-auto mt-10 flex h-12 border-base-300 bg-transparent px-8 font-normal" onClick={() => setLimit((n) => n + PAGE)}>
          {t("list.more")}
        </button>
      )}
    </>
  );
}
