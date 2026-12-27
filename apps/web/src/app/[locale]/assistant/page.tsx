import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { Assistant } from "@/components/assistant/Assistant";
import { hasAssistant } from "@/lib/assistant/available";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "assistant" });
  return { title: t("title"), description: t("body") };
}

export default async function AssistantPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("assistant");
  return (
    <div className="page flex min-h-[calc(100dvh-4.5rem)] max-w-3xl flex-col pt-10">
      <h1 className="page-title">{t("title")}</h1>
      <p className="mt-3 max-w-prose text-muted">{hasAssistant ? t("body") : t("closed")}</p>
      {hasAssistant && (
        <Suspense>
          <Assistant />
        </Suspense>
      )}
    </div>
  );
}
