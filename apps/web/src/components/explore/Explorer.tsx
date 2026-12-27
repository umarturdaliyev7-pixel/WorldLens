"use client";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapLayer } from "@/components/globe/engine";
import { Globe, type GlobeHandle } from "@/components/globe/Globe";
import { SearchBox } from "@/components/search/SearchBox";
import { parseCoordinates } from "@/lib/coordinates";
import { exploreHref, selectionKey } from "@/lib/search";
import { addRecent } from "@/lib/store";
import type { City, Country, GeoData, Place, Selection } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";
import { useVisits } from "@/lib/visits";
import { DetailsPanel } from "./DetailsPanel";
import { ControlButton, GlobeControls } from "./GlobeControls";
import { ProLayers } from "./ProLayers";

const LAYERS: MapLayer[] = ["satellite", "daynight", "night"];
const NO_PLACES: Place[] = [];

const countryHeight = (c: Country) => Math.min(9e6, Math.max(2.5e5, Math.sqrt(c.area) * 3300));

function fromParams(params: URLSearchParams, geo: GeoData | null, cities: City[] | null): Selection | null {
  if (!geo) return null;
  const country = geo.countries.find((c) => c.id === params.get("country"));
  if (country) return { kind: "country", country };
  const place = geo.places.find((p) => p.id === params.get("place"));
  if (place) return { kind: "place", place };
  const point = parseCoordinates(params.get("at") ?? "");
  if (!point) return null;
  const city = cities?.find((c) => c.lat === point.lat && c.lng === point.lng);
  return city ? { kind: "city", city } : { kind: "point", ...point };
}

