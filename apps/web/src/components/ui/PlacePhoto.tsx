import { useTranslations } from "next-intl";
import { OWN_PHOTO, type Photo } from "@/lib/types";

/** A photo with the credit its licence asks for. pano: the place is known to have a 360° panorama */
export function PlacePhoto({ photo, alt, className = "", eager, pano }: { photo: Photo; alt: string; className?: string; eager?: boolean; pano?: boolean }) {
  const t = useTranslations("panel");
  const Credit = photo.page ? "a" : "span";
  return (
    <figure className={`relative overflow-hidden bg-base-300 ${className}`}>
      {/* Served by Wikimedia's or Supabase's own CDN, so it is not proxied through next/image. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.src} width={photo.w} height={photo.h} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" className="size-full object-cover" />
      <figcaption className="absolute end-1.5 top-1.5 max-w-[75%] text-end">
        <Credit href={photo.page || undefined} target="_blank" rel="noreferrer" className="relative z-10 inline-block max-w-full truncate rounded bg-[#050b1c]/75 px-1.5 py-0.5 text-[11px] leading-4 text-white [a&]:hover:underline" dir="auto">
          {photo.license === OWN_PHOTO ? `© ${photo.by}` : t("photoBy", { author: photo.by, license: photo.license })}
        </Credit>
      </figcaption>
      {pano && <span className="pointer-events-none absolute start-1.5 bottom-1.5 rounded bg-primary px-1.5 py-0.5 text-xs font-medium text-primary-content">360°</span>}
    </figure>
  );
}
