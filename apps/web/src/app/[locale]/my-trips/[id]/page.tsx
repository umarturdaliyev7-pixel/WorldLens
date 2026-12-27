import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ListEditor } from "@/components/lists/ListEditor";
import { Link } from "@/i18n/navigation";
import { hasRoads } from "@/lib/roads";

type Props = { params: Promise<{ locale: string; id: string }> };

// Every address holds the same frame, so there is nothing to keep for each of them.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "trips" });
  return { title: t("title"), robots: { index: false } };
}

/** proxy.ts lets only signed-in visitors reach this page; the list itself comes with their own rights. */
export default async function ListPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("trips");
  return (
    <div className="page pt-6 pb-24">
      <p className="mb-4">
        <Link href="/my-trips" className="link inline-block py-2 text-primary">
          {t("title")}
        </Link>
      </p>
      <ListEditor id={id} hasRoads={hasRoads} />
    </div>
  );
}
