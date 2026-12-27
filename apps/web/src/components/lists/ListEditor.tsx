"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { SearchBox } from "@/components/search/SearchBox";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/icons";
import { PlacePhoto } from "@/components/ui/PlacePhoto";
import { Link, useRouter } from "@/i18n/navigation";
import { dayDate } from "@/lib/calendar";
import { addItem, changeList, deleteList, moveItem, removeItem, retrySave, setDay, setDays, useLists, type List, type ListItem } from "@/lib/lists";
import { pathLength } from "@/lib/route";
import { savedPlaces } from "@/lib/store";
import type { Place } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";
import { ListError, ListForm } from "./ListForm";
import { LoadFailed, useDates } from "./MyLists";
import { PlanTools } from "./PlanTools";
import { RouteMap } from "./RouteMap";
import { Share } from "./Share";
import { useRoads } from "./useRoads";

const plain = "btn h-11 border-base-300 bg-transparent font-normal";
const small = "btn btn-ghost h-10 min-w-10 px-3 font-normal text-muted hover:text-base-content";

/** "1,240 km" */
export function useDistance() {
  const format = useFormatter();
  return (km: number) => format.number(km, { style: "unit", unit: "kilometer", maximumFractionDigits: km < 10 ? 1 : 0 });
}

/** "3 hr 20 min" */
function useDuration() {
  const format = useFormatter();
  const part = (n: number, unit: string) => format.number(n, { style: "unit", unit, unitDisplay: "short" });
  return (minutes: number) => [minutes >= 60 && part(Math.floor(minutes / 60), "hour"), (minutes % 60 > 0 || minutes < 60) && part(minutes % 60, "minute")].filter(Boolean).join(" ");
}

function Note({ item, onSave }: { item: ListItem; onSave(note: string): void }) {
  const t = useTranslations("lists");
  const [text, setText] = useState<string | null>(null);
  if (text === null)
    return (
      <button className={`mt-1.5 block cursor-pointer text-start text-sm ${item.note ? "whitespace-pre-line hover:underline" : "py-1 text-primary hover:underline"}`} onClick={() => setText(item.note)} aria-label={item.note ? `${t("editNote")}: ${item.note}` : undefined} dir="auto">
        {item.note || t("addNote")}
      </button>
    );
  return (
    <form
      className="mt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim() !== item.note) onSave(text.trim());
        setText(null);
      }}
    >
      <textarea autoFocus aria-label={t("note")} maxLength={500} rows={3} className="textarea w-full border-base-300 bg-base-200 text-base" value={text} onChange={(e) => setText(e.target.value)} dir="auto" />
      <span className="mt-2 flex gap-2">
        <button className="btn btn-primary h-10 font-medium">{t("saveNote")}</button>
        <button type="button" className={small} onClick={() => setText(null)}>
          {t("cancel")}
        </button>
      </span>
    </form>
  );
}

function Row({ list, index, number, place, away }: { list: List; index: number; number: number; place: Place; away?: string }) {
  const t = useTranslations();
  const change = (f: (l: List) => List) => changeList(list.id, f);
  const item = list.items[index];
  const trip = list.kind === "trip";
  const first = index === 0 && (!trip || item.day === 1);
  const last = index === list.items.length - 1 && (!trip || item.day === list.days);
  return (
    <li className="flex gap-4 border-t border-base-300 py-4">
      <span aria-hidden className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-medium text-primary-content tabular-nums">
        {number}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="leading-snug font-medium">
              <Link href={`/explore?place=${place.id}`} className="hover:underline">
                {place.name}
              </Link>
            </h3>
            <p className="mt-0.5 text-sm text-muted">{place.countryName}</p>
            {away && <p className="text-sm text-muted">{away}</p>}
            <Note key={item.note} item={item} onSave={(note) => change((l) => ({ ...l, items: l.items.with(index, { ...l.items[index], note }) }))} />
          </div>
          <PlacePhoto photo={place.img} alt="" className="aspect-4/3 w-28 shrink-0 self-start rounded-lg sm:w-40" />
        </div>
        <div className="mt-2 -ms-3 flex flex-wrap items-center">
          <button className={small} disabled={first} aria-label={t("lists.earlier", { name: place.name })} onClick={() => change((l) => moveItem(l, index, -1))}>
            <Icon name="chevron" className="size-5 rotate-180" />
          </button>
          <button className={small} disabled={last} aria-label={t("lists.later", { name: place.name })} onClick={() => change((l) => moveItem(l, index, 1))}>
            <Icon name="chevron" className="size-5" />
          </button>
          {trip && (list.days ?? 1) > 1 && (
            <select className="select h-10 w-auto border-base-300 bg-transparent text-sm" aria-label={t("lists.dayOf", { name: place.name })} value={item.day} onChange={(e) => change((l) => setDay(l, index, Number(e.target.value)))}>
              {Array.from({ length: list.days ?? 1 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {t("lists.day", { number: i + 1 })}
                </option>
              ))}
            </select>
          )}
          <button className={small} aria-label={t("trips.remove", { name: place.name })} onClick={() => change((l) => removeItem(l, index))}>
            {t("lists.remove")}
          </button>
        </div>
      </div>
    </li>
  );
}

