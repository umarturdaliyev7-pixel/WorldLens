import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PlaceCard } from "@/components/home/PlaceCard";
import { AdSlot } from "@/components/layout/AdSlot";
import { Footer } from "@/components/layout/Footer";
import { RouteMap } from "@/components/lists/RouteMap";
import { dayDate, planDates } from "@/lib/calendar";
import { ReportButton } from "@/components/ui/ReportButton";
import { getGeo } from "@/lib/geo-server";
import type { List } from "@/lib/lists";
import { pathLength } from "@/lib/route";
import { hasSupabase, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";

type Props = { params: Promise<{ locale: string; slug: string }> };
type Shared = Omit<List, "id" | "version" | "is_public"> & { by: string };

/** Always asked anew, so a link stops working the moment its owner turns it off. */
const getShared = cache(async (slug: string): Promise<Shared | null> => {
  if (!hasSupabase || !/^[0-9a-f]{32}$/.test(slug)) return null;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/shared_list`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_slug: slug }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Supabase answered ${res.status}`);
  return res.json();
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const [list, t] = await Promise.all([getShared(slug), getTranslations({ locale, namespace: "lists" })]);
  // Only people with the link should find it.
  return list ? { title: list.name, description: t("by", { name: list.by }), robots: { index: false } } : {};
}

export default async function SharedPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [list, geo, t, tr, format] = await Promise.all([getShared(slug), getGeo(locale), getTranslations("lists"), getTranslations("report"), getFormatter()]);
  if (!list) notFound();
  const places = new Map(geo.places.map((p) => [p.id, p]));
  const items = list.items.flatMap((item) => {
    const place = places.get(item.place);
    return place ? [{ ...item, place }] : [];
  });
  const total = pathLength(items.map((i) => i.place));
  const days = list.days ?? 1;
  const note = (text: string) =>
    text && (
      <p className="mt-2 text-sm leading-relaxed whitespace-pre-line" dir="auto">
        {text}
      </p>
    );

  return (
    <>
      <div className="page pt-10">
        <h1 className="page-title break-words">{list.name}</h1>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-muted">
          <span>{t("by", { name: list.by })}</span>
          {list.kind === "trip" && <span>{list.start_date ? planDates(format, list.start_date, days) : t("days", { count: days })}</span>}
          <span>{t("places", { count: items.length })}</span>
          {list.kind === "trip" && total > 0 && <span>{t("distance", { distance: format.number(total, { style: "unit", unit: "kilometer", maximumFractionDigits: total < 10 ? 1 : 0 }) })}</span>}
        </p>
        <AdSlot className="mt-8" />
        {list.kind === "trip" ? (
          <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="space-y-12 max-lg:order-last">
              {Array.from({ length: days }, (_, i) => i + 1).map((day) => (
                <section key={day}>
                  <h2 className="flex flex-wrap items-baseline gap-x-3 text-xl">
                    {t("day", { number: day })}
                    {list.start_date && <span className="text-base text-muted">{format.dateTime(dayDate(list.start_date, day), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</span>}
                  </h2>
                  {items.some((i) => i.day === day) ? (
                    <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
                      {items.map((i, n) => i.day === day && <PlaceCard key={n} place={i.place} number={n + 1}>{note(i.note)}</PlaceCard>)}
                    </div>
                  ) : (
                    <p className="mt-3 text-muted">{t("freeDay")}</p>
                  )}
                </section>
              ))}
            </div>
            <aside>
              <RouteMap stops={items.map((i) => i.place)} className="lg:sticky lg:top-6" />
            </aside>
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
            {items.map((i) => (
              <PlaceCard key={i.place.id} place={i.place}>
                {note(i.note)}
              </PlaceCard>
            ))}
          </div>
        )}
        <ReportButton type="list" target={slug} label={tr("list")} className="mt-10" />
      </div>
      <Footer />
    </>
  );
}
