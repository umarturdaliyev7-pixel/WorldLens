"use client";
import { useTranslations } from "next-intl";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { provider } from "@/lib/panorama";
import type { Panorama, PanoramaView } from "@/lib/panorama/types";
import { SphereView } from "./sphere";

export interface ViewerHandle {
  zoom(step: 1 | -1): void;
  faceNorth(): void;
}

interface Props {
  ref?: Ref<ViewerHandle>;
  pano: Panorama;
  /** Compass direction to face when the panorama opens */
  lookAt: number | null;
  onHeading(degrees: number): void;
  onMove(id: string): void;
}

/** Hosts whichever viewer the provider needs. Pictures share one viewer; Google brings its own. */
export function PanoramaViewer({ ref, pano, lookAt, onHeading, onMove }: Props) {
  const t = useTranslations("panorama");
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<Promise<PanoramaView> | null>(null);
  const latest = useRef({ onHeading, onMove });
  const [state, setState] = useState<{ key: string; status: "ready" | "failed" } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const kind = provider(pano.provider).mount ? pano.provider : "sphere";
  const key = `${pano.provider}:${pano.id}:${attempt}`;
  const status = state?.key === key ? state.status : "loading";
  const label = t("viewer");

  useEffect(() => {
    latest.current = { onHeading, onMove };
  });

  useImperativeHandle(ref, () => ({
    zoom: (step) => void view.current?.then((v) => v.zoom(step)),
    faceNorth: () => void view.current?.then((v) => v.faceNorth()),
  }));

  useEffect(() => {
    const container = host.current!;
    const events = { onHeading: (d: number) => latest.current.onHeading(d), onMove: (id: string) => latest.current.onMove(id) };
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const own = kind === "sphere" ? null : provider(kind);
    const created: Promise<PanoramaView> = own ? own.mount!(container, events) : new Promise((resolve) => resolve(new SphereView(container, events, { label, reducedMotion })));
    created.catch(() => {}); // reported by show() below
    view.current = created;
    return () => {
      if (view.current === created) view.current = null;
      created.then((v) => v.destroy(), () => {});
    };
  }, [kind, label, attempt]);

  useEffect(() => {
    let live = true;
    const settle = (next: "ready" | "failed") => live && setState({ key, status: next });
    view.current!
      .then((v) => v.show(pano, lookAt))
      .then(
        () => settle("ready"),
        (e) => {
          console.warn("[panorama]", e);
          settle("failed");
        },
      );
    return () => {
      live = false;
    };
    // The key stands for the panorama and the attempt; lookAt belongs to that panorama.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, kind]);

  return (
    <div className="absolute inset-0 bg-[#040a1a]" aria-busy={status === "loading"}>
      <div ref={host} className="size-full" />
      {status === "loading" && (
        <p role="status" className="pointer-events-none absolute start-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3 rounded-full bg-base-200/90 px-4 py-2 text-sm rtl:translate-x-1/2">
          <span className="loading loading-ring loading-md text-primary" aria-hidden />
          {t("loading")}
        </p>
      )}
      {status === "failed" && (
        <div role="alert" className="absolute inset-0 grid place-items-center p-6">
          <div className="max-w-sm rounded-box bg-base-200/95 p-6 text-center">
            <p className="text-lg font-medium">{t("failed")}</p>
            <button className="btn btn-primary mt-4" onClick={() => setAttempt((n) => n + 1)}>
              {t("retry")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
