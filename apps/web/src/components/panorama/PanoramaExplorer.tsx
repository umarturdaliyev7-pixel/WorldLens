"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ControlButton } from "@/components/explore/GlobeControls";
import { PlaceCard } from "@/components/home/PlaceCard";
import { SearchBox } from "@/components/search/SearchBox";
import { Icon } from "@/components/ui/icons";
import { PlacePhoto } from "@/components/ui/PlacePhoto";
import { Link, useRouter } from "@/i18n/navigation";
import { formatCoordinates, parseCoordinates, type LatLng } from "@/lib/coordinates";
import { findPanoramas, panoramaHref, panoramaKey, parsePanoramaKey, provider, type Found } from "@/lib/panorama";
import { bearing } from "@/lib/panorama/geo";
import type { Panorama } from "@/lib/panorama/types";
import type { Place, Selection } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";
import { PanoramaViewer, type ViewerHandle } from "./PanoramaViewer";
import { SatelliteStill } from "./SatelliteStill";

type Target = LatLng & { key: string; place: Place | null };

/** Metres or kilometres, rounded the way a person would say it. */
function useDistance() {
  const format = useFormatter();
  return (metres: number) =>
    metres < 995
      ? format.number(Math.max(5, Math.round(metres / 5) * 5), { style: "unit", unit: "meter" })
      : format.number(metres / 1000, { style: "unit", unit: "kilometer", maximumFractionDigits: 1 });
}

