"use client";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { refreshAccount } from "@/lib/account";
import { changeInterval, checkPayment, openInvoice, openPortal, setRenewal, type Answer } from "@/lib/billing-actions";
import { formatMinor } from "@/lib/money";
import type { Prices } from "@/lib/settings";
import { useReady } from "@/lib/use-ready";
import { Notice } from "./fields";

type Interval = "MONTH" | "YEAR";
/** A subscription paid online, as the database holds it */
export interface PaidPlan {
  interval: Interval;
  next_interval: Interval | null;
  status: "TRIALING" | "ACTIVE" | "PAST_DUE";
  current_period_end: string;
  cancel_at_period_end: boolean;
  amount_minor: number | null;
  currency: string | null;
}
export interface Payment {
  id: string;
  created_at: string;
  amount_minor: number;
  refunded_minor: number;
  currency: string;
  status: "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED" | "PARTIALLY_REFUNDED";
}

const plain = "btn h-11 border-base-300 bg-transparent font-normal";

/** Waits for the news of a payment that was just made. */
function Arrival() {
  const t = useTranslations("billing");
  const [state, setState] = useState<"waiting" | "arrived" | "notYet">("waiting");
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      for (let i = 0; i < 10; i++) {
        const answer = await checkPayment().catch(() => null);
        if (answer?.ok && answer.data) {
          await refreshAccount();
          return setState("arrived");
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      setState("notYet");
    })();
  }, []);
  // The address loses its "paid" mark, so reloading does not repeat this.
  useEffect(() => {
    if (state === "arrived") window.history.replaceState(null, "", location.pathname);
  }, [state]);
  return (
    <div className="mt-4">
      {state === "waiting" ? (
        <p role="status" className="flex items-center gap-3">
          <span className="loading loading-spinner loading-sm" aria-hidden />
          {t("waiting")}
        </p>
      ) : (
        <Notice tone="ok">{t(state)}</Notice>
      )}
    </div>
  );
}

/** The paid subscription and its payments, with everything a member can change about them. */
export function Billing({ plan, payments, prices, paid }: { plan: PaidPlan | null; payments: Payment[]; prices: Prices | null; paid: boolean }) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const ready = useReady();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"cancel" | "switch" | null>(null);
  const [arriving] = useState(paid);

  const day = (date: string) => format.dateTime(new Date(date), { dateStyle: "long" });
  const priceOf = (interval: Interval, minor: number, currency: string) => t(interval === "YEAR" ? "pro.perYear" : "pro.perMonth", { price: formatMinor(minor, currency, locale) });

  async function run<T>(name: string, work: () => Promise<Answer<T>>, then?: (data: T) => void) {
    setBusy(name);
    setError(null);
    const answer = await work().catch(() => ({ ok: false, error: "provider" }) as const);
    if (answer.ok && then) return then(answer.data); // the page is left, so the button stays busy
    if (!answer.ok) setError(answer.error);
    setBusy(null);
    setDialog(null);
  }
  const go = (url: string) => location.assign(url);
  const button = (name: string, label: string, onClick: () => void, className = plain) => (
    <button className={className} disabled={!ready || Boolean(busy)} onClick={onClick}>
      {busy === name && <span className="loading loading-spinner loading-sm" aria-hidden />}
      {label}
    </button>
  );
  const portal = () => run("card", () => openPortal(locale), go);
  const end = plan && day(plan.current_period_end);
  const other = plan?.interval === "YEAR" ? "MONTH" : "YEAR";

  return (
    <>
      {arriving && <Arrival />}
      {plan && (
        <>
          <p className="mt-4 text-lg">{plan.amount_minor !== null && plan.currency ? priceOf(plan.interval, plan.amount_minor, plan.currency) : t("pro.proName")}</p>
          {plan.status === "PAST_DUE" ? (
            <div className="mt-3">
              <Notice tone="error">{t("billing.late", { date: end! })}</Notice>
            </div>
          ) : (
            <p className="mt-1 text-muted">{t(plan.cancel_at_period_end ? "billing.ends" : plan.next_interval === "MONTH" ? "billing.toMonthly" : "billing.renews", { date: end! })}</p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            {button("card", t("billing.card"), portal, plan.status === "PAST_DUE" ? "btn btn-primary h-11 font-medium" : plain)}
            {plan.status !== "PAST_DUE" &&
              (plan.cancel_at_period_end ? (
                button("resume", t("billing.resume"), () => run("resume", () => setRenewal(true)), "btn btn-primary h-11 font-medium")
              ) : (
                <>
                  {plan.next_interval
                    ? button("keep", t("billing.keepYear"), () => run("keep", () => changeInterval("year")))
                    : prices && button("ask", t(other === "YEAR" ? "billing.switchYear" : "billing.switchMonth"), () => setDialog("switch"))}
                  {button("ask", t("billing.cancel"), () => setDialog("cancel"))}
                </>
              ))}
          </div>
        </>
      )}
      {error && !dialog && (
        <div className="mt-4">
          <Notice tone="error">{t(`billing.errors.${error}`)}</Notice>
        </div>
      )}
      {payments.length > 0 && (
        <>
          <h3 className="mt-10 font-medium">{t("billing.payments")}</h3>
          <ul className="mt-2">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-base-300 py-2">
                <span className="min-w-36 flex-1">{day(p.created_at)}</span>
                <span className="tabular-nums">{formatMinor(p.amount_minor, p.currency, locale)}</span>
                <span className={`min-w-28 text-sm ${p.status === "FAILED" || p.status === "PENDING" ? "text-error" : "text-muted"}`}>{t(`billing.state.${p.status}`, { amount: formatMinor(p.refunded_minor, p.currency, locale) })}</span>
                {p.status === "SUCCEEDED" || p.status === "REFUNDED" || p.status === "PARTIALLY_REFUNDED" ? (
                  <button className="btn btn-ghost h-10 min-w-24 font-normal text-primary" disabled={!ready || Boolean(busy)} aria-label={t("billing.invoiceOf", { date: day(p.created_at) })} onClick={() => run(p.id, () => openInvoice(p.id), go)}>
                    {busy === p.id && <span className="loading loading-spinner loading-sm" aria-hidden />}
                    {t("billing.invoice")}
                  </button>
                ) : (
                  <span className="min-w-24" />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {dialog && plan && (
        <Dialog title={t(dialog === "cancel" ? "billing.cancelTitle" : other === "YEAR" ? "billing.switchYear" : "billing.switchMonth")} onClose={() => setDialog(null)}>
          <p className="mt-3 leading-relaxed text-muted">
            {dialog === "cancel" ? t("billing.cancelBody", { date: end! }) : t(other === "YEAR" ? "billing.switchYearBody" : "billing.switchMonthBody", { date: end!, price: priceOf(other, prices![other === "YEAR" ? "year" : "month"], prices!.currency) })}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {dialog === "cancel"
              ? button("cancel", t("billing.cancel"), () => run("cancel", () => setRenewal(false)), "btn btn-error h-11 font-medium")
              : button("switch", t(other === "YEAR" ? "billing.switchYear" : "billing.switchMonth"), () => run("switch", () => changeInterval(other === "YEAR" ? "year" : "month")), "btn btn-primary h-11 font-medium")}
            <button className={plain} onClick={() => setDialog(null)}>
              {t("billing.back")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
