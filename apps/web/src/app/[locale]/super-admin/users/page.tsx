import { getFormatter } from "next-intl/server";
import { notFound } from "next/navigation";
import { Filters } from "@/components/admin/Filters";
import { ManageUser, type AdminUser } from "@/components/admin/ManageUser";
import { Pager } from "@/components/admin/ui";
import { getPathname } from "@/i18n/navigation";
import { adminTranslator, allowed, offsetOf, PAGE_SIZE, staffRoles } from "@/lib/admin";
import { isUsernameEmail } from "@/lib/auth";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; filter?: string; page?: string }> };
const FILTERS = ["all", "staff", "pro", "suspended"] as const;

export default async function UsersPage({ params, searchParams }: Props) {
  const [{ locale }, { q = "", filter: wanted, page }] = await Promise.all([params, searchParams]);
  const [t, format, client, roles] = await Promise.all([adminTranslator(locale), getFormatter(), serverClient(), staffRoles()]);
  if (!allowed(roles, "users")) notFound();
  const filter = FILTERS.find((f) => f === wanted) ?? "all";
  const offset = offsetOf(page);
  const [{ data, error }, me] = await Promise.all([
    client.rpc("admin_list_users", { p_search: q.slice(0, 100), p_filter: filter, p_limit: PAGE_SIZE, p_offset: offset }),
    client.auth.getClaims(),
  ]);
  const users = (data ?? []) as (AdminUser & { created_at: string; last_sign_in_at: string | null; confirmed: boolean; total: number })[];
  const day = (date: string) => format.dateTime(new Date(date), { dateStyle: "medium" });
  const pathname = "/super-admin/users";

  return (
    <>
      <h1 className="page-title">{t("tabs.users")}</h1>
      <Filters action={getPathname({ href: pathname, locale })} pathname={pathname} label={t("searchUsers")} button={t("search")} q={q} filter={filter} options={FILTERS.map((f) => [f, t(`users.${f}`)])} />
      {error || !users.length ? (
        <p className={`mt-8 ${error ? "text-error" : "text-muted"}`}>{error ? t("loadFailed") : t("nothing")}</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="table text-base [&_td]:px-3 [&_td:first-child]:ps-0 [&_td:last-child]:pe-0 [&_th]:px-3 [&_th]:font-normal [&_th:first-child]:ps-0 [&_tr]:border-base-300">
            <thead className="text-sm text-muted">
              <tr>
                <th scope="col">{t("users.person")}</th>
                <th scope="col" className="max-md:hidden">{t("users.roles")}</th>
                <th scope="col">{t("users.plan")}</th>
                <th scope="col" className="max-md:hidden">{t("users.joined")}</th>
                <th scope="col" className="max-md:hidden">{t("users.lastLogin")}</th>
                <th scope="col">
                  <span className="sr-only">{t("users.manage")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const staff = u.roles.filter((r) => r !== "USER");
                return (
                  <tr key={u.id}>
                    <td className="max-w-32 md:max-w-72">
                      <span className="block truncate">{u.name}</span>
                      <span className="block truncate text-sm text-muted">{isUsernameEmail(u.email) ? u.email.split("@")[0] : u.email}</span>
                      {u.suspended_at && <span className="text-sm text-error">{t("users.suspended")}</span>}
                      {!u.confirmed && <span className="text-sm text-primary">{t("users.unconfirmed")}</span>}
                    </td>
                    <td className="whitespace-nowrap max-md:hidden">{(staff.length ? staff : (["USER"] as const)).map((r) => t(`roles.${r}`)).join(", ")}</td>
                    <td className="md:whitespace-nowrap">{u.pro_until ? t("users.until", { date: day(u.pro_until) }) : t(u.pro ? "users.staffPro" : "users.free")}</td>
                    <td className="whitespace-nowrap max-md:hidden">{day(u.created_at)}</td>
                    <td className="whitespace-nowrap max-md:hidden">{u.last_sign_in_at ? day(u.last_sign_in_at) : t("users.never")}</td>
                    <td className="text-end">
                      <ManageUser user={{ id: u.id, name: u.name, email: u.email, roles: u.roles, pro: u.pro, pro_until: u.pro_until, suspended_at: u.suspended_at }} own={u.id === me.data?.claims.sub} can={{ manage: roles.includes("ADMIN") || roles.includes("SUPER_ADMIN"), roles: roles.includes("SUPER_ADMIN") }} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager offset={offset} size={PAGE_SIZE} total={Number(users[0]?.total ?? 0)} href={{ pathname, query: { ...(q && { q }), ...(filter !== "all" && { filter }) } }} />
    </>
  );
}
