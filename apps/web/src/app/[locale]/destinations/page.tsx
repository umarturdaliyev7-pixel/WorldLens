import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DestinationBrowser } from "@/components/explore/DestinationBrowser";
import { AdSlot } from "@/components/layout/AdSlot";
import { Footer } from "@/components/layout/Footer";
import { getGeo } from "@/lib/geo-server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "list" });
  return { title: t("title") };
}

export default async function DestinationsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("list");
  const { places } = await getGeo(locale);
  return (
    <>
      <div className="page pt-10">
        <h1 className="page-title">{t("title")}</h1>
        <p className="mt-3 text-muted">{t("body", { places: places.length, countries: new Set(places.map((p) => p.country)).size })}</p>
        <AdSlot className="mt-8" />
        <DestinationBrowser first={places.slice(0, 24)} total={places.length} />
      </div>
      <Footer />
    </>
  );
}
