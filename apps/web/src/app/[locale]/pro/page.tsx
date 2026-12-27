import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Offers, type Offer } from "@/components/account/Offers";
import { Footer } from "@/components/layout/Footer";
import { hasAssistant } from "@/lib/assistant/available";
import { billingState } from "@/lib/billing";
import { formatMinor } from "@/lib/money";
import { hasRoads } from "@/lib/roads";
import { getSettings } from "@/lib/settings";

type Props = { params: Promise<{ locale: string }> };

const ROWS = [
  ["globe", "included", "included"],
  ["panorama", "included", "included"],
  ["layers", "notIncluded", "included"],
  ["stats", "notIncluded", "included"],
  ["ads", "notIncluded", "included"],
  ["collections", "limited", "unlimited"],
  ["planner", "basic", "advanced"],
  ["ai", "notIncluded", "included", hasAssistant ? undefined : "soon"],
  ["routes", "notIncluded", "included", hasRoads ? undefined : "soon"],
] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "pro" });
  return { title: { absolute: t("title") }, description: t("body") };
}

export default async function ProPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tb, format, { prices, questions }] = await Promise.all([getTranslations("pro"), getTranslations("billing"), getFormatter(), getSettings()]);
  const saves = prices ? Math.floor(100 - (100 * prices.year) / (12 * prices.month)) : 0;
  const offers: Offer[] = prices
    ? [
        { interval: "month", price: t("perMonth", { price: formatMinor(prices.month, prices.currency, locale) }) },
        { interval: "year", price: t("perYear", { price: formatMinor(prices.year, prices.currency, locale) }), note: saves > 0 ? tb("saves", { percent: format.number(saves / 100, { style: "percent" }) }) : undefined },
      ]
    : [];
  return (
    <>
      <div className="page max-w-4xl pt-10">
        <h1 className="page-title">{t("title")}</h1>
        <p className="mt-4 text-lg text-muted">{t("body")}</p>
        <Offers offers={offers} open={billingState(prices).open} />
        <table className="table mt-10 text-base [&_td]:py-4 [&_th]:py-4 [&_tr]:border-base-300">
          <thead className="text-base text-base-content">
            <tr>
              <th scope="col" className="ps-0 font-medium">{t("feature")}</th>
              <th scope="col" className="font-medium">{t("free")}</th>
              <th scope="col" className="font-medium text-primary">{t("proName")}</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([feature, free, pro, soon]) => (
              <tr key={feature}>
                <th scope="row" className="ps-0 font-normal">
                  {t(feature)}
                  {soon && <span className="block text-sm text-muted">{t(soon)}</span>}
                </th>
                <td className="text-muted">{hasAssistant && feature === "ai" ? t("questions", { count: questions.free }) : t(free)}</td>
                <td>{hasAssistant && feature === "ai" ? t("questions", { count: questions.pro }) : t(pro)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Footer />
    </>
  );
}
