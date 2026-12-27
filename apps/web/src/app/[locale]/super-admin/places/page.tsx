import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Filters } from "@/components/admin/Filters";
import { ImportPlaces, Pager } from "@/components/admin/ui";
import { getPathname, Link } from "@/i18n/navigation";
import { adminTranslator, allowed, filterText, offsetOf, PAGE_SIZE, staffRoles } from "@/lib/admin";
import { countryOptions, startingPlaces } from "@/lib/geo-server";
import { serverClient } from "@/lib/supabase/server";
import type { Category } from "@/lib/types";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; filter?: string; page?: string; country?: string }> };
const FILTERS = ["all", "PUBLISHED", "DRAFT", "ARCHIVED", "panorama"] as const;

export default async function PlacesPage({ params, searchParams }: Props) {
  const [{ locale }, { q = "", filter: wanted, page, country }] = await Promise.all([params, searchParams]);
  const [t, tc, client, roles] = await Promise.all([adminTranslator(locale), getTranslations("categories"), serverClient(), staffRoles()]);
  if (!allowed(roles, "places")) notFound();
  const filter = FILTERS.find((f) => f === wanted) ?? "all";
  const offset = offsetOf(page);

  let query = client.from("destinations").select("id,names,country_id,category_id,status,destination_images(url)", { count: "exact" });
  if (filter === "panorama") query = query.eq("has_panorama", true);
  else if (filter !== "all") query = query.eq("status", filter);
  if (country) query = query.eq("country_id", country);
  const text = filterText(q);
  if (text) query = query.or(["en", "uz", "ru"].map((l) => `names->>${l}.ilike."%${text}%"`).join(","));
  const [{ data, error, count }, starting] = await Promise.all([
    query.order("updated_at", { ascending: false }).order("popularity", { ascending: false }).range(offset, offset + PAGE_SIZE - 1),
    client.from("destinations").select("id", { count: "exact", head: true }).not("wikidata_id", "is", null),
  ]);
  const countries = new Map(countryOptions(locale).map((c) => [c.id, c.name]));
  const pathname = "/super-admin/places";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">{t("tabs.places")}</h1>
        <Link href={`${pathname}/new`} className="btn btn-primary h-12 px-6 text-base font-medium">
          {t("places.add")}
        </Link>
      </div>
      {starting.count === 0 && (
        <div className="mt-8">
          <ImportPlaces count={startingPlaces.length} />
        </div>
      )}
      {country && (
        <p className="mt-6 flex flex-wrap items-center gap-x-5">
          <span className="text-xl">{countries.get(country) ?? country}</span>
          <Link href={pathname} className="link inline-flex min-h-11 items-center text-sm text-primary underline-offset-4">
            {t("places.allCountries")}
          </Link>
        </p>
      )}
      <Filters keep={country ? { country } : undefined} action={getPathname({ href: pathname, locale })} pathname={pathname} label={t("searchPlaces")} button={t("search")} q={q} filter={filter} options={FILTERS.map((f) => [f, t(`places.${f}`)])} />
      {error || !data?.length ? (
        <p className={`mt-8 ${error ? "text-error" : "text-muted"}`}>{error ? t("loadFailed") : t("nothing")}</p>
      ) : (
        <ul className="mt-6">
          {data.map((p) => (
            <li key={p.id} className="relative flex items-center gap-4 border-t border-base-300 py-3 hover:bg-base-200">
              {/* eslint-disable-next-line @next/next/no-img-element -- already a small file on a CDN */}
              {p.destination_images[0] ? <img src={p.destination_images[0].url} alt="" loading="lazy" className="h-14 w-20 rounded object-cover" /> : <span className="h-14 w-20 rounded bg-base-300" />}
              <div className="min-w-0 flex-1">
                <Link href={`${pathname}/${p.id}`} className="block truncate font-medium after:absolute after:inset-0 hover:underline">
                  {p.names[locale] ?? p.names.en}
                </Link>
                <p className="truncate text-sm text-muted">
                  {countries.get(p.country_id.trim())}, {tc(p.category_id as Category)}
                </p>
              </div>
              <span className={`text-sm whitespace-nowrap ${p.status === "PUBLISHED" ? "text-secondary" : "text-muted"}`}>{t(`places.${p.status as "DRAFT"}`)}</span>
            </li>
          ))}
        </ul>
      )}
      <Pager offset={offset} size={PAGE_SIZE} total={count ?? 0} href={{ pathname, query: { ...(q && { q }), ...(filter !== "all" && { filter }) } }} />
    </>
  );
}
