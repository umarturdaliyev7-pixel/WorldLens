import { getFormatter } from "next-intl/server";
import { notFound } from "next/navigation";
import { LimitsForm, PricesForm } from "@/components/admin/SettingsForms";
import { Pager } from "@/components/admin/ui";
import { adminTranslator, allowed, offsetOf, PAGE_SIZE, staffRoles } from "@/lib/admin";
import { billingState, SITE_URL } from "@/lib/billing";
import { formatMinor } from "@/lib/money";
import { hasRoads } from "@/lib/roads";
import type { Prices } from "@/lib/settings";
import { isUsernameEmail } from "@/lib/auth";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string; payments?: string }> };
interface Row {
  id: string;
  email: string;
  name: string;
  provider: string;
  status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED";
  period_start: string;
  period_end: string;
  total: number;
}

interface PaymentRow {
  id: string;
  email: string;
  name: string;
  amount_minor: number;
  tax_minor: number;
  refunded_minor: number;
  currency: string;
  status: "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED" | "PARTIALLY_REFUNDED";
  created_at: string;
  total: number;
}

export default async function ProAdminPage({ params, searchParams }: Props) {
  const [{ locale }, { page, payments }] = await Promise.all([params, searchParams]);
  const [t, format, client, roles] = await Promise.all([adminTranslator(locale), getFormatter(), serverClient(), staffRoles()]);
  if (!allowed(roles, "pro")) notFound();
  const offset = offsetOf(page);
  const paidOffset = offsetOf(payments);
  const [list, paid, settings] = await Promise.all([
    client.rpc("admin_list_subscriptions", { p_limit: PAGE_SIZE, p_offset: offset }),
    client.rpc("admin_list_payments", { p_limit: PAGE_SIZE, p_offset: paidOffset }),
    client.from("platform_settings").select("key,value"),
  ]);
  const rows = (list.data ?? []) as Row[];
  const setting = (key: string) => settings.data?.find((s) => s.key === key)?.value;
  const paidRows = (paid.data ?? []) as PaymentRow[];
  const billing = billingState((setting("prices") as Prices | undefined) ?? null);
  const money = (p: PaymentRow, minor: number) => formatMinor(minor, p.currency, locale);
  const person = (s: { name: string; email: string }) => (
    <td className="max-w-72">
      <span className="block truncate">{s.name}</span>
      <span className="block truncate text-sm text-muted">{isUsernameEmail(s.email) ? s.email.split("@")[0] : s.email}</span>
    </td>
  );
  const day = (date: string) => format.dateTime(new Date(date), { dateStyle: "medium" });

  return (
    <>
      <h1 className="page-title">{t("tabs.pro")}</h1>
      <section className="mt-6 max-w-3xl rounded-box border border-base-300 p-6">
        <h2 className="text-lg font-medium">{t("pro.online")}</h2>
        <p className={`mt-2 leading-relaxed ${billing.open ? "text-secondary" : "text-muted"}`}>{t(billing.open ? "pro.open" : "pro.closed")}</p>
        {billing.test && billing.token && <p className="mt-1 text-primary">{t("pro.test")}</p>}
        {!billing.open && (
          <ul className="mt-4 space-y-2">
            {(["prices", "token", "database", "webhook"] as const).map((step) => (
              <li key={step} className="flex gap-3">
                <span className={`min-w-24 shrink-0 text-sm leading-6 ${billing[step] ? "text-secondary" : "text-error"}`}>{t(billing[step] ? "pro.done" : "pro.missing")}</span>
                <span className="min-w-0 break-words">{t(`pro.steps.${step}`)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm text-muted">
          {t("pro.webhookUrl")} <span className="break-all text-base-content" dir="ltr">{SITE_URL}/api/billing/webhook</span>
        </p>
        <p className="mt-2 text-sm text-muted">{t(hasRoads ? "pro.roadsOn" : "pro.roadsOff")}</p>
      </section>
      {allowed(roles, "ads") && settings.data && (
        <div className="mt-10 grid gap-x-16 gap-y-10 lg:grid-cols-2">
          <section>
            <h2 className="section-title">{t("pro.prices")}</h2>
            <p className="mt-2 text-muted">{t("pro.pricesBody")}</p>
            <PricesForm initial={(setting("prices") as Prices | undefined) ?? null} />
          </section>
          <section>
            <h2 className="section-title">{t("pro.limits")}</h2>
            <p className="mt-2 text-muted">{t("pro.limitsBody")}</p>
            <LimitsForm initial={{ free_collections: Number(setting("free_collections") ?? 3), free_trips: Number(setting("free_trips") ?? 3), free_trip_days: Number(setting("free_trip_days") ?? 7), free_questions: Number(setting("free_questions") ?? 5), pro_questions: Number(setting("pro_questions") ?? 50) }} />
          </section>
        </div>
      )}
      <section className="mt-14">
        <h2 className="section-title">{t("pro.subscriptions")}</h2>
        {list.error || !rows.length ? (
          <p className={`mt-4 ${list.error ? "text-error" : "text-muted"}`}>{list.error ? t("loadFailed") : t("pro.none")}</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="table text-base [&_td]:px-3 [&_td:first-child]:ps-0 [&_th]:px-3 [&_th]:font-normal [&_th:first-child]:ps-0 [&_tr]:border-base-300">
              <thead className="text-sm text-muted">
                <tr>
                  <th scope="col">{t("users.person")}</th>
                  <th scope="col">{t("pro.source")}</th>
                  <th scope="col">{t("pro.status")}</th>
                  <th scope="col">{t("pro.starts")}</th>
                  <th scope="col">{t("pro.ends")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    {person(s)}
                    <td className="whitespace-nowrap">{s.provider === "manual" ? t("pro.manual") : s.provider.charAt(0).toUpperCase() + s.provider.slice(1)}</td>
                    <td className="whitespace-nowrap">{t(`pro.state.${s.status}`)}</td>
                    <td className="whitespace-nowrap">{day(s.period_start)}</td>
                    <td className="whitespace-nowrap">{day(s.period_end)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager offset={offset} size={PAGE_SIZE} total={Number(rows[0]?.total ?? 0)} href={{ pathname: "/super-admin/pro", query: {} }} />
      </section>
      <section className="mt-14">
        <h2 className="section-title">{t("pro.payments")}</h2>
        {paid.error || !paidRows.length ? (
          <p className={`mt-4 ${paid.error ? "text-error" : "text-muted"}`}>{t(paid.error ? "loadFailed" : "pro.noPayments")}</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="table text-base [&_td]:px-3 [&_td:first-child]:ps-0 [&_th]:px-3 [&_th]:font-normal [&_th:first-child]:ps-0 [&_tr]:border-base-300">
              <thead className="text-sm text-muted">
                <tr>
                  <th scope="col">{t("users.person")}</th>
                  <th scope="col">{t("pro.date")}</th>
                  <th scope="col">{t("pro.amount")}</th>
                  <th scope="col">{t("pro.tax")}</th>
                  <th scope="col">{t("pro.refunded")}</th>
                  <th scope="col">{t("pro.status")}</th>
                </tr>
              </thead>
              <tbody>
                {paidRows.map((p) => (
                  <tr key={p.id}>
                    {person(p)}
                    <td className="whitespace-nowrap">{day(p.created_at)}</td>
                    <td className="whitespace-nowrap tabular-nums">{money(p, p.amount_minor)}</td>
                    <td className="whitespace-nowrap tabular-nums">{money(p, p.tax_minor)}</td>
                    <td className="whitespace-nowrap tabular-nums">{p.refunded_minor > 0 && money(p, p.refunded_minor)}</td>
                    <td className="whitespace-nowrap">{t(`pro.paid.${p.status}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager offset={paidOffset} size={PAGE_SIZE} total={Number(paidRows[0]?.total ?? 0)} param="payments" href={{ pathname: "/super-admin/pro", query: {} }} />
      </section>
    </>
  );
}
