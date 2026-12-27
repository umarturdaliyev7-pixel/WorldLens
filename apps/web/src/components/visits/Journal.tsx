"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Notice } from "@/components/account/fields";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";
import { useAccount } from "@/lib/account";
import { hasSupabase } from "@/lib/supabase/config";
import { useGeo } from "@/lib/use-geo";
import { useQuery } from "@/lib/use-query";
import { useReady } from "@/lib/use-ready";
import { openVisit, removeVisit, renewLinks, spotIn, useVisits, type Visit } from "@/lib/visits";
import { PinMap } from "./PinMap";
import { VisitForm } from "./VisitForm";

const FIRST = 24;
const plain = "btn h-11 border-base-300 bg-transparent font-normal";

/** A date without a time belongs to no time zone. */
function useDay() {
  const format = useFormatter();
  return (day: string) => format.dateTime(new Date(`${day}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" });
}

function VisitCard({ visit, src, onOpen }: { visit: Visit; src?: string; onOpen(): void }) {
  const t = useTranslations("visits");
  const day = useDay();
  const cover = visit.photos[0];
  return (
    <article className="group relative">
      {cover ? (
        <div className="aspect-4/3 overflow-hidden rounded-box bg-base-300">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private photo with a temporary address */}
          {src && <img src={src} width={cover.w} height={cover.h} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={() => void renewLinks()} />}
        </div>
      ) : (
        <PinMap visits={[visit]} width={560} className="aspect-4/3 rounded-box" />
      )}
      <h3 className="mt-3 text-lg leading-snug font-medium break-words" dir="auto">
        <button className="cursor-pointer text-start after:absolute after:inset-0 group-hover:underline" onClick={onOpen}>
          {visit.name}
        </button>
      </h3>
      <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-muted">
        {visit.visited_on && <span>{day(visit.visited_on)}</span>}
        {visit.photos.length > 0 && <span>{t("photoCount", { count: visit.photos.length })}</span>}
      </p>
      {visit.note && (
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed" dir="auto">
          {visit.note}
        </p>
      )}
    </article>
  );
}

function VisitView({ visit, links, onEdit, onGone }: { visit: Visit; links: Record<string, string>; onEdit(): void; onGone(): void }) {
  const t = useTranslations("visits");
  const tl = useTranslations("lists");
  const tp = useTranslations("panel");
  const day = useDay();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void openVisit(visit), [visit]);
  return (
    <>
      {visit.visited_on && <p className="mt-1 text-muted">{day(visit.visited_on)}</p>}
      {visit.note && (
        <p className="mt-4 max-w-prose leading-relaxed break-words whitespace-pre-line" dir="auto">
          {visit.note}
        </p>
      )}
      {visit.photos.length > 0 ? (
        <ul className="mt-5 space-y-3">
          {visit.photos.map((p, i) => (
            <li key={p.path} className="overflow-hidden rounded-lg bg-base-300">
              {links[p.path] ? (
                // eslint-disable-next-line @next/next/no-img-element -- a private photo with a temporary address
                <img src={links[p.path]} width={p.w} height={p.h} alt={t("photo", { number: i + 1 })} decoding="async" className="mx-auto h-auto max-h-[75dvh] w-auto max-w-full" onError={() => void renewLinks(visit)} />
              ) : (
                <div className="skeleton rounded-none" style={{ aspectRatio: `${p.w} / ${p.h}` }} aria-hidden />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <PinMap visits={[visit]} label={visit.name} width={760} className="mt-5 rounded-lg" />
      )}
      {error && (
        <div className="mt-5">
          <Notice tone="error">{t(`errors.${error}`, { count: 0 })}</Notice>
        </div>
      )}
      {asking ? (
        <div className="mt-6" role="group" aria-label={t("deleteTitle")}>
          <p className="font-medium">{t("deleteTitle")}</p>
          <p className="mt-1 text-muted">{t("deleteBody")}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className="btn h-11 border-error bg-error font-medium text-error-content"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const failed = await removeVisit(visit);
                setBusy(false);
                if (failed) setError(failed);
                else onGone();
              }}
            >
              {t("confirm")}
            </button>
            <button className={plain} onClick={() => setAsking(false)}>
              {tl("cancel")}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn btn-primary h-11 font-medium" onClick={onEdit}>
            {t("edit")}
          </button>
          <Link href={visit.place ? `/explore?place=${visit.place}` : `/explore?at=${visit.latitude},${visit.longitude}`} className={plain}>
            <Icon name="globe" className="size-4" />
            {tp("openGlobe")}
          </Link>
          <button className={`${plain} text-error`} onClick={() => setAsking(true)}>
            {tl("delete")}
          </button>
        </div>
      )}
    </>
  );
}

type Open = { mode: "view"; id: string } | { mode: "form"; id?: string } | null;

/** "Places I’ve been": the travel journal of the signed-in person, seen by nobody else. */
export function Journal() {
  const t = useTranslations("visits");
  const tc = useTranslations("panorama");
  const ready = useReady();
  const account = useAccount();
  const { visits, failed, missing, links, reload } = useVisits();
  // "I’ve been here" on the globe leads here with the place in the address. The server does not know that part.
  const query = useQuery();
  const [asked, setAsked] = useState(true);
  const params = new URLSearchParams(asked ? query : "");
  const { geo } = useGeo(params.has("been"));
  const spot = geo && spotIn(params, geo.places);
  const [chosen, setOpen] = useState<Open>(null);
  const [changed, setChanged] = useState(false);
  const [all, setAll] = useState(false);
  const usable = Boolean(visits) && !missing;
  const open: Open = chosen ?? (usable && spot ? { mode: "form" } : null);
  const visit = open?.id ? visits?.find((v) => v.id === open.id) : undefined;

  function show(next: Open) {
    if (asked && params.has("been")) {
      history.replaceState(null, "", location.pathname);
      setAsked(false);
    }
    setChanged(false);
    setOpen(next);
  }

  if (!hasSupabase) return null;
  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h2 className="section-title">{t("title")}</h2>
          <p className="mt-2 max-w-prose text-muted">{t(account === null ? "loginBody" : "body")}</p>
        </div>
        {account !== null && !missing && (
          <button className="btn btn-primary h-11 font-medium" disabled={!ready || !visits} onClick={() => show({ mode: "form" })}>
            <Icon name="plus" className="size-4" />
            {t("add")}
          </button>
        )}
      </div>
      {account !== null &&
        (failed ? (
          <div role="alert" className="mt-6">
            <p>{t("loadFailed")}</p>
            <button className={`${plain} mt-4`} onClick={reload}>
              {tc("retry")}
            </button>
          </div>
        ) : missing ? (
          <p className="mt-6" role="status">
            {t("notReady")}
          </p>
        ) : !visits ? (
          <div className="skeleton mt-6 h-40 w-full" aria-hidden />
        ) : (
          visits.length > 0 && (
            <>
              {visits.length > 1 && <PinMap visits={visits} label={t("map")} onPick={(v) => show({ mode: "view", id: v.id })} className="mt-6 rounded-box" />}
              <div className="mt-6 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                {visits.slice(0, all ? undefined : FIRST).map((v) => (
                  <VisitCard key={v.id} visit={v} src={links[v.photos[0]?.path]} onOpen={() => show({ mode: "view", id: v.id })} />
                ))}
              </div>
              {!all && visits.length > FIRST && (
                <button className={`${plain} mt-8`} onClick={() => setAll(true)}>
                  {t("all", { count: visits.length })}
                </button>
              )}
            </>
          )
        ))}
      {open?.mode === "view" && visit && (
        <Dialog key="view" wide title={visit.name} onClose={() => show(null)}>
          <VisitView visit={visit} links={links} onEdit={() => (void openVisit(visit), show({ mode: "form", id: visit.id }))} onGone={() => show(null)} />
        </Dialog>
      )}
      {open?.mode === "form" && usable && (
        <Dialog key="form" keep={changed} title={t(visit ? "editTitle" : "addTitle")} onClose={() => show(null)}>
          <VisitForm visit={visit} spot={spot} onChange={() => setChanged(true)} onSaved={(v) => show({ mode: "view", id: v.id })} onCancel={() => show(null)} />
        </Dialog>
      )}
    </section>
  );
}
