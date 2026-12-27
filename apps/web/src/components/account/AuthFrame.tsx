import type { ReactNode } from "react";
import { getLocale } from "next-intl/server";
import { PlacePhoto } from "@/components/ui/PlacePhoto";
import { getGeo } from "@/lib/geo-server";

/** The form on one side, a real place worth logging in for on the other. */
export async function AuthFrame({ title, intro, place: id, children }: { title: string; intro?: string; place: string; children: ReactNode }) {
  const { places } = await getGeo(await getLocale());
  const place = places.find((p) => p.id === id) ?? places[0];
  return (
    <div className="page grid gap-16 pt-6 pb-20 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)] lg:pt-8">
      <div className="max-w-md">
        <h1 className="text-3xl leading-tight font-light sm:text-4xl">{title}</h1>
        {intro && <p className="mt-3 leading-relaxed text-muted">{intro}</p>}
        <div className="mt-8">{children}</div>
      </div>
      <div className="relative hidden lg:block">
        <PlacePhoto photo={place.img} alt="" eager className="h-full max-h-[46rem] min-h-[34rem] rounded-box" />
        <p className="absolute inset-x-0 bottom-0 rounded-b-box bg-linear-to-t from-[#050b1c]/90 to-transparent px-6 pt-20 pb-5">
          <span className="block text-xl">{place.name}</span>
          <span className="text-sm text-white/80">{place.countryName}</span>
        </p>
      </div>
    </div>
  );
}
