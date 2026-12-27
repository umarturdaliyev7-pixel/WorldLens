import { notFound } from "next/navigation";
import { PlaceEditor, type EditedPlace } from "@/components/admin/PlaceEditor";
import { adminTranslator, allowed, staffRoles } from "@/lib/admin";
import { countryOptions } from "@/lib/geo-server";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ saved?: string }> };

export default async function PlacePage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const { saved } = await searchParams;
  const [t, client, roles] = await Promise.all([adminTranslator(locale), serverClient(), staffRoles()]);
  if (!allowed(roles, "places")) notFound();
  let place: EditedPlace | null = null;
  if (id !== "new") {
    if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
    const { data } = await client
      .from("destinations")
      .select("id,slug,wikidata_id,names,descriptions,category_id,country_id,latitude,longitude,is_unesco,is_featured,status,destination_images(url,width,height,author,license,source_url)")
      .eq("id", id)
      .maybeSingle();
    if (!data) notFound();
    place = data as EditedPlace;
  }
  return (
    <>
      <h1 className="page-title">{place ? t("places.editTitle") : t("places.add")}</h1>
      <PlaceEditor key={id} place={place} countries={countryOptions(locale)} justAdded={Boolean(place && saved)} />
    </>
  );
}
