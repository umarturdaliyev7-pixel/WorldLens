import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Notifications } from "@/components/account/Notifications";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "news" });
  return { title: t("title"), robots: { index: false } };
}

/** proxy.ts lets only signed-in visitors reach this page. */
export default async function NotificationsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("news");
  return (
    <div className="page max-w-3xl pt-10 pb-24">
      <h1 className="page-title">{t("title")}</h1>
      <Notifications />
    </div>
  );
}
