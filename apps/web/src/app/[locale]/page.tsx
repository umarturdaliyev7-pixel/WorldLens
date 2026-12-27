import { useFormatter, useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Hero } from "@/components/home/Hero";
import { PlaceCard } from "@/components/home/PlaceCard";
import { RecentList } from "@/components/home/RecentList";
import { Recommended } from "@/components/home/Recommended";
import { Footer } from "@/components/layout/Footer";
import { Flag } from "@/components/ui/Flag";
import { Link } from "@/i18n/navigation";
import { getGeo, readershipPeriod } from "@/lib/geo-server";
import { panoramaHref } from "@/lib/panorama";
import { CATEGORIES, type Category, type Place } from "@/lib/types";

/** Ignore places with too few readers for a percentage to mean anything. */
const MIN_READERS = 8000;

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("home");
  const tp = useTranslations("panorama");
  const format = useFormatter();
  const { countries, places } = use(getGeo(locale));
  const month = readershipPeriod(locale);

  const trending = places
    .filter((p) => p.views >= MIN_READERS && p.trend > 0)
    .sort((a, b) => b.trend - a.trend)
    .slice(0, 5);
  const picks = places.filter((p) => p.featured).slice(0, 8);
  const landmarks = places.filter((p) => (p.category === "landmark" || p.category === "architecture") && !trending.includes(p)).slice(0, 6);
  const panoramas = places.filter((p) => p.pano).slice(0, 4);
  const used = new Set([...trending, ...landmarks]);
  const starters = Object.fromEntries(CATEGORIES.map((c) => [c, places.filter((p) => p.category === c && !used.has(p)).slice(0, 4)])) as Record<Category, Place[]>;

  return (
    <>
      <Hero />

      <section className="page mt-20">
        <h2 className="section-title">{t("trendingTitle")}</h2>
        <p className="mt-2 text-muted">{t("trendingBody", { month })}</p>
        <div className="mt-6 grid gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-4 lg:grid-rows-2 lg:gap-x-6">
          {trending.map((p, i) => (
            <PlaceCard key={p.id} place={p} ratio={i === 0 ? "aspect-4/3 lg:aspect-auto lg:min-h-0 lg:flex-1" : undefined} className={i === 0 ? "sm:col-span-2 lg:row-span-2" : ""}>
              <p className="mt-1 text-sm text-secondary">
                {format.number(p.trend / 100, { style: "percent", signDisplay: "always" })}
                <span className="ms-2 text-muted">{t("readers", { count: format.number(p.views, { notation: "compact" }) })}</span>
              </p>
            </PlaceCard>
          ))}
        </div>
      </section>

      {picks.length > 0 && (
        <section className="page mt-24">
          <h2 className="section-title">{t("picksTitle")}</h2>
          <p className="mt-2 text-muted">{t("picksBody")}</p>
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-4 lg:gap-x-6">
            {picks.map((p) => (
              <PlaceCard key={p.id} place={p} />
            ))}
          </div>
        </section>
      )}

      <section className="page mt-24">
        <h2 className="section-title">{tp("title")}</h2>
        <p className="mt-2 text-muted">{tp("short")}</p>
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-4 lg:gap-x-6">
          {panoramas.map((p) => (
            <PlaceCard key={p.id} place={p} href={panoramaHref(p, p.id)} />
          ))}
        </div>
        <Link href="/panorama" className="btn mt-8 border-base-300 bg-transparent font-normal">
          {tp("known")}
        </Link>
      </section>

      <section className="page mt-24">
        <h2 className="section-title">{t("countriesTitle")}</h2>
        <p className="mt-2 text-muted">{t("countriesBody")}</p>
        <ul className="mt-6 columns-1 gap-x-10 sm:columns-2 lg:columns-3">
          {countries.slice(0, 18).map((c) => (
            <li key={c.id} className="break-inside-avoid border-b border-base-300">
              <Link href={`/explore?country=${c.id}`} className="flex min-h-14 items-center gap-3.5 hover:text-primary">
                <Flag code={c.id} className="w-8" />
                <span className="flex-1 truncate">{c.name}</span>
                <span className="text-sm text-muted tabular-nums">{format.number(c.views, { notation: "compact" })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="page mt-24">
        <h2 className="section-title">{t("landmarksTitle")}</h2>
        <p className="mt-2 text-muted">{t("landmarksBody")}</p>
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-6 lg:gap-x-6">
          {landmarks.map((p, i) => (
            <PlaceCard key={p.id} place={p} ratio={i < 2 ? "aspect-4/3 lg:aspect-16/9" : "aspect-4/3 lg:aspect-square"} className={i < 2 ? "lg:col-span-3" : i < 6 ? "lg:col-span-3 xl:col-span-3" : ""} />
          ))}
        </div>
        <Link href="/destinations" className="btn mt-8 border-base-300 bg-transparent font-normal">
          {t("seeAll")}
        </Link>
      </section>

      <section className="page mt-24">
        <h2 className="section-title">{t("recTitle")}</h2>
        <Recommended starters={starters} />
      </section>

      <section className="page mt-24">
        <h2 className="section-title">{t("recentTitle")}</h2>
        <RecentList />
      </section>

      <section className="page mt-24">
        <div className="flex flex-col items-start gap-6 border-y border-primary/35 py-12 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="section-title">{t("proTitle")}</h2>
            <p className="mt-3 leading-relaxed text-muted">{t("proBody")}</p>
          </div>
          <Link href="/pro" className="btn btn-primary h-12 px-6 text-base font-medium">
            {t("proCta")}
          </Link>
        </div>
      </section>
      <Footer />
    </>
  );
}
