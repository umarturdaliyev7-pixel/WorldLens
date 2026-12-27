import { notFound } from "next/navigation";
import { LocalTime, Pager } from "@/components/admin/ui";
import { adminTranslator, allowed, offsetOf, PAGE_SIZE, staffRoles } from "@/lib/admin";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> };
interface Entry {
  id: number;
  actor: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  target_name: string | null;
  details: Record<string, unknown>;
  created_at: string;
  total: number;
}

export default async function LogPage({ params, searchParams }: Props) {
  const [{ locale }, { page }] = await Promise.all([params, searchParams]);
  const [t, client, roles] = await Promise.all([adminTranslator(locale), serverClient(), staffRoles()]);
  if (!allowed(roles, "log")) notFound();
  const offset = offsetOf(page);
  const { data, error } = await client.rpc("admin_list_log", { p_limit: PAGE_SIZE, p_offset: offset });
  const rows = (data ?? []) as Entry[];

  const about = (r: Entry): string => {
    const d = r.details;
    const role = typeof d.role === "string" ? t(`roles.${d.role as "USER"}`) : null;
    const pieces = [r.target_name, d.name, role, d.months && t("users.months", { count: Number(d.months) }), d.count, r.target_type === "setting" && r.target_id];
    return pieces.filter(Boolean).join(", ");
  };

  return (
    <>
      <h1 className="page-title">{t("tabs.log")}</h1>
      <p className="mt-3 text-muted">{t("log.body")}</p>
      {error || !rows.length ? (
        <p className={`mt-8 ${error ? "text-error" : "text-muted"}`}>{error ? t("loadFailed") : t("log.none")}</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="table text-base [&_td]:px-3 [&_td:first-child]:ps-0 [&_th]:px-3 [&_th]:font-normal [&_th:first-child]:ps-0 [&_tr]:border-base-300">
            <thead className="text-sm text-muted">
              <tr>
                <th scope="col">{t("log.when")}</th>
                <th scope="col">{t("log.who")}</th>
                <th scope="col">{t("log.what")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const key = r.action.replace(".", "_");
                return (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap"><LocalTime date={r.created_at} /></td>
                    <td>{r.actor}</td>
                    <td>
                      {t.has(`log.actions.${key}` as "log.actions.place_add") ? t(`log.actions.${key}` as "log.actions.place_add") : r.action}
                      {about(r) && <span className="text-muted">: {about(r)}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager offset={offset} size={PAGE_SIZE} total={Number(rows[0]?.total ?? 0)} href={{ pathname: "/super-admin/log", query: {} }} />
    </>
  );
}
