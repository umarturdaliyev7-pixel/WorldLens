"use client";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Flag } from "@/components/ui/Flag";
import { Icon } from "@/components/ui/icons";
import { PlacePhoto } from "@/components/ui/PlacePhoto";
import { ReportButton } from "@/components/ui/ReportButton";
import { Link } from "@/i18n/navigation";
import { formatCoordinates } from "@/lib/coordinates";
import { loadAbout, loadRates, type About as AboutText } from "@/lib/geo-client";
import { panoramaHref } from "@/lib/panorama";
import { exploreHref, selectionKey } from "@/lib/search";
import { currency, savedPlaces, toggleSaved } from "@/lib/store";
import { hasSupabase } from "@/lib/supabase/config";
import type { City, Country, GeoData, Place, Selection, WikiRef } from "@/lib/types";
import { visitHref } from "@/lib/visits";

// Loaded when it is opened: most visits never need it.
const Reviews = dynamic(() => import("./Reviews").then((m) => m.Reviews), { ssr: false });
const AddTo = dynamic(() => import("@/components/lists/AddTo").then((m) => m.AddTo), { ssr: false });

/** Result of an async load, tagged with the key it belongs to so stale answers are never shown. */
function useLoaded<T>(key: string | null, load: () => Promise<T>): { data?: T; failed?: boolean } {
  const [state, setState] = useState<{ key: string; data?: T; failed?: boolean } | null>(null);
  useEffect(() => {
    if (key === null) return;
    let live = true;
    load().then(
      (data) => live && setState({ key, data }),
      () => live && setState({ key, failed: true }),
    );
    return () => {
      live = false;
    };
    // load is derived from key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state : {};
}

function About({ wiki }: { wiki: WikiRef | null }) {
  const t = useTranslations("panel");
  const { data, failed } = useLoaded<AboutText | null>(wiki && `${wiki.lang}:${wiki.title}`, () => loadAbout(wiki!.lang, wiki!.title));
  if (!wiki || data === null) return <p className="text-sm text-muted">{t("noAbout")}</p>;
  if (failed) return <p className="text-sm text-muted">{t("aboutFailed")}</p>;
  if (!data)
    return (
      <div className="space-y-2" aria-hidden>
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-11/12" />
        <div className="skeleton h-4 w-2/3" />
      </div>
    );
  return (
    <div lang={wiki.lang} dir="auto">
      <p className="line-clamp-6 leading-relaxed">{data.text}</p>
      <a href={data.url} target="_blank" rel="noreferrer" className="link mt-1 inline-block py-1 text-sm text-primary">
        {t("read")}
      </a>
    </div>
  );
}

function Rate({ code }: { code: string }) {
  const locale = useLocale();
  const chosen = currency.use();
  const { data } = useLoaded("rates", loadRates);
  const from = data?.rates[chosen];
  const to = data?.rates[code];
  const name = new Intl.DisplayNames([locale], { type: "currency" }).of(code);
  const money = (value: number, unit: string) => new Intl.NumberFormat(locale, { style: "currency", currency: unit, currencyDisplay: "code", maximumSignificantDigits: 5 }).format(value);
  return (
    <>
      {name}
      {from && to && chosen !== code && <span className="block text-sm text-muted">{`${money(1, chosen)} = ${money(to / from, code)}`}</span>}
    </>
  );
}

function CountryDetails({ country, geo, cities, onSelect }: { country: Country; geo: GeoData; cities: City[] | null; onSelect(s: Selection): void }) {
  const t = useTranslations("panel");
  const format = useFormatter();
  const locale = useLocale();
  const own = useMemo(() => cities?.filter((c) => c.country === country.id) ?? null, [cities, country.id]);
  const capital = own?.find((c) => c.capital);
  const places = geo.places.filter((p) => p.country === country.id).slice(0, 8);
  const panoramas = geo.places.filter((p) => p.country === country.id && p.pano).length;
  const languages = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: "language", fallback: "none" });
    return country.languages.map((l) => names.of(l)).filter(Boolean);
  }, [country.languages, locale]);

  return (
    <>
      <About wiki={country.wiki} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 [&_dt]:text-sm [&_dt]:text-muted">
        {capital && (
          <div>
            <dt>{t("capital")}</dt>
            <dd>{capital.name}</dd>
          </div>
        )}
        {country.area > 0 && (
          <div>
            <dt>{t("area")}</dt>
            <dd>{format.number(country.area, { style: "unit", unit: "kilometer", maximumFractionDigits: 0 }).replace(/(km|км|كم|公里|千米)/, "$1²")}</dd>
          </div>
        )}
        {languages.length > 0 && (
          <div>
            <dt>{t("languages")}</dt>
            <dd>{format.list(languages.slice(0, 4) as string[])}</dd>
          </div>
        )}
        {country.currency && (
          <div>
            <dt>{t("currency")}</dt>
            <dd>
              <Rate code={country.currency} />
            </dd>
          </div>
        )}
      </dl>

      {own && own.length > 0 && (
        <section>
          <h3 className="font-medium">{t("cities")}</h3>
          <ul className="mt-1">
            {own.slice(0, 5).map((city) => (
              <li key={`${city.lat},${city.lng}`}>
                <button className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] cursor-pointer items-center justify-between gap-3 rounded-lg px-2 text-start hover:bg-base-300/60" onClick={() => onSelect({ kind: "city", city })}>
                  <span className="truncate">{city.name}</span>
                  <span className="text-sm text-muted tabular-nums">{format.number(city.population)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="font-medium">{t("places")}</h3>
        {panoramas > 0 && <p className="mt-0.5 text-sm text-muted">{t("panoramaCount", { count: panoramas })}</p>}
        {places.length ? (
          <ul className="mt-2 grid grid-cols-2 gap-3">
            {places.map((place) => (
              <li key={place.id} className="relative">
                <PlacePhoto photo={place.img} alt="" className="aspect-4/3 rounded-lg" pano={Boolean(place.pano)} />
                <button className="mt-1.5 line-clamp-2 cursor-pointer text-start text-sm after:absolute after:inset-0 hover:underline" onClick={() => onSelect({ kind: "place", place })}>
                  {place.name}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">{t("noPlaces")}</p>
        )}
      </section>
    </>
  );
}

interface Props {
  selection: Selection;
  geo: GeoData;
  cities: City[] | null;
  /** Show a link to the full explore page (used on the home page) */
  globeLink?: boolean;
  /** Offer the assistant */
  assistant?: boolean;
  onSelect(s: Selection): void;
  onClose(): void;
}

export function DetailsPanel({ selection: s, geo, cities, globeLink, assistant, onSelect, onClose }: Props) {
  const t = useTranslations("panel");
  const tc = useTranslations("categories");
  const format = useFormatter();
  const tl = useTranslations("lists");
  const tr = useTranslations("report");
  const ta = useTranslations("assistant");
  const saved = savedPlaces.use();
  const [adding, setAdding] = useState<Place | null>(null);
  const at = s.kind === "country" ? s.country : s.kind === "place" ? s.place : s.kind === "city" ? s.city : s;
  const parent = s.kind === "place" ? geo.countries.find((c) => c.id === s.place.country) : s.kind === "city" ? geo.countries.find((c) => c.id === s.city.country) : undefined;
  const title = s.kind === "country" ? s.country.name : s.kind === "place" ? s.place.name : s.kind === "city" ? s.city.name : t("point");
  const isSaved = s.kind === "place" && saved.includes(s.place.id);

  return (
    <section key={selectionKey(s)} aria-label={title} className="flex max-h-full flex-col overflow-hidden rounded-box border border-base-300 bg-base-200/95">
      <header className="flex items-start gap-3 border-b border-base-300 p-4">
        {s.kind === "country" && <Flag code={s.country.id} className="mt-1 w-10" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-xl leading-snug font-medium" aria-live="polite">
            {title}
          </h2>
          {parent && (
            <button className="mt-1 inline-flex cursor-pointer items-center gap-2 py-1 text-sm text-muted hover:text-base-content hover:underline" onClick={() => onSelect({ kind: "country", country: parent })}>
              <Flag code={parent.id} className="w-5" />
              {parent.name}
            </button>
          )}
        </div>
        <button className="btn btn-ghost btn-circle btn-sm size-10" aria-label={t("close")} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-4">
        {s.kind === "country" && <CountryDetails country={s.country} geo={geo} cities={cities} onSelect={onSelect} />}
        {s.kind === "place" && (
          <>
            <PlacePhoto photo={s.place.img} alt={s.place.name} className="aspect-4/3 rounded-lg" eager />
            <p className="flex flex-wrap gap-2">
              <span className="badge badge-neutral">{tc(s.place.category)}</span>
              {s.place.unesco && <span className="badge badge-neutral">{t("unesco")}</span>}
            </p>
            {s.place.about ? (
              <p className="leading-relaxed whitespace-pre-line" dir="auto">
                {s.place.about}
              </p>
            ) : (
              <About wiki={s.place.wiki} />
            )}
          </>
        )}
        {s.kind === "city" && s.city.population > 0 && (
          <dl>
            <dt className="text-sm text-muted">{t("population")}</dt>
            <dd>{format.number(s.city.population)}</dd>
          </dl>
        )}
        <dl className="space-y-3 [&_dt]:text-sm [&_dt]:text-muted">
          {s.kind !== "country" && (
            <div>
              <dt>{t("coordinates")}</dt>
              <dd className="tabular-nums" dir="ltr">
                {formatCoordinates(at.lat, at.lng)}
              </dd>
            </div>
          )}
        </dl>
        {assistant && (s.kind === "place" || s.kind === "country") && (
          <Link href={`/assistant?about=${s.kind === "place" ? s.place.id : s.country.id}`} className="btn btn-outline h-11 border-base-300 font-normal">
            <Icon name="chat" className="size-4" />
            {ta("openFrom")}
          </Link>
        )}
        {s.kind === "place" && hasSupabase && (
          <>
            <Reviews place={s.place} />
            <ReportButton type="destination" target={s.place.id} name={s.place.name} label={tr("place")} />
          </>
        )}
      </div>
      {(globeLink || hasSupabase || s.kind !== "country") && (
        <footer className="flex flex-wrap gap-2 border-t border-base-300 p-3 whitespace-nowrap">
          {globeLink && (
            <Link href={exploreHref(s)} className="btn btn-primary flex-1 font-medium">
              {t("openGlobe")}
            </Link>
          )}
          {s.kind !== "country" && (
            <Link href={panoramaHref(at, s.kind === "place" ? s.place.id : undefined)} className={`btn flex-1 font-medium ${globeLink ? "btn-outline border-base-300" : "btn-primary"}`}>
              <Icon name="panorama" className="size-4" />
              {t("panorama")}
            </Link>
          )}
          {s.kind === "place" && (
            <button className="btn btn-outline flex-1 border-base-300 font-normal" aria-pressed={isSaved} onClick={() => toggleSaved(s.place.id)}>
              <Icon name="bookmark" filled={isSaved} className="size-4" />
              {isSaved ? t("saved") : t("save")}
            </button>
          )}
          {s.kind === "place" && (
            <button className="btn btn-outline flex-1 border-base-300 font-normal" onClick={() => setAdding(s.place)}>
              <Icon name="plus" className="size-4" />
              {tl("addTo")}
            </button>
          )}
          {hasSupabase && (
            <Link href={visitHref(s)} className="btn btn-outline flex-1 border-base-300 font-normal">
              <Icon name="pin" className="size-4" />
              {t("been")}
            </Link>
          )}
        </footer>
      )}
      {adding && <AddTo place={adding} onClose={() => setAdding(null)} />}
    </section>
  );
}