/** Finds places to add; before anything is typed it offers the saved ones that are not in the list yet. */
function AddPlace({ list, places, day }: { list: List; places: Place[]; day?: number }) {
  const t = useTranslations("lists");
  const saved = savedPlaces.use();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.querySelector("input")?.focus();
  }, [open]);
  const picker = useMemo(() => ({ label: t("findPlace"), suggest: saved.flatMap((id) => (list.items.some((i) => i.place === id) ? [] : (places.find((p) => p.id === id) ?? []))).slice(0, 6) }), [t, saved, list.items, places]);
  if (!open)
    return (
      <button className={`${plain} mt-1`} aria-label={day ? `${t("addPlace")}, ${t("day", { number: day })}` : undefined} onClick={() => setOpen(true)}>
        <Icon name="plus" className="size-4" />
        {t("addPlace")}
      </button>
    );
  return (
    <div ref={box} className="mt-1 max-w-md">
      <SearchBox places={picker} onSelect={(s) => s.kind === "place" && changeList(list.id, (l) => addItem(l, s.place.id, day))} />
    </div>
  );
}

function Editor({ list, places, hasRoads }: { list: List; places: Place[]; hasRoads: boolean }) {
  const t = useTranslations();
  const format = useFormatter();
  const dates = useDates();
  const distance = useDistance();
  const duration = useDuration();
  const router = useRouter();
  const { saving, errors } = useLists();
  const [dialog, setDialog] = useState<"edit" | "share" | "delete" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const trip = list.kind === "trip";
  const busy = Boolean(saving[list.id]);
  const error = errors[list.id];
  if (busy && !touched) setTouched(true);

  // Places the site does not show at the moment keep their position in the list but are not drawn.
  const shown = list.items.flatMap((item, index) => {
    const place = byId.get(item.place);
    return place ? [{ item, index, place }] : [];
  });
  const total = pathLength(shown.map((s) => s.place));
  const roads = useRoads(shown.map((s) => s.place.id));
  const row = ({ index, place }: (typeof shown)[number]) => {
    const at = shown.findIndex((s) => s.index === index);
    const leg = roads.legs[at - 1];
    const away =
      trip && at > 0 ? (leg ? t("lists.roadsLeg", { distance: distance(leg.km), duration: duration(leg.minutes) }) : t("lists.away", { distance: distance(pathLength([shown[at - 1].place, place])) })) : undefined;
    return <Row key={`${place.id}-${shown.slice(0, at).filter((s) => s.place.id === place.id).length}`} list={list} index={index} number={at + 1} place={place} away={away} />;
  };

  return (
    <>
      <h1 className="page-title break-words">{list.name}</h1>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-muted">
        {trip && <span>{dates(list)}</span>}
        <span>{t("lists.places", { count: shown.length })}</span>
        {trip && total > 0 && <span>{t("lists.distance", { distance: distance(total) })}</span>}
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button className={plain} onClick={() => setDialog("edit")}>
          {t(trip ? "lists.edit" : "lists.rename")}
        </button>
        <button className={plain} onClick={() => setDialog("share")}>
          {t("lists.share")}
        </button>
        <button className={`${plain} text-error`} onClick={() => setDialog("delete")}>
          {t("lists.delete")}
        </button>
        <p role="status" className="text-sm text-muted">
          {touched && !error && (busy ? t("lists.saving") : t("lists.allSaved"))}
        </p>
      </div>
      {error && (
        <div className="mt-5 max-w-2xl">
          <ListError error={error} />
          {(error === "network" || error === "unknown") && (
            <button className={`${plain} mt-3`} onClick={() => retrySave(list.id)}>
              {t("panorama.retry")}
            </button>
          )}
        </div>
      )}

      {trip ? (
        <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-12 max-lg:order-1">
            {Array.from({ length: list.days ?? 1 }, (_, i) => i + 1).map((day) => (
              <section key={day}>
                <h2 className="mb-3 flex flex-wrap items-baseline gap-x-3 text-xl">
                  {t("lists.day", { number: day })}
                  {list.start_date && <span className="text-base text-muted">{format.dateTime(dayDate(list.start_date, day), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</span>}
                </h2>
                <ol>{shown.filter((s) => s.item.day === day).map(row)}</ol>
                <AddPlace list={list} places={places} day={day} />
              </section>
            ))}
          </div>
          {/* On a phone: the map, the days, then the tools */}
          <aside className="max-lg:contents">
            <div className="max-lg:contents lg:sticky lg:top-6">
              <RouteMap stops={shown.map((s) => s.place)} roads={roads.legs} />
              <PlanTools list={list} roads={hasRoads ? roads : null} duration={duration} placeOf={(id) => byId.get(id)} distance={distance} onEdit={() => setDialog("edit")} />
            </div>
          </aside>
        </div>
      ) : (
        <div className="mt-10 max-w-3xl">
          {!shown.length && <p className="mb-4 text-muted">{t("lists.emptyCollection")}</p>}
          <ol className="mb-3">{shown.map(row)}</ol>
          <AddPlace list={list} places={places} />
        </div>
      )}

      {dialog === "edit" && (
        <Dialog title={t(trip ? "lists.edit" : "lists.rename")} onClose={() => setDialog(null)}>
          <ListForm
            kind={list.kind}
            initial={{ name: list.name, start_date: list.start_date ?? null, days: list.days ?? 1 }}
            submit={t("account.saveChanges")}
            onSubmit={({ name, start_date, days }) => {
              changeList(list.id, (l) => (trip ? { ...setDays(l, days), name, start_date } : { ...l, name }));
              setDialog(null);
            }}
          />
        </Dialog>
      )}
      {dialog === "share" && <Share list={list} saving={busy} onClose={() => setDialog(null)} />}
      {dialog === "delete" && (
        <Dialog title={t(trip ? "lists.deletePlan" : "lists.deleteCollection")} onClose={() => setDialog(null)}>
          <p className="mt-3 leading-relaxed text-muted">{t("lists.deleteBody", { name: list.name })}</p>
          {deleteError && (
            <div className="mt-4">
              <ListError error={deleteError} />
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              className="btn btn-error h-11 font-medium"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                const failed = await deleteList(list.id);
                if (failed) {
                  setDeleteError(failed);
                  setDeleting(false);
                } else router.replace("/my-trips");
              }}
            >
              {t(trip ? "lists.confirmPlan" : "lists.confirmCollection")}
            </button>
            <button className={plain} onClick={() => setDialog(null)}>
              {t("lists.cancel")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** One plan or collection of the signed-in member. */
export function ListEditor({ id, hasRoads }: { id: string; hasRoads: boolean }) {
  const t = useTranslations();
  const { lists, failed, reload } = useLists();
  const { geo, failed: noPlaces, load } = useGeo();
  const list = lists?.find((l) => l.id === id);
  if (failed || noPlaces) return <LoadFailed onRetry={() => (failed && reload(), noPlaces && load())} />;
  if (!lists || !geo) return <div className="skeleton h-96 w-full" aria-hidden />;
  if (!list)
    return (
      <>
        <h1 className="page-title">{t("lists.missing")}</h1>
        <p className="mt-3 text-muted">{t("lists.missingBody")}</p>
      </>
    );
  return <Editor list={list} places={geo.places} hasRoads={hasRoads} />;
}
