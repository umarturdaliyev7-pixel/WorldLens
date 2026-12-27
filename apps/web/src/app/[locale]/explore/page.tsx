import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { preconnect } from "react-dom";
import { Explorer } from "@/components/explore/Explorer";
import { hasAssistant } from "@/lib/assistant/available";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "nav" });
  return { title: t("explore") };
}

export default async function ExplorePage({ params }: Props) {
  setRequestLocale((await params).locale);
  // The first connection to the servers of the satellite pictures takes seconds from far away
  for (const host of ["https://tiles.maps.eox.at", "https://gibs.earthdata.nasa.gov"]) preconnect(host, { crossOrigin: "anonymous" });
  return (
    <Suspense fallback={<div className="h-dvh" />}>
      <Explorer assistant={hasAssistant} />
    </Suspense>
  );
}