/** The address bar is the source of truth for the selection, so every view can be shared as a link. */
export function Explorer({ assistant }: { assistant: boolean }) {
  const t = useTranslations("globe");
  const tl = useTranslations("proLayers");
  const params = useSearchParams();
  const { geo, cities } = useGeo();
  const { visits } = useVisits();
  const globe = useRef<GlobeHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const stay = useRef(false);
  const [layer, setLayer] = useState<MapLayer>("satellite");
  const [flat, setFlat] = useState(false);
  const [full, setFull] = useState(false);
  const [extra, setExtra] = useState<"never" | "open" | "closed">("never");

  const selection = useMemo(() => fromParams(params, geo, cities), [params, geo, cities]);
  const key = selection ? selectionKey(selection).replace(/^[tx]:/, "@") : null;
  const selectionRef = useRef(selection);
  useEffect(() => {
    selectionRef.current = selection;
  });

  const select = useCallback((s: Selection | null, keepCamera = false) => {
    stay.current = keepCamera;
    const query = s ? exploreHref(s).split("?")[1] : "";
    window.history.pushState(null, "", `${window.location.pathname}${query && `?${query}`}`);
  }, []);

  useEffect(() => {
    const s = selectionRef.current;
    const g = globe.current;
    if (!g) return;
    const move = !stay.current;
    stay.current = false;
    if (!s) {
      g.selectCountry(null);
      g.setPin(null);
      return;
    }
    if (s.kind === "country") {
      g.selectCountry(s.country.n3);
      g.setPin(null);
      if (move) g.flyTo(s.country.lat, s.country.lng, countryHeight(s.country));
      addRecent(`c:${s.country.id}`);
      return;
    }
    const at = s.kind === "place" ? s.place : s.kind === "city" ? s.city : s;
    g.selectCountry(null);
    g.setPin(at);
    if (move) g.flyTo(at.lat, at.lng, s.kind === "city" ? 30000 : s.kind === "place" ? 9000 : 60000);
    if (s.kind === "place") addRecent(`p:${s.place.id}`);
  }, [key]);

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  return (
    <div ref={root} data-theme="night-sky" className="relative h-dvh min-h-[30rem] overflow-hidden text-base-content bg-[radial-gradient(ellipse_at_center,#0c1f42,#040a1a_75%)]">
      <h1 className="sr-only">{t("label")}</h1>
      <Globe
        ref={globe}
        layer={layer}
        places={geo?.places ?? NO_PLACES}
        cities={cities ?? undefined}
        visits={visits ?? undefined}
        className="absolute inset-0"
        onPickPlace={(id) => {
          const place = geo?.places.find((p) => p.id === id);
          if (place) select({ kind: "place", place });
        }}
        onPickCity={(city) => select({ kind: "city", city })}
        onPickSurface={({ n3, lat, lng }) => {
          const country = geo?.countries.find((c) => c.n3 === n3);
          const current = selectionRef.current;
          // First click opens the country; a second click inside it picks the exact point.
          if (country && !(current?.kind === "country" && current.country.id === country.id)) select({ kind: "country", country });
          else select({ kind: "point", lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) }, true);
        }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-linear-to-b from-[#050b1c]/85 to-transparent" />
      <div className="pointer-events-none absolute inset-0 flex flex-col gap-3 px-4 pt-20 pb-4 sm:px-6 lg:px-8">
        <SearchBox onSelect={(s) => select(s)} className="pointer-events-auto z-10 w-full sm:w-96" />
        {selection && geo && (
          <div className="pointer-events-auto absolute inset-x-4 bottom-4 max-h-[48dvh] sm:static sm:inset-auto sm:min-h-0 sm:max-h-none sm:w-96 sm:flex-1 sm:pb-10 [&>section]:max-h-[48dvh] sm:[&>section]:max-h-full">
            <DetailsPanel selection={selection} geo={geo} cities={cities} assistant={assistant} onSelect={(s) => select(s)} onClose={() => select(null)} />
          </div>
        )}
      </div>

      <div className="pointer-events-none absolute end-4 top-36 sm:end-6 sm:top-1/2 sm:-translate-y-1/2 lg:end-8">
        <GlobeControls onZoom={(f) => globe.current?.zoom(f)} onHome={() => globe.current?.home()}>
          <ControlButton
            icon={flat ? "globe" : "map"}
            label={flat ? t("view3d") : t("view2d")}
            onClick={() => {
              globe.current?.set2D(!flat);
              setFlat(!flat);
            }}
          />
          <ControlButton icon="layers" label={tl("title")} onClick={() => setExtra(extra === "open" ? "closed" : "open")} />
          <ControlButton icon={full ? "collapse" : "expand"} label={full ? t("exitFullscreen") : t("fullscreen")} onClick={() => (full ? document.exitFullscreen() : root.current?.requestFullscreen?.())} />
        </GlobeControls>
      </div>

      {extra !== "never" && (
        // Stays mounted when closed, so the chosen layer is still chosen when it opens again.
        <div className={`absolute end-18 top-36 z-10 max-w-[calc(100%-6rem)] sm:end-22 sm:top-1/2 sm:-translate-y-1/2 lg:end-24 ${extra === "closed" ? "hidden" : ""}`}>
          <ProLayers onChange={(overlay) => globe.current?.setOverlay(overlay)} onClose={() => setExtra("closed")} />
        </div>
      )}

      <div className={`absolute start-1/2 bottom-4 -translate-x-1/2 rtl:translate-x-1/2 ${selection ? "hidden sm:block" : ""}`}>
        <fieldset className="join rounded-full border border-base-300 bg-base-200/90 p-1">
          <legend className="sr-only">{t("layers")}</legend>
          {LAYERS.map((l) => (
            <label key={l} className="flex min-h-10 cursor-pointer items-center rounded-full px-4 text-center text-sm whitespace-nowrap has-checked:bg-primary has-checked:text-primary-content has-focus-visible:outline-2 has-focus-visible:outline-primary max-sm:px-3 max-sm:text-xs">
              <input type="radio" name="layer" className="sr-only" checked={layer === l} onChange={() => setLayer(l)} />
              {t(l)}
            </label>
          ))}
        </fieldset>
      </div>
      <p className="pointer-events-none absolute end-0 bottom-0 hidden rounded-ss-md bg-[#050b1c]/75 px-2 py-0.5 text-[11px] text-white sm:block" dir="ltr">
        <span className="pointer-events-auto">
          NASA GIBS, <a className="hover:underline" href="https://s2maps.eu" target="_blank" rel="noreferrer">Sentinel-2 cloudless by EOX</a>, Natural Earth
        </span>
      </p>
    </div>
  );
}
