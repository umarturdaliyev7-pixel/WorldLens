"use client";
import { useFormatter, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { Avatar } from "@/components/account/Avatar";
import { ReportButton } from "@/components/ui/ReportButton";
import { Stars } from "@/components/ui/Stars";
import { loadReviews, REVIEWS_PAGE, type PlaceReviews } from "@/lib/community";
import type { Place } from "@/lib/types";
import { useMember } from "@/lib/use-member";

const ReviewForm = dynamic(() => import("./ReviewForm").then((m) => m.ReviewForm), { ssr: false });

/** What members say about a place, and the way to add one's own review. */
export function Reviews({ place }: { place: Place }) {
  const t = useTranslations("reviews");
  const format = useFormatter();
  const { known, member, ask } = useMember();
  const [data, setData] = useState<PlaceReviews | null | "failed">();
  const [version, setVersion] = useState(0);
  const [more, setMore] = useState<"idle" | "busy" | "end">("idle");
  const [writing, setWriting] = useState(false);

  useEffect(() => {
    if (!known) return;
    let live = true;
    loadReviews(place.id, member).then(
      (d) => live && (setData(d), setMore(d && d.items.length < REVIEWS_PAGE ? "end" : "idle")),
      () => live && setData("failed"),
    );
    return () => {
      live = false;
    };
  }, [place.id, known, member, version]);

  if (data === null) return null;
  if (data === undefined)
    return (
      <div className="space-y-2" aria-hidden>
        <div className="skeleton h-5 w-1/3" />
        <div className="skeleton h-4 w-2/3" />
      </div>
    );
  if (data === "failed") return <p className="text-sm text-muted">{t("failed")}</p>;

  const words = (rating: number) => t("stars", { rating: format.number(rating, { maximumFractionDigits: 1 }) });
  const line = (r: { rating: number; body: string | null; at: string }, extra?: ReactNode) => (
    <>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
        <Stars value={r.rating} label={words(r.rating)} />
        {format.dateTime(new Date(r.at), { dateStyle: "medium" })}
        {extra}
      </p>
      {r.body && (
        <p className="mt-1.5 leading-relaxed break-words whitespace-pre-line" dir="auto">
          {r.body}
        </p>
      )}
    </>
  );

  return (
    <section aria-labelledby="reviews">
      <h3 id="reviews" className="font-medium">
        {t("title")}
      </h3>
      {data.count > 0 ? (
        <p className="mt-1 flex flex-wrap items-center gap-x-3">
          <span className="text-2xl font-light tabular-nums">{format.number(data.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
          <Stars value={data.average} label={words(data.average)} className="size-5" />
          <span className="text-sm text-muted">{t("count", { count: data.count })}</span>
        </p>
      ) : (
        !data.mine && <p className="mt-1 text-sm text-muted">{t("none")}</p>
      )}
      {data.mine && (
        <div className="mt-3 rounded-lg border border-base-300 px-3 py-2.5">
          <p className="text-sm font-medium">{t("yours")}</p>
          {line(data.mine)}
          {data.mine.hidden && <p className="mt-2 text-sm text-error">{t("hidden")}</p>}
        </div>
      )}
      <button className="btn btn-outline mt-3 h-11 border-base-300 font-normal" onClick={() => ask(() => setWriting(true))}>
        {data.mine ? t("edit") : t("write")}
      </button>
      {data.items.length > 0 && (
        <ul className="mt-3">
          {data.items.map((r) => (
            <li key={r.id} className="border-t border-base-300 py-3">
              <p className="flex items-center gap-2.5">
                <Avatar account={r} />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <ReportButton type="review" target={r.id} label={t("report")} short className="-my-2 -me-3" />
              </p>
              {line(r)}
            </li>
          ))}
        </ul>
      )}
      {more !== "end" && data.items.length > 0 && data.items.length < data.count && (
        <button
          className="btn btn-ghost h-11 font-normal"
          disabled={more === "busy"}
          onClick={async () => {
            setMore("busy");
            try {
              const next = (await loadReviews(place.id, member, data.items.length))?.items ?? [];
              setData({ ...data, items: [...data.items, ...next.filter((n) => !data.items.some((i) => i.id === n.id))] });
              setMore(next.length < REVIEWS_PAGE ? "end" : "idle");
            } catch {
              setMore("idle");
            }
          }}
        >
          {more === "busy" && <span className="loading loading-spinner loading-sm" aria-hidden />}
          {t("more")}
        </button>
      )}
      {writing && <ReviewForm place={place.id} name={place.name} mine={data.mine} onClose={() => setWriting(false)} onSaved={() => (setWriting(false), setVersion(version + 1))} />}
    </section>
  );
}
