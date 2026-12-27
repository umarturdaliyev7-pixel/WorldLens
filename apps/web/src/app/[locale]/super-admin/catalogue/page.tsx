import { getFormatter } from "next-intl/server";
import { notFound } from "next/navigation";
import { Flag } from "@/components/ui/Flag";
import { Link } from "@/i18n/navigation";
import { LOCALE_NAMES, type Locale } from "@/i18n/routing";
import { adminTranslator, allowed, staffRoles } from "@/lib/admin";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ filter?: string }> };
interface Catalogue {
  places: number;
  languages: { id: Locale; members: number; names: number; texts: number }[];
  countries: { id: string; names: Record<string, string>; places: number; drafts: number; panoramas: number; visits: number }[];
}
const table = "table text-base [&_td]:px-3 [&_td:first-child]:ps-0 [&_th]:px-3 [&_th]:font-normal [&_th:first-child]:ps-0 [&_tr]:border-base-300";

/** How complete the catalogue is: which countries have no places yet, and which languages miss texts. */
export default async function CataloguePage({ params, searchParams }: Props) {
  const [{ locale }, { filter }] = await Promise.all([params, searchParams]);
  const [t, format, client, roles] = await Promise.all([adminTranslator(locale), getFormatter(), serverClient(), staffRoles()]);
  if (!allowed(roles, "catalogue")) notFound();
  const { data, error } = await client.rpc("admin_catalogue");
  const catalogue = data as Catalogue | null;
  const empty = filter === "empty";
  const countries = catalogue?.countries.filter((c) => (c.places === 0) === empty) ?? [];
  const missing = (n: number) => (catalogue!.places === n ? t("catalogue.complete") : t("catalogue.missing", { count: catalogue!.places - n }));

  return (
    <>
      <h1 className="page-title">{t("tabs.catalogue")}</h1>
      {error || !catalogue ? (
        <p className="mt-8 text-error">{t("loadFailed")}</p>
      ) : (
        <>
          <section className="mt-8">
            <h2 className="section-title">{t("catalogue.languages")}</h2>
            <p className="mt-2 max-w-prose text-muted">{t("catalogue.languagesBody")}</p>
            <div className="mt-4 overflow-x-auto">
              <table className={table}>
                <thead className="text-sm text-muted">
                  <tr>
                    <th scope="col">{t("catalogue.language")}</th>
                    <th scope="col" className="text-end">{t("catalogue.members")}</th>
                    <th scope="col">{t("catalogue.names")}</th>
                    <th scope="col">{t("catalogue.texts")}</th>
                  </tr>
                </thead>
                <tbody>
                  {catalogue.languages.map((l) => (
                    <tr key={l.id}>
                      <td lang={l.id}>{LOCALE_NAMES[l.id]}</td>
                      <td className="text-end tabular-nums">{format.number(l.members)}</td>
                      <td className="whitespace-nowrap">{missing(l.names)}</td>
                      <td className="whitespace-nowrap">{missing(l.texts)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="mt-14">
            <h2 className="section-title">{t("catalogue.countries")}</h2>
            <div className="mt-4 flex flex-wrap gap-1">
              {([false, true] as const).map((e) => (
                <Link key={String(e)} href={{ pathname: "/super-admin/catalogue", query: e ? { filter: "empty" } : {} }} aria-current={e === empty ? "true" : undefined} className="flex min-h-11 items-center rounded-full px-4 text-sm hover:bg-base-300/60 aria-[current=true]:bg-base-300">
                  {t(e ? "catalogue.without" : "catalogue.with", { count: catalogue.countries.filter((c) => (c.places === 0) === e).length })}
                </Link>
              ))}
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className={table}>
                <thead className="text-sm text-muted">
                  <tr>
                    <th scope="col">{t("catalogue.country")}</th>
                    <th scope="col" className="text-end">{t("catalogue.places")}</th>
                    <th scope="col" className="text-end">{t("catalogue.drafts")}</th>
                    <th scope="col" className="text-end">{t("catalogue.panoramas")}</th>
                    <th scope="col" className="text-end">{t("catalogue.visits")}</th>
                  </tr>
                </thead>
                <tbody>
                  {countries.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link href={{ pathname: "/super-admin/places", query: { country: c.id } }} className="flex min-h-8 items-center gap-3 hover:underline">
                          <Flag code={c.id} className="w-7" />
                          {c.names[locale] ?? c.names.en}
                        </Link>
                      </td>
                      {[c.places, c.drafts, c.panoramas, c.visits].map((n, i) => (
                        <td key={i} className={`text-end tabular-nums ${n ? "" : "text-muted"}`}>
                          {format.number(n)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
