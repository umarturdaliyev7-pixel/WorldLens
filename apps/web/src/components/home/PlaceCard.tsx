import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { PlacePhoto } from "@/components/ui/PlacePhoto";
import { Star } from "@/components/ui/Stars";
import { Link } from "@/i18n/navigation";
import type { Place } from "@/lib/types";

export function PlaceCard({ place, href = `/explore?place=${place.id}`, ratio = "aspect-4/3", className = "", number, children }: { place: Place; href?: string; ratio?: string; className?: string; number?: number; children?: ReactNode }) {
  const t = useTranslations("reviews");
  const format = useFormatter();
  return (
    <article className={`group relative flex min-w-0 flex-col ${className}`}>
      <PlacePhoto photo={place.img} alt="" className={`rounded-box ${ratio}`} pano={Boolean(place.pano)} />
      <h3 className="mt-3 leading-snug font-medium">
        {number && <span className="me-2 inline-grid size-6 place-items-center rounded-full bg-primary align-middle text-xs text-primary-content tabular-nums">{number}</span>}
        <Link href={href} className="after:absolute after:inset-0 group-hover:underline">
          {place.name}
        </Link>
      </h3>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
        {place.countryName}
        {place.rating && (
          <span className="inline-flex items-center gap-1">
            <Star className="size-3.5 text-primary" />
            {t("card", { rating: format.number(place.rating.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), count: place.rating.count })}
          </span>
        )}
      </p>
      {children}
    </article>
  );
}
