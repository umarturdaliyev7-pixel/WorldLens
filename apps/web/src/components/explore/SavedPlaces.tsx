"use client";
import { useTranslations } from "next-intl";
import { PlaceCard } from "@/components/home/PlaceCard";
import { Icon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";
import { savedPlaces, toggleSaved } from "@/lib/store";
import { useGeo } from "@/lib/use-geo";

export function SavedPlaces() {
  const t = useTranslations();
  const ids = savedPlaces.use();
  const { geo } = useGeo(ids.length > 0);
  if (!ids.length)
    return (
      <>
        <p className="mt-3 text-muted">{t("trips.savedEmpty")}</p>
        <Link href="/explore" className="btn btn-primary mt-5 font-medium">
          {t("hero.start")}
        </Link>
      </>
    );
  if (!geo) return <div className="skeleton mt-5 h-52 w-full" aria-hidden />;
  return (
    <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
      {ids.flatMap((id) => {
        const place = geo.places.find((p) => p.id === id);
        return place
          ? [
              <PlaceCard key={id} place={place}>
                <button className="btn btn-circle absolute start-2 top-2 z-10 size-10 border-0 bg-[#050b1c]/75" aria-label={t("trips.remove", { name: place.name })} onClick={() => toggleSaved(id)}>
                  <Icon name="close" className="size-4" />
                </button>
              </PlaceCard>,
            ]
          : [];
      })}
    </div>
  );
}
