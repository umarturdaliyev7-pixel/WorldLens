import { getFormatter } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LocalTime } from "@/components/admin/ui";
import { adminTranslator, allowed, staffRoles } from "@/lib/admin";
import { runChecks } from "@/lib/checks";
import { serverClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };
interface Usage {
  day: string;
  service: string;
  calls: number;
  failures: number;
  total_ms: number;
  units_in: number;
  units_out: number;
  last_error: string | null;
  last_error_at: string | null;
}
interface Health {
  usage: Usage[];
  errors: { key: string; source: "server"; message: string; path: string; count: number; last_at: string }[];
  questions: number;
  database_bytes: number;
}
const table = "table text-base [&_td]:px-3 [&_td:first-child]:ps-0 [&_th]:px-3 [&_th]:font-normal [&_th:first-child]:ps-0 [&_tr]:border-base-300";

async function Services({ locale }: { locale: string }) {
  const [t, format, checks] = await Promise.all([adminTranslator(locale), getFormatter(), runChecks()]);
  return (
    <ul className="mt-4 grid gap-x-12 lg:grid-cols-2">
      {checks.map((c) => (
        <li key={c.key} className="flex items-baseline gap-4 border-t border-base-300 py-3">
          <span className="min-w-0 flex-1">
            {t(`health.services.${c.key}`)}
            {c.state === "off" && <span className="block text-sm text-muted">{t(`health.off.${c.key as "polar"}`)}</span>}
            {c.detail && (
              <span className="block text-sm break-words text-muted" dir="ltr">
                {c.detail}
              </span>
            )}
          </span>
          <span className={`text-sm ${c.state === "ok" ? "text-secondary" : c.state === "failed" ? "text-error" : "text-muted"}`}>{c.state === "off" ? t("health.offState") : t(`health.${c.state}`)}</span>
          <span className="w-16 text-end text-sm text-muted tabular-nums">{c.ms !== undefined && format.number(c.ms / 1000, { style: "unit", unit: "second", unitDisplay: "narrow", maximumFractionDigits: 1 })}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function HealthPage({ params }: Props) {
  const { locale } = await params;
  const [t, format, client, roles] = await Promise.all([adminTranslator(locale), getFormatter(), serverClient(), staffRoles()]);
  if (!allowed(roles, "health")) notFound();
  const { data, error } = await client.rpc("admin_health");
  const health = data as Health | null;

  const byService = new Map<string, Usage>();
  for (const u of health?.usage ?? []) {
    const sum = byService.get(u.service);
    byService.set(
      u.service,
      sum
        ? { ...u, calls: sum.calls + u.calls, failures: sum.failures + u.failures, total_ms: sum.total_ms + u.total_ms, units_in: sum.units_in + u.units_in, units_out: sum.units_out + u.units_out, last_error: u.last_error ?? sum.last_error, last_error_at: u.last_error_at ?? sum.last_error_at }
        : u,
    );
  }
  const percent = (part: number, of: number) => format.number(of ? part / of : 0, { style: "percent", maximumFractionDigits: 1 });

  return (
    <>
      <h1 className="page-title">{t("tabs.health")}</h1>
      <section className="mt-8">
        <h2 className="section-title">{t("health.services.title")}</h2>
        <p className="mt-2 text-muted">{t("health.servicesBody")}</p>
        <Suspense
          fallback={
            <p className="mt-6 flex items-center gap-3 text-muted">
              <span className="loading loading-spinner loading-sm" aria-hidden />
              {t("health.asking")}
            </p>
          }
        >
          <Services locale={locale} />
        </Suspense>
      </section>
      {error || !health ? (
        <p className="mt-12 text-error">{t("loadFailed")}</p>
      ) : (
        <>
          <section className="mt-14">
            <h2 className="section-title">{t("health.usage")}</h2>
            <p className="mt-2 max-w-prose text-muted">{t("health.usageBody")}</p>
            {byService.size === 0 ? (
              <p className="mt-4 text-muted">{t("health.noUsage")}</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className={table}>
                  <thead className="text-sm text-muted">
                    <tr>
                      <th scope="col">{t("health.service")}</th>
                      <th scope="col" className="text-end">{t("health.calls")}</th>
                      <th scope="col" className="text-end">{t("health.failures")}</th>
                      <th scope="col" className="text-end">{t("health.time")}</th>
                      <th scope="col" className="text-end">{t("health.tokens")}</th>
                      <th scope="col">{t("health.lastError")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...byService.values()].map((u) => (
                      <tr key={u.service}>
                        <td className="whitespace-nowrap">{t.has(`health.names.${u.service as "polar"}`) ? t(`health.names.${u.service as "polar"}`) : u.service}</td>
                        <td className="text-end tabular-nums">{format.number(u.calls)}</td>
                        <td className={`text-end tabular-nums ${u.failures ? "text-error" : ""}`}>{percent(u.failures, u.calls)}</td>
                        <td className="text-end whitespace-nowrap tabular-nums">{format.number(u.total_ms / u.calls / 1000, { style: "unit", unit: "second", unitDisplay: "narrow", maximumFractionDigits: 1 })}</td>
                        <td className="text-end tabular-nums">{u.units_in + u.units_out > 0 && format.number(u.units_in + u.units_out)}</td>
                        <td className="min-w-56 text-sm break-words text-muted">
                          {u.last_error && (
                            <>
                              <span dir="ltr">{u.last_error}</span> <LocalTime date={u.last_error_at!} />
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4">
              <div>
                <dt className="text-sm text-muted">{t("health.database")}</dt>
                <dd className="text-xl font-light tabular-nums">{format.number(health.database_bytes / 1048576, { style: "unit", unit: "megabyte", maximumFractionDigits: 0 })}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">{t("health.questions")}</dt>
                <dd className="text-xl font-light tabular-nums">{format.number(health.questions)}</dd>
              </div>
            </dl>
          </section>
          <section className="mt-14">
            <h2 className="section-title">{t("health.errors")}</h2>
            <p className="mt-2 max-w-prose text-muted">{t("health.errorsBody")}</p>
            {health.errors.length === 0 ? (
              <p className="mt-4 text-muted">{t("health.noErrors")}</p>
            ) : (
              <ul className="mt-4">
                {health.errors.map((e) => (
                  <li key={e.key} className="border-t border-base-300 py-3">
                    <p className="break-words" dir="ltr">
                      {e.message}
                    </p>
                    <p className="mt-1 text-sm break-words text-muted">
                      {t(`health.sources.${e.source}`)}
                      {e.path && (
                        <>
                          , <span dir="ltr">{e.path}</span>
                        </>
                      )}
                      , {t("health.times", { count: e.count })}, <LocalTime date={e.last_at} />
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
