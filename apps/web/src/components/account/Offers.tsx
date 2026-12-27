"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { isStaff, useAccount } from "@/lib/account";
import { startCheckout } from "@/lib/billing-actions";
import { useReady } from "@/lib/use-ready";
import { Notice } from "./fields";

export interface Offer {
  interval: "month" | "year";
  price: string;
  note?: string;
}

/** The prices with their buttons, or what this visitor already has. open: online payment works */
export function Offers({ offers, open }: { offers: Offer[]; open: boolean }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const account = useAccount();
  const ready = useReady();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const staff = Boolean(account && isStaff(account)); // they have PRO without buying it, and check the prices here
  if (account?.pro && !staff)
    return (
      <p className="mt-8 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-lg">
        <span className="text-secondary">{t("pro.active")}</span>
        <Link href="/account#plan" className="link py-1 text-base text-primary">
          {t("billing.manage")}
        </Link>
      </p>
    );

  async function buy(interval: Offer["interval"]) {
    if (!account) return router.push({ pathname: "/login", query: { next: location.pathname } });
    setBusy(interval);
    setError(null);
    const answer = await startCheckout(interval, locale).catch(() => ({ ok: false, error: "provider" }) as const);
    if (answer.ok) location.assign(answer.data); // stays busy until the payment page opens
    else {
      setError(answer.error);
      setBusy(null);
    }
  }

  return (
    <div className="mt-8">
      {staff && <p className="mb-5 text-lg text-secondary">{t("pro.active")}</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        {offers.map((o) => (
          <section key={o.interval} className="flex flex-col rounded-box border border-base-300 p-6">
            <p className="text-2xl font-light">{o.price}</p>
            <p className="mt-1 min-h-6 text-sm text-secondary">{o.note}</p>
            {open && !staff && (
              <button className={`btn mt-5 h-12 text-base font-medium ${o.interval === "year" ? "btn-primary" : "border-base-300 bg-transparent"}`} disabled={!ready || Boolean(busy)} onClick={() => buy(o.interval)}>
                {busy === o.interval && <span className="loading loading-spinner loading-sm" aria-hidden />}
                {t(o.interval === "year" ? "billing.getYear" : "billing.getMonth")}
              </button>
            )}
          </section>
        ))}
      </div>
      {error && (
        <div className="mt-5">
          <Notice tone="error">
            {t(`billing.errors.${error}`)}
            {error === "already" && (
              <Link href="/account#plan" className="link ms-2 font-medium">
                {t("billing.manage")}
              </Link>
            )}
          </Notice>
        </div>
      )}
      <p className="mt-5 max-w-prose text-sm leading-relaxed text-muted">{t(open ? "billing.terms" : "pro.payment")}</p>
    </div>
  );
}
