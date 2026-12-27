"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { useAccount } from "@/lib/account";
import { addItem, changeList, removeItem, useLists, type List } from "@/lib/lists";
import type { Place } from "@/lib/types";
import { ListError, NewList } from "./ListForm";
import { LoadFailed, LoginLinks } from "./MyLists";

function PlanRow({ list, place }: { list: List; place: Place }) {
  const t = useTranslations("lists");
  const [day, setDay] = useState(() => Math.max(1, ...list.items.map((i) => i.day ?? 1)));
  const on = [...new Set(list.items.flatMap((i) => (i.place === place.id ? [i.day ?? 1] : [])))];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-base-300 py-3">
      <span className="min-w-0 flex-1 basis-40">
        <span className="block break-words">{list.name}</span>
        {on.length > 0 && <span className="block text-sm text-secondary">{on.map((d) => t("day", { number: d })).join(", ")}</span>}
      </span>
      <select className="select h-11 w-auto border-base-300 bg-base-100" aria-label={t("dayIn", { name: list.name })} value={Math.min(day, list.days ?? 1)} onChange={(e) => setDay(Number(e.target.value))}>
        {Array.from({ length: list.days ?? 1 }, (_, i) => (
          <option key={i} value={i + 1}>
            {t("day", { number: i + 1 })}
          </option>
        ))}
      </select>
      <button className="btn h-11 border-base-300 bg-transparent font-normal" aria-label={t("addToName", { name: list.name })} onClick={() => changeList(list.id, (l) => addItem(l, place.id, Math.min(day, l.days ?? 1)))}>
        {t("add")}
      </button>
    </li>
  );
}

/** Puts a place into plans and collections, old or new. */
export function AddTo({ place, onClose }: { place: Place; onClose(): void }) {
  const t = useTranslations("lists");
  const account = useAccount();
  const { lists, failed, errors, reload } = useLists();
  const [making, setMaking] = useState<List["kind"] | null>(null);
  const error = Object.values(errors).find(Boolean);
  const of = (kind: List["kind"]) => lists?.filter((l) => l.kind === kind) ?? [];
  const newButton = (kind: List["kind"]) => (
    <button className="btn btn-ghost -ms-4 h-11 font-normal text-primary" onClick={() => setMaking(kind)}>
      {t(kind === "trip" ? "newPlan" : "newCollection")}
    </button>
  );

  return (
    <Dialog title={making ? t(making === "trip" ? "newPlan" : "newCollection") : place.name} onClose={onClose}>
      {account === null ? (
        <>
          <p className="mt-3 leading-relaxed text-muted">{t("loginBody")}</p>
          <LoginLinks next={location.pathname + location.search} />
        </>
      ) : failed ? (
        <LoadFailed onRetry={reload} />
      ) : !lists ? (
        <div className="skeleton mt-5 h-40 w-full" aria-hidden />
      ) : making ? (
        <>
          <p className="mt-2 text-muted">{t("startsWith", { name: place.name })}</p>
          <NewList kind={making} items={[{ place: place.id, day: 1, note: "" }]} onCreated={() => setMaking(null)} />
        </>
      ) : (
        <>
          {error && (
            <div className="mt-4">
              <ListError error={error} />
            </div>
          )}
          <h3 className="mt-5 font-medium">{t("plans")}</h3>
          <ul className="mt-2">
            {of("trip").map((l) => (
              <PlanRow key={l.id} list={l} place={place} />
            ))}
          </ul>
          {newButton("trip")}
          <h3 className="mt-4 font-medium">{t("collections")}</h3>
          <ul className="mt-1">
            {of("collection").map((l) => {
              const index = l.items.findIndex((i) => i.place === place.id);
              return (
                <li key={l.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="checkbox" className="checkbox checkbox-primary" checked={index >= 0} onChange={() => changeList(l.id, (now) => (index >= 0 ? removeItem(now, now.items.findIndex((i) => i.place === place.id)) : addItem(now, place.id)))} />
                    <span className="min-w-0 break-words">{l.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {newButton("collection")}
        </>
      )}
    </Dialog>
  );
}
