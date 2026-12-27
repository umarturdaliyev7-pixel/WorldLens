"use client";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { PlacePhoto } from "@/components/ui/PlacePhoto";
import { getPathname, Link, useRouter } from "@/i18n/navigation";
import { useAccount } from "@/lib/account";
import { planDates } from "@/lib/calendar";
import { useLists, type List } from "@/lib/lists";
import type { GeoData } from "@/lib/types";
import { useGeo } from "@/lib/use-geo";
import { useQuery } from "@/lib/use-query";
import { useReady } from "@/lib/use-ready";
import { NewList } from "./ListForm";

/** The dates, or the number of days when the plan has no date yet */
export function useDates() {
  const t = useTranslations("lists");
  const format = useFormatter();
  return ({ start_date, days = 1 }: Pick<List, "start_date" | "days">) => (start_date ? planDates(format, start_date, days) : t("days", { count: days }));
}

function ListCard({ list, geo }: { list: List; geo: GeoData | null }) {
  const t = useTranslations("lists");
  const dates = useDates();
  const photos = list.items.flatMap((i) => geo?.places.find((p) => p.id === i.place)?.img ?? []).slice(0, 3);
  return (
    <article className="group relative">
      <div className="flex aspect-5/2 gap-0.5 overflow-hidden rounded-box bg-base-200">
        {photos.map((photo, i) => (
          <PlacePhoto key={photo.src} photo={photo} alt="" className={i ? "flex-1" : "flex-2"} />
        ))}
      </div>
      <h3 className="mt-3 text-lg leading-snug font-medium break-words">
        <Link href={`/my-trips/${list.id}`} className="after:absolute after:inset-0 group-hover:underline">
          {list.name}
        </Link>
      </h3>
      <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-muted">
        {list.kind === "trip" && <span>{dates(list)}</span>}
        <span>{t("places", { count: list.items.length })}</span>
        {list.is_public && <span className="text-secondary">{t("shared")}</span>}
      </p>
    </article>
  );
}

function Section({ kind, lists, geo }: { kind: List["kind"]; lists: List[] | null; geo: GeoData | null }) {
  const t = useTranslations("lists");
  const router = useRouter();
  const ready = useReady();
  const [adding, setAdding] = useState(false);
  const own = lists?.filter((l) => l.kind === kind);
  const add = t(kind === "trip" ? "newPlan" : "newCollection");
  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h2 className="section-title">{t(kind === "trip" ? "plans" : "collections")}</h2>
          <p className="mt-2 text-muted">{t(kind === "trip" ? "plansBody" : "collectionsBody")}</p>
        </div>
        <button className={`btn h-11 font-medium ${kind === "trip" ? "btn-primary" : "border-base-300 bg-transparent"}`} disabled={!ready || !own} onClick={() => setAdding(true)}>
          {add}
        </button>
      </div>
      {!own && <div className="skeleton mt-6 h-40 w-full" aria-hidden />}
      {own && own.length > 0 && (
        <div className="mt-6 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {own.map((l) => (
            <ListCard key={l.id} list={l} geo={geo} />
          ))}
        </div>
      )}
      {adding && (
        <Dialog title={add} onClose={() => setAdding(false)}>
          <NewList kind={kind} onCreated={(l) => router.push(`/my-trips/${l.id}`)} />
        </Dialog>
      )}
    </section>
  );
}

/** Plans and collections on "My trips". They belong to an account, so visitors are asked to log in. */
export function MyLists() {
  const t = useTranslations();
  const query = useQuery(); // "I’ve been here" leads here with a place, which must survive logging in
  const locale = useLocale();
  const account = useAccount();
  const { lists, failed, reload } = useLists();
  const { geo } = useGeo(Boolean(lists?.length));
  if (account === null)
    return (
      <section className="mt-14">
        <h2 className="section-title">{t("lists.both")}</h2>
        <p className="mt-3 max-w-prose text-muted">{t("lists.loginBody")}</p>
        <LoginLinks next={getPathname({ href: "/my-trips", locale }) + query} />
      </section>
    );
  if (failed) return <LoadFailed onRetry={reload} />;
  return (
    <>
      <Section kind="trip" lists={lists} geo={geo} />
      <Section kind="collection" lists={lists} geo={geo} />
    </>
  );
}

/** next: the address on this site to come back to, with its language */
export function LoginLinks({ next }: { next: string }) {
  const t = useTranslations("account");
  return (
    <p className="mt-5 flex flex-wrap gap-3">
      <Link href={{ pathname: "/login", query: { next } }} className="btn btn-primary h-11 font-medium">
        {t("logIn")}
      </Link>
      <Link href={{ pathname: "/register", query: { next } }} className="btn h-11 border-base-300 bg-transparent font-normal">
        {t("create")}
      </Link>
    </p>
  );
}

export function LoadFailed({ onRetry }: { onRetry(): void }) {
  const t = useTranslations();
  return (
    <div role="alert" className="mt-10">
      <p>{t("lists.loadFailed")}</p>
      <button className="btn mt-4 h-11 border-base-300 bg-transparent font-normal" onClick={onRetry}>
        {t("panorama.retry")}
      </button>
    </div>
  );
}
