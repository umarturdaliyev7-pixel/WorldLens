import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthFrame } from "@/components/account/AuthFrame";
import { ForgotForm } from "@/components/account/AuthForms";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "account" });
  return { title: t("forgotTitle"), robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("account");
  return (
    <AuthFrame title={t("forgotTitle")} intro={t("forgotBody")} place="Q5788">
      <ForgotForm />
    </AuthFrame>
  );
}
