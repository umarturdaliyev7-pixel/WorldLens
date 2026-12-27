import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SavedPlaces } from "@/components/explore/SavedPlaces";
import { MyLists } from "@/components/lists/MyLists";
import { Journal } from "@/components/visits/Journal";
import { RecentList } from "@/components/home/RecentList";
import { AdSlot } from "@/components/layout/AdSlot";
import { Footer } from "@/components/layout/Footer";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "trips" });
  return { title: t("title") };
}

export default async function MyTripsPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const [t, th] = await Promise.all([getTranslations("trips"), getTranslations("home")]);
  return (
    <>
      <div className="page pt-10">
        <h1 className="page-title">{t("title")}</h1>
        <p className="mt-3 text-muted">{t("body")}</p>
        <AdSlot className="mt-8" />
        <Journal />
        <MyLists />
        <section className="mt-16">
          <h2 className="section-title">{t("savedTitle")}</h2>
          <SavedPlaces />
        </section>
        <section className="mt-16">
          <h2 className="section-title">{th("recentTitle")}</h2>
          <RecentList limit={24} clearable />
        </section>
      </div>
      <Footer />
    </>
  );
}
