"use client";
import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";
import { Flag } from "@/components/ui/Flag";
import { Icon } from "@/components/ui/icons";
import { formatCoordinates } from "@/lib/coordinates";
import { search, selectionKey } from "@/lib/search";
import type { Place, Selection } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";
import { useTyped } from "@/lib/use-typed";

interface Props {
  onSelect(s: Selection): void;
  openUp?: boolean;
  className?: string;
  /** What the field is for, when it is not the main search */
  label?: string;
  /** Search only for places, with this label, and offer these before anything is typed */
  places?: { label: string; suggest: Place[] };
}

export function SearchBox({ onSelect, openUp, label, places, className = "" }: Props) {
  const t = useTranslations("search");
  const { geo, cities, failed, load } = useGeo(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();
  const start = () => {
    load();
    setOpen(true);
  };
  const field = useTyped<HTMLInputElement>(query, (typed) => {
    setQuery(typed);
    start();
  });

  const results = useMemo<Selection[]>(() => {
    if (!query.trim()) return places?.suggest.map((place) => ({ kind: "place", place })) ?? [];
    if (!geo) return [];
    return places ? search(query, { places: geo.places, countries: [] }, []).filter((s) => s.kind === "place") : search(query, geo, cities ?? []);
  }, [query, geo, cities, places]);
  const countryName = (code: string) => geo?.countries.find((c) => c.id === code)?.name;
  const expanded = open && (query.trim().length > 0 || results.length > 0);

  const choose = (s: Selection | undefined) => {
    if (!s) return;
    setOpen(false);
    setQuery("");
    onSelect(s);
  };

  const row = (s: Selection) => {
    switch (s.kind) {
      case "country":
        return { icon: <Flag code={s.country.id} />, title: s.country.name, note: t("country") };
      case "place":
        return { icon: <Icon name="pin" className="size-5 text-primary" />, title: s.place.name, note: `${t("place")}, ${s.place.countryName}` };
      case "city":
        return { icon: <Icon name="map" className="size-5 text-secondary" />, title: s.city.name, note: [t("city"), countryName(s.city.country)].filter(Boolean).join(", ") };
      case "point":
        return { icon: <Icon name="globe" className="size-5" />, title: formatCoordinates(s.lat, s.lng), note: t("coordinates") };
    }
  };

  return (
    <div
      className={`relative ${className}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label className="input h-12 w-full border-base-300 bg-base-100/85 px-4 text-base focus-within:border-primary focus-within:outline-primary">
        <Icon name="search" className="size-5 text-muted" />
        <input
          ref={field}
          type="text"
          role="combobox"
          aria-label={places?.label ?? label ?? t("label")}
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={expanded && results.length ? `${id}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={places?.label ?? t("placeholder")}
          value={query}
          onFocus={start}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            start(); // also loads the list if the field had the focus before the page came alive
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (results.length) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(results[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
        />
      </label>
      {expanded && (
        <div className={`absolute inset-x-0 z-50 ${openUp ? "bottom-full mb-2" : "top-full mt-2"} max-h-[min(26rem,55dvh)] overflow-y-auto rounded-box border border-base-300 bg-base-200 p-1.5 shadow-2xl shadow-black/40`}>
          <ul id={`${id}-list`} role="listbox" aria-label={places?.label ?? label ?? t("label")}>
            {results.map((s, i) => {
              const { icon, title, note } = row(s);
              return (
                <li
                  key={selectionKey(s)}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === active ? "bg-base-300" : ""}`}
                  onPointerMove={() => setActive(i)}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(s)}
                >
                  <span className="grid w-6 place-items-center">{icon}</span>
                  <span className="min-w-0">
                    <span className="block truncate">{title}</span>
                    <span className="block truncate text-sm text-muted">{note}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {!results.length && (
            <p className="px-3 py-3 text-sm text-muted" role="status">
              {failed ? t("failed") : geo ? t("empty", { query: query.trim() }) : t("loading")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
