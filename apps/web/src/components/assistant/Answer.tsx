"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PlaceCard } from "@/components/home/PlaceCard";
import { ListError } from "@/components/lists/ListForm";
import { RouteMap } from "@/components/lists/RouteMap";
import { Link } from "@/i18n/navigation";
import type { Message } from "@/lib/assistant/chat";
import { placesIn, readText, type Piece } from "@/lib/assistant/text";
import type { Route } from "@/lib/assistant/tools";
import { createList } from "@/lib/lists";
import type { Place } from "@/lib/types";

type Places = Map<string, Place>;

function Line({ pieces, places }: { pieces: Piece[]; places: Places }) {
  return pieces.map((p, i) => {
    const words = p.place && places.has(p.place) ? <Link href={`/explore?place=${p.place}`} className="link text-primary">{p.text}</Link> : p.text;
    return p.strong ? <strong key={i} className="font-medium">{words}</strong> : <span key={i}>{words}</span>;
  });
}

/** A proposed route: its map, its days, and the button that turns it into a travel plan. */
function RouteCard({ route, places }: { route: Route; places: Places }) {
  const t = useTranslations("assistant");
  const tl = useTranslations("lists");
  const [state, setState] = useState<{ busy?: true; saved?: string; error?: string }>({});
  const stops = route.days.flat().flatMap((id) => places.get(id) ?? []);
  let number = 0;
  return (
    <section aria-label={route.title} className="overflow-hidden rounded-box border border-base-300 bg-base-200">
      <RouteMap stops={stops} className="rounded-none" />
      <div className="p-5">
        <h3 className="text-xl leading-snug font-medium" dir="auto">{route.title}</h3>
        <ol className="mt-4 space-y-4">
          {route.days.map((day, i) => (
            <li key={i} className="grid gap-x-4 gap-y-1 sm:grid-cols-[5rem_1fr]">
              <h4 className="pt-0.5 text-sm text-muted">{tl("day", { number: i + 1 })}</h4>
              <ul className="space-y-1.5">
                {day.map((id, j) => {
                  const place = places.get(id);
                  if (!place) return null;
                  return (
                    <li key={j} className="flex gap-2.5">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] text-primary-content tabular-nums">{++number}</span>
                      <Link href={`/explore?place=${id}`} className="hover:underline">{place.name}</Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
        {state.error && (
          <div className="mt-4">
            <ListError error={state.error} />
          </div>
        )}
        <p className="mt-5" aria-live="polite">
          {state.saved ? (
            <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {t("saved")}
              <Link href={`/my-trips/${state.saved}`} className="btn btn-outline h-11 border-base-300 font-normal">{t("openPlan")}</Link>
            </span>
          ) : (
            <button
              className="btn btn-primary h-11 font-medium"
              disabled={state.busy}
              onClick={async () => {
                setState({ busy: true });
                const answer = await createList({ kind: "trip", name: route.title, start_date: null, days: route.days.length, items: route.days.flatMap((day, i) => day.map((place) => ({ place, day: i + 1, note: "" }))) });
                setState("list" in answer ? { saved: answer.list.id } : { error: answer.error });
              }}
            >
              {state.busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
              {t("savePlan")}
            </button>
          )}
        </p>
      </div>
    </section>
  );
}

export function Answer({ message, places }: { message: Message; places: Places }) {
  const t = useTranslations("assistant");
  const { text, routes, state } = message;
  const inRoutes = new Set(routes.flatMap((r) => r.days.flat()));
  const shown = state ? placesIn(text).flatMap((id) => (inRoutes.has(id) ? [] : (places.get(id) ?? []))).slice(0, 6) : [];
  return (
    <div className="space-y-5">
      <div className="space-y-3 leading-relaxed wrap-anywhere" dir="auto">
        {readText(text, !state).map((block, i) => {
          if (block.kind === "list") {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List key={i} className={`space-y-1.5 ps-5 marker:text-muted ${block.ordered ? "list-decimal" : "list-disc"}`}>
                {block.items.map((item, j) => <li key={j}><Line pieces={item} places={places} /></li>)}
              </List>
            );
          }
          const line = <Line pieces={block.pieces} places={places} />;
          return block.kind === "heading" ? <h3 key={i} className="pt-2 text-lg font-medium">{line}</h3> : <p key={i}>{line}</p>;
        })}
      </div>
      {routes.map((route, i) => <RouteCard key={i} route={route} places={places} />)}
      {shown.length > 0 && (
        <section>
          <h3 className="text-sm text-muted">{t("places")}</h3>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
            {shown.map((place) => <PlaceCard key={place.id} place={place} />)}
          </div>
        </section>
      )}
      {state && state !== "done" && state !== "stopped" && <p className="text-muted">{t(`states.${state}`)}</p>}
    </div>
  );
}
