"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CATEGORIES, type Category, type Place } from "@/lib/types";
import { recent } from "@/lib/store";
import { useGeo } from "@/lib/use-geo";
import { PlaceCard } from "./PlaceCard";

/** Places like the last ones opened: same category first, then same country. */
function similar(keys: string[], places: Place[]): Place[] {
  const seen = new Set(keys);
  const opened = keys.flatMap((k) => places.filter((p) => k === `p:${p.id}`));
  const countries = new Set([...opened.map((p) => p.country), ...keys.filter((k) => k.startsWith("c:")).map((k) => k.slice(2))]);
  const categories = new Set(opened.map((p) => p.category));
  return places
    .filter((p) => !seen.has(`p:${p.id}`))
    .map((p) => ({ p, score: (categories.has(p.category) ? 1 : 0) + (countries.has(p.country) ? 2 : 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.views - a.p.views)
    .slice(0, 4)
    .map((x) => x.p);
}

export function Recommended({ starters }: { starters: Record<Category, Place[]> }) {
  const t = useTranslations("home");
  const tc = useTranslations("categories");
  const keys = recent.use();
  const { geo } = useGeo(keys.length > 0);
  const [chosen, setChosen] = useState<Category | null>(null);
  const based = geo && !chosen ? similar(keys, geo.places) : [];
  const personal = based.length === 4;
  const category = chosen ?? (personal ? null : "nature");
  const shown = personal ? based : starters[category ?? "nature"];

  return (
    <>
      <p className="mt-2 text-muted">{personal ? t("recBased") : t("recDefault")}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button key={c} className={`btn font-normal ${category === c ? "btn-primary" : "border-base-300 bg-transparent"}`} aria-pressed={category === c} onClick={() => setChosen(c === chosen ? null : c)}>
            {tc(c)}
          </button>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-4 lg:gap-x-6">
        {shown.map((p) => (
          <PlaceCard key={p.id} place={p} />
        ))}
      </div>
    </>
  );
}
