import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { PlaceCard } from "@/components/home/PlaceCard";
import { AdSlot } from "@/components/layout/AdSlot";
import { Footer } from "@/components/layout/Footer";
import { getGeo, readershipPeriod } from "@/lib/geo-server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "list" });
  return { title: t("popularTitle") };
}

export default async function PopularPlacesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, th, format] = await Promise.all([getTranslations("list"), getTranslations("home"), getFormatter()]);
  return (
    <>
      <div className="page pt-10">
        <h1 className="page-title">{t("popularTitle")}</h1>
        <p className="mt-3 text-muted">{t("popularBody", { month: readershipPeriod(locale) })}</p>
        <AdSlot className="mt-8" />
        <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
          {(await getGeo(locale)).places
            .filter((p) => p.views > 0)
            .slice(0, 48)
            .map((p) => (
              <PlaceCard key={p.id} place={p}>
                <p className="mt-1 text-sm text-muted">{th("readers", { count: format.number(p.views, { notation: "compact" }) })}</p>
              </PlaceCard>
            ))}
        </div>
      </div>
      <Footer />
    </>
  );
}
