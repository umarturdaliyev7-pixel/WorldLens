"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useAccount } from "@/lib/account";
import { changeList, MAX_DAYS, type List } from "@/lib/lists";
import { pathLength } from "@/lib/route";
import type { Mode } from "@/lib/roads";
import type { Place } from "@/lib/types";
import type { Roads } from "./useRoads";

const button = "btn h-11 border-base-300 bg-transparent font-normal";

const MODES: [Mode | null, string][] = [[null, "straight"], ["drive", "drive"], ["bicycle", "bicycle"], ["walk", "walk"]];

/** The real way between the places, by the chosen means */
function RoadTools({ roads, distance, duration }: { roads: Roads; distance(km: number): string; duration(minutes: number): string }) {
  const t = useTranslations("lists");
  const found = roads.legs.filter((l) => l !== null && l !== undefined);
  const none = roads.legs.filter((l) => l === null).length;
  return (
    <>
      <h2 className="font-medium">{t("roads")}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {MODES.map(([mode, name]) => (
          <button key={name} aria-pressed={roads.mode === mode} className={`${button} ${roads.mode === mode ? "border-primary text-primary" : ""}`} onClick={() => roads.choose(mode)}>
            {t(`modes.${name}`)}
          </button>
        ))}
      </div>
      <p role="status" className="mt-3 mb-6 text-sm leading-relaxed empty:mt-0">
        {roads.failed ? (
          <span className="text-error">{t("roadsFailed")}</span>
        ) : roads.loading ? (
          t("roadsLoading")
        ) : (
          roads.mode && (
            <>
              {found.length > 0 && t("roadsTotal", { distance: distance(found.reduce((sum, l) => sum + l.km, 0)), duration: duration(found.reduce((sum, l) => sum + l.minutes, 0)) })}{" "}
              {none > 0 && <span className="text-muted">{t("roadsMissing", { count: none })}</span>}
            </>
          )
        )}
      </p>
    </>
  );
}

/** The PRO part of a plan: roads, a shorter order and a calendar file. The server works them out, and only for PRO. */
export function PlanTools({ list, roads, placeOf, distance, duration, onEdit }: { list: List; roads: Roads | null; placeOf(id: string): Place | undefined; distance(km: number): string; duration(minutes: number): string; onEdit(): void }) {
  const t = useTranslations();
  const locale = useLocale();
  const pro = useAccount()?.pro;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [before, setBefore] = useState<List["items"] | null>(null);

  const lengthOf = (items: List["items"]) => pathLength(items.flatMap((i) => placeOf(i.place) ?? []));

  async function arrange(spread: boolean) {
    setBusy(true);
    setMessage(null);
    setBefore(null);
    const old = list.items;
    try {
      const res = await fetch("/api/pro/arrange", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stops: old.map(({ place, day }) => ({ place, day })), days: list.days, spread }) });
      if (!res.ok) throw new Error(String(res.status));
      const { order } = (await res.json()) as { order: { index: number; day: number }[] };
      const items = order.map(({ index, day }) => ({ ...old[index], day }));
      if (JSON.stringify(items) === JSON.stringify(old)) setMessage(t("lists.already"));
      else {
        changeList(list.id, (l) => ({ ...l, items }));
        setBefore(old);
        setMessage(t("lists.arranged", { after: distance(lengthOf(items)), before: distance(lengthOf(old)) }));
      }
    } catch {
      setMessage(t("lists.errors.unknown"));
    }
    setBusy(false);
  }

  if (!pro)
    return (
      <section className="rounded-box border border-base-300 p-5 max-lg:order-2 lg:mt-8">
        <p className="leading-relaxed text-muted">{t(roads ? "lists.lockedRoads" : "lists.locked", { count: MAX_DAYS })}</p>
        <Link href="/pro" className="link mt-2 inline-block py-1 text-primary">
          {t("home.proCta")}
        </Link>
      </section>
    );
  return (
    <section className="rounded-box border border-base-300 p-5 max-lg:order-2 lg:mt-8">
      {roads && list.items.length > 1 && <RoadTools roads={roads} distance={distance} duration={duration} />}
      <h2 className="font-medium">{t("lists.arrange")}</h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">{t("lists.arrangeBody")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {[false, true].map((spread) => (
          <button key={String(spread)} className={button} disabled={busy || list.items.length < 3} onClick={() => arrange(spread)}>
            {t(spread ? "lists.allDays" : "lists.sameDays")}
          </button>
        ))}
      </div>
      <p role="status" className="mt-3 text-sm leading-relaxed empty:hidden">
        {message}
        {before && (
          <button
            className="link ms-2 cursor-pointer text-primary"
            onClick={() => {
              changeList(list.id, (l) => ({ ...l, items: before }));
              setBefore(null);
              setMessage(null);
            }}
          >
            {t("lists.undo")}
          </button>
        )}
      </p>
      <h2 className="mt-6 font-medium">{t("lists.calendar")}</h2>
      {list.start_date ? (
        <a href={`/api/pro/calendar?id=${list.id}&locale=${locale}`} download className={`${button} mt-3`}>
          {t("lists.calendarGet")}
        </a>
      ) : (
        <>
          <p className="mt-1 text-sm leading-relaxed text-muted">{t("lists.calendarDate")}</p>
          <button className={`${button} mt-3`} onClick={onEdit}>
            {t("lists.chooseDate")}
          </button>
        </>
      )}
    </section>
  );
}
