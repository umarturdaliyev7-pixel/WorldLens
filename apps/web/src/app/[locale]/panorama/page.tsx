import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { PanoramaExplorer } from "@/components/panorama/PanoramaExplorer";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "panorama" });
  return { title: t("title"), description: t("intro") };
}

export default async function PanoramaPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return (
    <Suspense fallback={<div className="h-dvh" />}>
      <PanoramaExplorer />
    </Suspense>
  );
}
