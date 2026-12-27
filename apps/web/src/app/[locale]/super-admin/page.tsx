import { getFormatter } from "next-intl/server";
import { GrowthChart } from "@/components/admin/GrowthChart";
import { ImportPlaces } from "@/components/admin/ui";
import { Link } from "@/i18n/navigation";
import { adminTranslator, allowed, staffRoles } from "@/lib/admin";
import { startingPlaces } from "@/lib/geo-server";
import { formatMinor } from "@/lib/money";
import { serverClient } from "@/lib/supabase/server";

interface Visited {
  names: Record<string, string>;
  visits: number;
}
interface Stats {
  users: number;
  new_users: number;
  active_users: number;
  suspended: number;
  pro: number;
  published: number;
  drafts: number;
  saved: number;
  revenue: { currency: string; minor: number }[] | null;
  reviews?: number;
  open_reports?: number;
  /** New members on each of the last thirty days */
  growth?: { day: string; count: number }[];
  top_countries?: Visited[];
  top_places: Visited[];
}
const LINKS: [keyof Stats, string | null][] = [
  ["users", "/super-admin/users"],
  ["new_users", null],
  ["active_users", null],
  ["suspended", "/super-admin/users?filter=suspended"],
  ["pro", "/super-admin/users?filter=pro"],
  ["published", "/super-admin/places"],
  ["drafts", null],
  ["saved", null],
  ["reviews", "/super-admin/reviews"],
  ["open_reports", "/super-admin/reports"],
];
const TAB_OF = { users: "users", places: "places", reviews: "reviews", reports: "reports" } as const;

export default async function Dashboard({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, format, client, roles] = await Promise.all([adminTranslator(locale), getFormatter(), serverClient(), staffRoles()]);
  const [{ data }, starting] = await Promise.all([client.rpc("admin_stats"), client.from("destinations").select("id", { count: "exact", head: true }).not("wikidata_id", "is", null)]);
  const stats = data as Stats | null;
  const editor = allowed(roles, "places");
  const top = (title: string, rows: Visited[]) => (
    <section>
      <h2 className="text-xl">{title}</h2>
      {rows.length ? (
        <ol className="mt-3">
          {rows.map((p, i) => (
            <li key={i} className="flex min-h-11 items-center justify-between gap-4 border-t border-base-300">
              <span className="truncate">{p.names[locale] ?? p.names.en}</span>
              <span className="text-muted tabular-nums">{format.number(p.visits)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-muted">{t("stats.noVisits")}</p>
      )}
    </section>
  );
  return (
    <>
      <h1 className="page-title">{t("title")}</h1>
      {editor && starting.count === 0 && (
        <div className="mt-8">
          <ImportPlaces count={startingPlaces.length} />
        </div>
      )}
      {!stats ? (
        <p className="mt-8 text-error">{t("loadFailed")}</p>
      ) : (
        <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-[3fr_2fr]">
          <dl className="grid grid-cols-2 content-start sm:grid-cols-3">
            {LINKS.filter(([key]) => stats[key] !== undefined).map(([key, href]) => (
              <div key={key} className="relative flex flex-col-reverse justify-end border-t border-base-300 py-4 pe-4">
                <dt className="text-sm text-muted">
                  {href && allowed(roles, TAB_OF[/super-admin\/(\w+)/.exec(href)![1] as "users"]) ? (
                    <Link href={href} className="after:absolute after:inset-0 hover:underline">
                      {t(`stats.${key as "users"}`)}
                    </Link>
                  ) : (
                    t(`stats.${key as "users"}`)
                  )}
                </dt>
                <dd className="text-3xl font-light tabular-nums">{format.number(stats[key] as number)}</dd>
              </div>
            ))}
            {stats.revenue && (
              <div className="flex flex-col-reverse justify-end border-t border-base-300 py-4 pe-4">
                <dt className="text-sm text-muted">{t("stats.revenue")}</dt>
                <dd className={stats.revenue.length ? "text-3xl font-light tabular-nums" : "py-1.5 text-lg text-muted"}>
                  {stats.revenue.length ? stats.revenue.map((r) => formatMinor(Number(r.minor), r.currency, locale)).join(" + ") : t("stats.noRevenue")}
                </dd>
              </div>
            )}
          </dl>
          {stats.growth && (
            <section>
              <h2 className="text-xl">{t("stats.growth")}</h2>
              <GrowthChart days={stats.growth} />
            </section>
          )}
          {top(t("stats.topPlaces"), stats.top_places)}
          {stats.top_countries && top(t("stats.topCountries"), stats.top_countries)}
        </div>
      )}
    </>
  );
}
