"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { DetailsPanel } from "@/components/explore/DetailsPanel";
import { GlobeControls } from "@/components/explore/GlobeControls";
import { loadBorders } from "@/components/globe/borders";
import { Earth } from "@/components/globe/earth";
import { SearchBox } from "@/components/search/SearchBox";
import { Link, useRouter } from "@/i18n/navigation";
import { exploreHref } from "@/lib/search";
import { addRecent } from "@/lib/store";
import type { Selection } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";

export function Hero() {
  const t = useTranslations("hero");
  const tg = useTranslations("globe");
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const earth = useRef<Earth | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const { geo, cities } = useGeo();
  const [selection, setSelection] = useState<Selection | null>(null);

  const show = useCallback((s: Selection | null) => {
    setSelection(s);
    const country = s?.kind === "country" ? s.country : null;
    loadBorders().then(
      (b) => earth.current?.select(country && b.byCode(country.n3)),
      () => {}, // the details still open without the outline
    );
    // Keep the chosen country clear of the details: beside them on wide screens, above them on phones.
    earth.current?.setInset(s ? (innerWidth >= 1024 ? { top: 0, right: 384, bottom: 0 } : { top: 64, right: 0, bottom: (canvas.current?.clientHeight ?? 0) * 0.6 }) : null);
    if (!s) return;
    const at = s.kind === "country" ? s.country : s.kind === "place" ? s.place : s.kind === "city" ? s.city : s;
    earth.current?.lookAt(at.lat, at.lng);
    if (s.kind === "country") addRecent(`c:${s.country.id}`);
    if (s.kind === "place") addRecent(`p:${s.place.id}`);
  }, []);

  const pick = useRef<(at: { lat: number; lng: number }) => void>(() => {});
  useEffect(() => {
    pick.current = async ({ lat, lng }) => {
      const n3 = (await loadBorders().catch(() => null))?.find(lat, lng)?.id;
      const country = geo?.countries.find((c) => c.n3 === n3);
      show(country ? { kind: "country", country } : null);
    };
  });

  useEffect(() => {
    if (!canvas.current) return;
    try {
      earth.current = new Earth(canvas.current, {
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        onReady: () => setState("ready"),
        onFail: () => setState("failed"),
        onPick: (at) => pick.current(at),
      });
    } catch (e) {
      console.error("[earth]", e);
      queueMicrotask(() => setState("failed"));
    }
    return () => {
      earth.current?.destroy();
      earth.current = null;
    };
  }, []);

  return (
    <section data-theme="night-sky" className="relative isolate h-svh text-base-content max-h-[70rem] min-h-[42rem] overflow-hidden bg-[#081936]">
      <picture>
        <source media="(max-width: 767px)" srcSet="/hero/backdrop-mobile.webp" />
        <img src="/hero/backdrop-2400.webp" alt="" fetchPriority="high" className="absolute inset-0 size-full object-cover object-bottom" />
      </picture>
      <div className="absolute inset-0 bg-linear-to-b from-[#050b1c]/70 via-transparent via-35% to-[#071126]" />

      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label={`${tg("label")}. ${t("hint")}`}
        className={`absolute inset-0 size-full touch-pan-y transition-opacity duration-1000 -outline-offset-4 ${state === "ready" ? "opacity-100" : "opacity-0"}`}
      />

      {/* The welcome text steps aside while someone is reading about a country. */}
      <div className={`transition-opacity duration-500 ${selection ? "invisible opacity-0" : ""}`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-linear-to-b from-[#050b1c]/85 via-[#050b1c]/50 via-60% to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 top-20 px-4 text-center lg:top-22">
          <h1 className="mx-auto max-w-4xl text-3xl leading-tight font-semibold [text-shadow:0_2px_18px_rgb(3_10_28/0.75)] sm:text-4xl lg:text-5xl">{t("title")}</h1>
          <p className="mx-auto mt-2 max-w-3xl leading-relaxed [text-shadow:0_1px_10px_rgb(3_10_28/0.9)] sm:text-lg">{t("subtitle")}</p>
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-[57%] flex flex-col items-center gap-3 px-4">
          <Link href="/explore" className="btn pointer-events-auto h-14 border-0 bg-white px-9 text-lg font-semibold text-[#0a1d3f] shadow-lg shadow-black/35 hover:bg-primary">
            {t("start")}
          </Link>
          <Link href="/popular-places" className="pointer-events-auto rounded-full bg-[#050b1c]/60 px-4 py-2.5 hover:bg-[#050b1c]/85 hover:underline">
            {t("popular")}
          </Link>
        </div>

      </div>

      <div className={`pointer-events-none absolute inset-x-0 bottom-6 px-4 text-center ${selection ? "hidden" : ""}`}>
        <SearchBox openUp onSelect={(s) => router.push(exploreHref(s))} className="pointer-events-auto mx-auto max-w-lg text-start" />
        <p className="mt-3 text-sm text-[#d6e2f7] [text-shadow:0_1px_6px_rgb(3_10_28)]">{t("hint")}</p>
      </div>

      {state !== "ready" && (
        <div className="pointer-events-none absolute inset-x-0 top-[40%] px-6 text-center" role="status">
          {state === "loading" ? (
            <p className="inline-flex items-center gap-3 text-sm">
              <span className="loading loading-ring loading-md text-primary" aria-hidden />
              {tg("loading")}
            </p>
          ) : (
            <div className="mx-auto max-w-md rounded-box bg-base-200/95 p-5">
              <p className="font-medium">{tg("failedTitle")}</p>
              <p className="mt-1 text-sm text-muted">{tg("failedBody")}</p>
            </div>
          )}
        </div>
      )}

      {!selection && state === "ready" && (
        <div className="pointer-events-none absolute end-8 top-1/2 hidden -translate-y-1/2 lg:block">
          <GlobeControls onZoom={(f) => earth.current?.zoomBy(f < 1 ? 1.4 : 1 / 1.4)} onHome={() => earth.current?.home()} />
        </div>
      )}
      {selection && geo && (
        <div className="absolute inset-x-4 bottom-4 z-20 h-[60%] lg:inset-x-auto lg:end-8 lg:top-24 lg:bottom-8 lg:h-auto lg:w-[22rem]">
          <DetailsPanel selection={selection} geo={geo} cities={cities} globeLink onSelect={show} onClose={() => show(null)} />
        </div>
      )}
    </section>
  );
}
