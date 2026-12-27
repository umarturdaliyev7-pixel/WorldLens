"use client";
import { useTranslations } from "next-intl";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { City, Place } from "@/lib/types";
import type { Visit } from "@/lib/visits";
import { loadBorders, type Borders } from "./borders";
import { GlobeEngine, type MapLayer, type Overlay } from "./engine";
import { loadCesium } from "./load-cesium";

export interface GlobeHandle {
  flyTo(lat: number, lng: number, height: number): void;
  zoom(factor: number): void;
  set2D(flat: boolean): void;
  home(): void;
  selectCountry(n3: string | null): void;
  setPin(at: { lat: number; lng: number } | null): void;
  setOverlay(overlay: Overlay | null): void;
}

interface Props {
  ref?: Ref<GlobeHandle>;
  layer: MapLayer;
  places: Place[];
  cities?: City[];
  visits?: Visit[];
  className?: string;
  onReady?(): void;
  onPickPlace(id: string): void;
  onPickCity?(city: City): void;
  /** n3 is null over open water */
  onPickSurface(at: { n3: string | null; lat: number; lng: number }): void;
}

export function Globe({ ref, layer, places, cities, visits, className, ...events }: Props) {
  const t = useTranslations("globe");
  const container = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GlobeEngine | null>(null);
  const bordersRef = useRef<Borders | null>(null);
  const queue = useRef<((e: GlobeEngine) => void)[]>([]);
  const eventsRef = useRef(events);
  const [engine, setEngine] = useState<GlobeEngine | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    eventsRef.current = events;
  });

  // Commands issued before the globe exists run as soon as it does.
  useImperativeHandle(ref, () => {
    const run = (fn: (e: GlobeEngine) => void) => {
      if (engineRef.current) fn(engineRef.current);
      else queue.current.push(fn);
    };
    return {
      flyTo: (lat, lng, height) => run((e) => e.flyTo(lat, lng, height)),
      zoom: (factor) => run((e) => e.zoom(factor)),
      set2D: (flat) => run((e) => e.set2D(flat)),
      home: () => run((e) => e.home()),
      setPin: (at) => run((e) => e.setPin(at)),
      setOverlay: (overlay) => run((e) => e.setOverlay(overlay)),
      selectCountry: (n3) =>
        run((e) => {
          if (n3 === null) return e.select(null);
          loadBorders().then((b) => engineRef.current === e && e.select(b.byCode(n3)), () => {});
        }),
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let created: GlobeEngine | null = null;
    loadCesium()
      .then((cesium) => {
        if (cancelled || !container.current) return;
        created = new GlobeEngine(cesium, container.current, {
          layer,
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          onReady: () => {
            if (cancelled) return;
            setState("ready");
            eventsRef.current.onReady?.();
          },
          onPickPlace: (id) => eventsRef.current.onPickPlace(id),
          onPickCity: (city) => eventsRef.current.onPickCity?.(city),
          onPickSurface: (lat, lng) => {
            const found = bordersRef.current?.find(lat, lng);
            eventsRef.current.onPickSurface({ n3: found ? String(found.id ?? "") || null : null, lat, lng });
          },
        });
        engineRef.current = created;
        queue.current.splice(0).forEach((fn) => fn(created!));
        setEngine(created);
        loadBorders().then(
          (b) => {
            bordersRef.current = b;
            if (!cancelled) created?.setBorders(b);
          },
          () => {},
        );
      })
      .catch((e) => {
        console.error("[globe]", e);
        if (!cancelled) setState("failed");
      });
    return () => {
      cancelled = true;
      created?.destroy();
      if (engineRef.current === created) engineRef.current = null;
    };
    // The engine is rebuilt only for a retry; layer changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  useEffect(() => engine?.setLayer(layer), [engine, layer]);
  useEffect(() => engine?.setPlaces(places), [engine, places]);
  useEffect(() => {
    if (cities) engine?.setCities(cities);
  }, [engine, cities]);
  useEffect(() => {
    if (visits) engine?.setVisits(visits);
  }, [engine, visits]);

  return (
    <div className={className} role="region" aria-label={t("label")} aria-busy={state === "loading"}>
      <div ref={container} className={`globe-canvas size-full transition-opacity duration-1000 ${state === "ready" ? "opacity-100" : "opacity-0"}`} />
      {state === "loading" && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center" role="status">
          <p className="flex items-center gap-3 text-sm text-base-content/80">
            <span className="loading loading-ring loading-md text-primary" aria-hidden />
            {t("loading")}
          </p>
        </div>
      )}
      {state === "failed" && (
        <div className="absolute inset-0 grid place-items-center p-6" role="alert">
          <div className="max-w-sm rounded-box bg-base-200/95 p-6 text-center">
            <p className="text-lg font-medium">{t("failedTitle")}</p>
            <p className="mt-2 text-sm text-base-content/80">{t("failedBody")}</p>
            <button
              className="btn btn-primary mt-4"
              onClick={() => {
                setState("loading");
                setAttempt((n) => n + 1);
              }}
            >
              {t("retry")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
