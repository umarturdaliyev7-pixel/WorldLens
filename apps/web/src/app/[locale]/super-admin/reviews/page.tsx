import { notFound } from "next/navigation";
import { Filters } from "@/components/admin/Filters";
import { HideReview } from "@/components/admin/Moderation";
import { LocalTime, Pager } from "@/components/admin/ui";
import { Stars } from "@/components/ui/Stars";
import { getPathname, Link } from "@/i18n/navigation";
import { adminTranslator, allowed, offsetOf, PAGE_SIZE, staffRoles } from "@/lib/admin";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; filter?: string; page?: string }> };
interface Row {
  id: string;
  place: string;
  names: Record<string, string>;
  author: string;
  name: string;
  rating: number;
  body: string | null;
  hidden: boolean;
  reports: number;
  created_at: string;
  total: number;
}

export default async function ReviewsPage({ params, searchParams }: Props) {
  const [{ locale }, { q = "", filter = "all", page }] = await Promise.all([params, searchParams]);
  const [t, client, roles] = await Promise.all([adminTranslator(locale), serverClient(), staffRoles()]);
  if (!allowed(roles, "reviews")) notFound();
  const offset = offsetOf(page);
  const { data, error } = await client.rpc("admin_list_reviews", { p_search: q, p_filter: filter, p_limit: PAGE_SIZE, p_offset: offset });
  const rows = (data ?? []) as Row[];

  return (
    <>
      <h1 className="page-title">{t("tabs.reviews")}</h1>
      <Filters
        action={getPathname({ href: "/super-admin/reviews", locale })}
        pathname="/super-admin/reviews"
        label={t("reviews.search")}
        button={t("search")}
        q={q}
        filter={filter}
        options={[
          ["all", t("reviews.all")],
          ["text", t("reviews.withText")],
          ["hidden", t("reviews.hidden")],
        ]}
      />
      {error || !rows.length ? (
        <p className={`mt-8 ${error ? "text-error" : "text-muted"}`}>{t(error ? "loadFailed" : q || filter !== "all" ? "reviews.noMatch" : "reviews.none")}</p>
      ) : (
        <ul className="mt-6">
          {rows.map((r) => (
            <li key={r.id} className="grid gap-x-8 gap-y-3 border-t border-base-300 py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Link href={`/explore?place=${encodeURIComponent(r.place)}`} className="font-medium hover:underline">
                    {r.names[locale] ?? r.names.en}
                  </Link>
                  <Stars value={r.rating} label={String(r.rating)} />
                  {r.hidden && <span className="text-sm text-error">{t("reviews.isHidden")}</span>}
                  {r.reports > 0 && (
                    <Link href="/super-admin/reports" className="text-sm text-primary hover:underline">
                      {t("reviews.reported", { count: Number(r.reports) })}
                    </Link>
                  )}
                </p>
                <p className="mt-1 text-sm text-muted">
                  <Link href={{ pathname: "/super-admin/users", query: { q: r.name } }} className="hover:underline">
                    {r.name}
                  </Link>
                  , <LocalTime date={r.created_at} />
                </p>
                {r.body && (
                  <p className="mt-2 max-w-prose leading-relaxed break-words whitespace-pre-line" dir="auto">
                    {r.body}
                  </p>
                )}
              </div>
              <div className="space-y-3">
                <HideReview id={r.id} hidden={r.hidden} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager offset={offset} size={PAGE_SIZE} total={Number(rows[0]?.total ?? 0)} href={{ pathname: "/super-admin/reviews", query: { ...(q && { q }), ...(filter !== "all" && { filter }) } }} />
    </>
  );
}
