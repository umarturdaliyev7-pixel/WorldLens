import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthFrame } from "@/components/account/AuthFrame";
import { RegisterForm } from "@/components/account/AuthForms";
import { countryOptions } from "@/lib/geo-server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "account" });
  return { title: t("registerTitle"), robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("account");
  return (
    <AuthFrame title={t("registerTitle")} intro={t("registerIntro")} place="Q676203">
      <RegisterForm countries={countryOptions(locale)} />
    </AuthFrame>
  );
}
