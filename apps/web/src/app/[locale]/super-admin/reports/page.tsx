import { notFound } from "next/navigation";
import { CloseReport } from "@/components/admin/Moderation";
import { LocalTime, Pager } from "@/components/admin/ui";
import { Stars } from "@/components/ui/Stars";
import { Link } from "@/i18n/navigation";
import { adminTranslator, allowed, offsetOf, PAGE_SIZE, staffRoles } from "@/lib/admin";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ filter?: string; page?: string }> };
interface Row {
  target_type: "review" | "destination" | "list";
  target_id: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  resolved_at: string | null;
  first_at: string;
  notes: { category: "spam"; note: string; name: string | null; at: string }[];
  /** null when it was deleted in the meantime */
  subject: { place?: string; names?: Record<string, string>; id?: string; name?: string; author?: string; rating?: number; body?: string | null; hidden?: boolean; list?: string; slug?: string; shared?: boolean } | null;
  total: number;
}

export default async function ReportsPage({ params, searchParams }: Props) {
  const [{ locale }, { filter, page }] = await Promise.all([params, searchParams]);
  const [t, client, roles] = await Promise.all([adminTranslator(locale), serverClient(), staffRoles()]);
  if (!allowed(roles, "reports")) notFound();
  const open = filter !== "closed";
  const offset = offsetOf(page);
  const { data, error } = await client.rpc("admin_list_reports", { p_open: open, p_limit: PAGE_SIZE, p_offset: offset });
  const rows = (data ?? []) as Row[];

  const subject = (r: Row) => {
    const s = r.subject;
    if (!s) return <p className="text-muted">{t("reports.gone")}</p>;
    const author = s.name && (
      <Link href={{ pathname: "/super-admin/users", query: { q: s.name } }} className="hover:underline">
        {s.name}
      </Link>
    );
    if (r.target_type === "list")
      return (
        <p className="font-medium">
          {s.shared ? (
            <Link href={`/shared/${s.slug}`} className="hover:underline">
              {s.list}
            </Link>
          ) : (
            s.list
          )}
          <span className="block text-sm font-normal text-muted">
            {author}
            {!s.shared && `, ${t("reports.notShared")}`}
          </span>
        </p>
      );
    const place = (
      <Link href={`/explore?place=${encodeURIComponent(s.place!)}`} className="font-medium hover:underline">
        {s.names?.[locale] ?? s.names?.en}
      </Link>
    );
    if (r.target_type === "destination")
      return (
        <p className="flex flex-wrap items-center gap-x-5">
          {place}
          {allowed(roles, "places") && (
            <Link href={`/super-admin/places/${s.id}`} className="link inline-flex min-h-11 items-center text-sm text-primary underline-offset-4">
              {t("reports.edit")}
            </Link>
          )}
        </p>
      );
    return (
      <>
        <p className="flex flex-wrap items-center gap-x-4">
          {place}
          <Stars value={s.rating!} label={String(s.rating)} />
          <span className="text-sm text-muted">{author}</span>
          {s.hidden && <span className="text-sm text-error">{t("reviews.isHidden")}</span>}
        </p>
        {s.body && (
          <p className="mt-2 max-w-prose leading-relaxed break-words whitespace-pre-line" dir="auto">
            {s.body}
          </p>
        )}
      </>
    );
  };

  return (
    <>
      <h1 className="page-title">{t("tabs.reports")}</h1>
      <div className="mt-6 flex flex-wrap gap-1">
        {([true, false] as const).map((o) => (
          <Link key={String(o)} href={{ pathname: "/super-admin/reports", query: o ? {} : { filter: "closed" } }} aria-current={o === open ? "true" : undefined} className="flex min-h-11 items-center rounded-full px-4 text-sm hover:bg-base-300/60 aria-[current=true]:bg-base-300">
            {t(o ? "reports.open" : "reports.closed")}
          </Link>
        ))}
      </div>
      {error || !rows.length ? (
        <p className={`mt-8 ${error ? "text-error" : "text-muted"}`}>{t(error ? "loadFailed" : open ? "reports.none" : "reports.noneClosed")}</p>
      ) : (
        <ul className="mt-6">
          {rows.map((r) => (
            <li key={`${r.target_type}${r.target_id}${r.resolved_at}`} className="border-t border-base-300 py-6">
              <p className="text-sm text-muted">{t(`reports.types.${r.target_type}`)}</p>
              <div className="mt-1">{subject(r)}</div>
              <ul className="mt-4 space-y-2 border-s-2 border-base-300 ps-4">
                {r.notes.map((n, i) => (
                  <li key={i} className="max-w-prose">
                    <span className="font-medium">{t(`reports.categories.${n.category}`)}</span>
                    {n.note && (
                      <span className="block leading-relaxed break-words whitespace-pre-line" dir="auto">
                        {n.note}
                      </span>
                    )}
                    <span className="block text-sm text-muted">
                      {n.name && `${n.name}, `}
                      <LocalTime date={n.at} />
                    </span>
                  </li>
                ))}
              </ul>
              {r.status === "OPEN" ? (
                <CloseReport type={r.target_type} target={r.target_id} />
              ) : (
                <p className={`mt-4 text-sm ${r.status === "RESOLVED" ? "text-secondary" : "text-muted"}`}>
                  {t(`reports.state.${r.status}`)}, <LocalTime date={r.resolved_at!} />
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager offset={offset} size={PAGE_SIZE} total={Number(rows[0]?.total ?? 0)} href={{ pathname: "/super-admin/reports", query: open ? {} : { filter: "closed" } }} />
    </>
  );
}