function NearbyList({ items, current, onOpen }: { items: Panorama[]; current: string | null; onOpen(p: Panorama): void }) {
  const t = useTranslations("panorama");
  const distance = useDistance();
  return (
    <ul className="flex gap-2 overflow-x-auto p-1 [scrollbar-width:thin]">
      {items.map((p) => (
        <li key={panoramaKey(p)} className="shrink-0">
          <button
            className="relative block h-16 w-28 cursor-pointer overflow-hidden rounded-lg border border-base-300 bg-base-200 hover:border-primary aria-[current=true]:border-primary"
            aria-current={panoramaKey(p) === current}
            aria-label={t("open", { distance: distance(p.distance), source: provider(p.provider).name })}
            onClick={() => onOpen(p)}
          >
            {/* Thumbnails come from the provider's own server. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.thumb && <img src={p.thumb} alt="" loading="lazy" decoding="async" className="size-full object-cover" />}
            <span className="absolute inset-x-0 bottom-0 bg-[#050b1c]/75 px-1.5 py-0.5 text-start text-xs text-white">{distance(p.distance)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Compass({ heading, label, onClick }: { heading: number; label: string; onClick(): void }) {
  return (
    <button className="tooltip tooltip-left grid size-11 cursor-pointer place-items-center hover:bg-base-300 rtl:tooltip-right" data-tip={label} aria-label={label} onClick={onClick}>
      <svg aria-hidden viewBox="0 0 24 24" className="size-7" style={{ transform: `rotate(${-heading}deg)` }}>
        <path d="M12 2.500 15.500 12h-7Z" className="fill-primary" />
        <path d="M12 21.500 8.500 12h7Z" className="fill-base-content/50" />
      </svg>
    </button>
  );
}

/** Real 360° photos of one spot. There is no map on this screen, as Google's terms require for Street View. */
function Scene({ target, found, first }: { target: Target; found: Found; first: Panorama }) {
  const t = useTranslations();
  const format = useFormatter();
  const distance = useDistance();
  const root = useRef<HTMLDivElement>(null);
  const viewer = useRef<ViewerHandle>(null);
  const [current, setCurrent] = useState(first);
  const [heading, setHeading] = useState(0);
  const [full, setFull] = useState(false);
  const [stepFailed, setStepFailed] = useState(false);
  const moving = useRef<AbortController | null>(null);
  const key = panoramaKey(current);
  const source = provider(current.provider);

  const open = useCallback((p: Panorama) => {
    moving.current?.abort();
    setStepFailed(false);
    setCurrent(p);
  }, []);

  // The address always names the panorama on screen, so it can be shared.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("pano", key);
    window.history.replaceState(null, "", url);
  }, [key]);

  const go = async (id: string) => {
    moving.current?.abort();
    const job = (moving.current = new AbortController());
    try {
      const next = await source.get(id, target, AbortSignal.any([job.signal, AbortSignal.timeout(15000)]));
      if (job.signal.aborted) return;
      if (next) open(next);
      else setStepFailed(true);
    } catch {
      if (!job.signal.aborted) setStepFailed(true);
    }
  };

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      moving.current?.abort();
    };
  }, []);

  // Neighbours are known for search results of some sources only after asking for the panorama itself.
  useEffect(() => {
    if (current.provider !== "mapillary" || current.prev || current.next) return;
    const job = new AbortController();
    source.get(current.id, target, job.signal).then(
      (p) => p && (p.prev || p.next) && setCurrent((c) => (c.id === p.id ? p : c)),
      () => {},
    );
    return () => job.abort();
  }, [current, source, target]);

  const lookAt = current.heading !== null && current.distance > 8 ? bearing(current, target) : null;
  const facing = Math.round(heading) % 360;
  const away = current.distance > 8 ? distance(current.distance) : null;
  const date = current.date && format.dateTime(new Date(current.date), { year: "numeric", month: "long", timeZone: "UTC" });
  const step = (id: string | null, label: string, back: boolean) =>
    id && (
      <button className="btn h-11 rounded-full border-base-300 bg-base-200/90 px-4 font-normal" onClick={() => go(id)}>
        {back && <Icon name="chevron" className="size-4 rotate-90 rtl:-rotate-90" />}
        {label}
        {!back && <Icon name="chevron" className="size-4 -rotate-90 rtl:rotate-90" />}
      </button>
    );

  return (
    <div ref={root} data-theme="night-sky" className="relative h-dvh min-h-[30rem] overflow-hidden bg-[#040a1a] text-base-content">
      <PanoramaViewer
        ref={viewer}
        pano={current}
        lookAt={lookAt}
        onHeading={(d) => setHeading((old) => (Math.abs(old - d) < 0.5 ? old : d))}
        onMove={go}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-linear-to-b from-[#050b1c]/85 to-transparent" />
      <div className="pointer-events-none absolute start-4 top-20 max-w-[calc(100%-6rem)] sm:start-6 lg:start-8">
        <h1 className="text-xl leading-snug font-medium text-shadow-md text-shadow-black/60 sm:text-2xl">{target.place?.name ?? formatCoordinates(target.lat, target.lng)}</h1>
        <p className="mt-1 text-sm text-base-content/90 text-shadow-md text-shadow-black/60">
          {away && date ? t("panorama.awayTaken", { distance: away, date }) : away ? t("panorama.away", { distance: away }) : date && t("panorama.taken", { date })}
        </p>
        <Link href={target.place ? `/explore?place=${target.place.id}` : `/explore?at=${target.lat},${target.lng}`} className="btn btn-sm pointer-events-auto mt-3 h-10 rounded-full border-base-300 bg-base-200/90 font-normal">
          <Icon name="globe" className="size-4" />
          {t("panel.openGlobe")}
        </Link>
      </div>

      <div className="pointer-events-none absolute end-4 top-20 sm:end-6 sm:top-1/2 sm:-translate-y-1/2 lg:end-8">
        <div className="pointer-events-auto flex flex-col rounded-full border border-base-300 bg-base-200/90 [&>*:first-child]:rounded-t-full [&>*:last-child]:rounded-b-full">
          <ControlButton icon="plus" label={t("globe.zoomIn")} onClick={() => viewer.current?.zoom(1)} />
          <ControlButton icon="minus" label={t("globe.zoomOut")} onClick={() => viewer.current?.zoom(-1)} />
          {current.heading !== null && <Compass heading={heading} label={t("panorama.north", { degrees: facing })} onClick={() => viewer.current?.faceNorth()} />}
          <ControlButton icon={full ? "collapse" : "expand"} label={full ? t("globe.exitFullscreen") : t("globe.fullscreen")} onClick={() => (full ? document.exitFullscreen() : root.current?.requestFullscreen?.())} />
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 space-y-2 bg-linear-to-t from-[#050b1c]/85 to-transparent px-3 pt-10 pb-2 sm:px-5 lg:px-7">
        {stepFailed && (
          <p role="alert" className="mx-auto w-fit rounded-full bg-base-200/95 px-4 py-2 text-sm">
            {t("panorama.stepFailed")}
          </p>
        )}
        {(current.prev || current.next) && (
          <div className="flex justify-center gap-2">
            {step(current.prev, t("panorama.previous"), true)}
            {step(current.next, t("panorama.next"), false)}
          </div>
        )}
        {found.nearby.length > 1 && (
          <section aria-label={t("panorama.nearby")}>
            <NearbyList items={found.nearby} current={key} onOpen={open} />
          </section>
        )}
        {current.images.length > 0 && (
          <p className="text-[11px] text-white" dir="ltr">
            <a className="hover:underline" href={current.page} target="_blank" rel="noreferrer">
              {[current.by, current.license, source.name].filter(Boolean).join(", ")}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}

/** Nothing close enough: say so, show the spot from above, and offer what there is. */
function Nothing({ target, found, onRetry, onOpen }: { target: Target; found: Found; onRetry(): void; onOpen(p: Panorama): void }) {
  const t = useTranslations("panorama");
  const name = target.place?.name ?? formatCoordinates(target.lat, target.lng);
  const silent = found.failed.map((id) => provider(id).name);
  return (
    <div className="page pt-24 pb-16">
      <h1 className="page-title">{name}</h1>
      <p className="mt-3 max-w-[65ch] text-lg">{found.failed.length && !found.nearby.length ? t("searchFailed", { sources: silent.join(", ") }) : t("none")}</p>
      {found.failed.length > 0 && (
        <button className="btn btn-primary mt-4" onClick={onRetry}>
          {t("retry")}
        </button>
      )}
      {found.nearby.length > 0 && (
        <section className="mt-8">
          <h2 className="font-medium">{t("closest")}</h2>
          <div className="mt-2">
            <NearbyList items={found.nearby} current={null} onOpen={onOpen} />
          </div>
        </section>
      )}
      <div className={`mt-8 grid gap-4 ${target.place ? "lg:grid-cols-2" : ""}`}>
        <SatelliteStill lat={target.lat} lng={target.lng} alt={t("fromAbove", { name })} className="h-80 rounded-box lg:h-[26rem]" />
        {target.place && <PlacePhoto photo={target.place.img} alt={target.place.name} className="h-80 rounded-box lg:h-[26rem]" eager />}
      </div>
    </div>
  );
}

function Picker() {
  const t = useTranslations("panorama");
  const router = useRouter();
  const { geo } = useGeo();
  const known = geo?.places.filter((p) => p.pano) ?? [];
  const [limit, setLimit] = useState(24);
  const list = useTranslations("list");
  const go = (s: Selection) => {
    const at = s.kind === "country" ? s.country : s.kind === "place" ? s.place : s.kind === "city" ? s.city : s;
    router.push(panoramaHref(at, s.kind === "place" ? s.place.id : undefined));
  };
  return (
    <div className="page pt-24 pb-16">
      <h1 className="page-title">{t("title")}</h1>
      <p className="mt-3 max-w-[65ch] text-muted">{t("intro")}</p>
      <SearchBox onSelect={go} className="relative z-20 mt-6 max-w-xl" />
      {known.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-medium">{t("known")}</h2>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
            {known.slice(0, limit).map((p) => (
              <PlaceCard key={p.id} place={p} href={panoramaHref(p, p.id)} />
            ))}
          </div>
          {known.length > limit && (
            <button className="btn mx-auto mt-10 flex h-12 border-base-300 bg-transparent px-8 font-normal" onClick={() => setLimit((n) => n + 24)}>
              {list("more")}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

function Searching({ failed, onRetry }: { failed: boolean; onRetry(): void }) {
  const t = useTranslations("panorama");
  return (
    <div className="grid h-dvh min-h-[30rem] place-items-center p-6">
      {failed ? (
        <div role="alert" className="max-w-sm text-center">
          <p className="text-lg">{t("failed")}</p>
          <button className="btn btn-primary mt-4" onClick={onRetry}>
            {t("retry")}
          </button>
        </div>
      ) : (
        <p role="status" className="flex items-center gap-3">
          <span className="loading loading-ring loading-md text-primary" aria-hidden />
          {t("searching")}
        </p>
      )}
    </div>
  );
}

type Result = { key: string; found: Found; first: Panorama | null };

export function PanoramaExplorer() {
  const params = useSearchParams();
  const { geo, failed, load } = useGeo();
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const placeId = params.get("place");
  const at = params.get("at");

  const target = useMemo<Target | null>(() => {
    if (placeId) {
      const place = geo?.places.find((p) => p.id === placeId);
      return place ? { key: placeId, lat: place.lat, lng: place.lng, place } : null;
    }
    const point = parseCoordinates(at ?? "");
    return point && { key: at!, ...point, place: null };
  }, [placeId, at, geo]);

  // Read once per target: afterwards the page itself keeps this part of the address up to date.
  const asked = params.get("pano");
  const askedRef = useRef(asked);
  useEffect(() => {
    askedRef.current = asked;
  });

  useEffect(() => {
    if (!target) return;
    const job = new AbortController();
    const wanted = parsePanoramaKey(askedRef.current);
    Promise.all([findPanoramas(target, job.signal), wanted ? wanted.provider.get(wanted.id, target, job.signal).catch(() => null) : null]).then(
      ([found, chosen]) => setResult({ key: `${target.key}#${attempt}`, found, first: chosen ?? found.best }),
      () => {}, // only when the person has already moved on
    );
    return () => job.abort();
  }, [target, attempt]);

  if (!placeId && !parseCoordinates(at ?? "")) return <Picker />;
  if (placeId && geo && !target) return <Picker />;
  if (!target) return <Searching failed={failed} onRetry={load} />;
  if (result?.key !== `${target.key}#${attempt}`) return <Searching failed={false} onRetry={load} />;
  const { found, first } = result;
  return first ? <Scene key={result.key} target={target} found={found} first={first} /> : <Nothing target={target} found={found} onRetry={() => setAttempt((n) => n + 1)} onOpen={(p) => setResult({ ...result, first: p })} />;
}
