"use server";
import { hasLocale } from "next-intl";
import { revalidatePath } from "next/cache";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { isUsernameEmail } from "./auth";
import { billingState, SITE_URL, syncBilling } from "./billing";
import { checkout, dropSwitch, invoice, PolarError, portal, PROVIDER, renew, switchTo, type Interval } from "./billing/polar";
import { getSettings } from "./settings";
import { serverClient } from "./supabase/server";

type Fail = "session" | "closed" | "already" | "none" | "card" | "address" | "provider";
export type Answer<T = null> = { ok: true; data: T } | { ok: false; error: Fail };
class Refused extends Error {
  constructor(readonly reason: Fail) {
    super(reason);
  }
}

/** Who asks, always read from their own session and never from what the page sends. */
async function member() {
  const client = await serverClient();
  const claims = (await client.auth.getClaims()).data?.claims;
  if (!claims?.sub) throw new Refused("session");
  const { prices } = await getSettings();
  const state = billingState(prices);
  if (!state.token || !state.database) throw new Refused("closed");
  /** The prices while PRO is on sale. Without them a running subscription can still be cancelled and its card changed. */
  const forSale = () => {
    if (!prices || !state.open) throw new Refused("closed");
    return prices;
  };
  const email = claims.email && !isUsernameEmail(claims.email) ? claims.email : null;
  /** The running subscription, seen with the member's own rights */
  const running = async () => {
    const { data } = await client.from("subscriptions").select("provider_ref,interval").eq("provider", PROVIDER).or("status.eq.TRIALING,status.eq.ACTIVE,status.eq.PAST_DUE").order("created_at", { ascending: false }).limit(1);
    return (data?.[0] as { provider_ref: string; interval: "MONTH" | "YEAR" } | undefined) ?? null;
  };
  return { id: claims.sub, email, forSale, client, running };
}
type Member = Awaited<ReturnType<typeof member>>;

async function attempt<T>(work: (me: Member) => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, data: await work(await member()) };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.reason };
    console.error("Payment:", (e as Error).message);
    return { ok: false, error: e instanceof PolarError && e.status === 402 ? "card" : "provider" };
  }
}

/** Address of a page of this site in the member's language */
const page = (href: "/account" | "/pro", locale: string) => SITE_URL + getPathname({ href, locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale });
const intervalOf = (value: Interval): Interval => (value === "year" ? "year" : "month");

/** Changes the running subscription at the provider, then copies the result. */
const change = (work: (subscription: NonNullable<Awaited<ReturnType<Member["running"]>>>, me: Member) => Promise<unknown>) =>
  attempt(async (me) => {
    const subscription = await me.running();
    if (!subscription) throw new Refused("none");
    await work(subscription, me);
    await syncBilling(me.id);
    revalidatePath("/[locale]/account", "page");
    return null;
  });

/** Answers with the address of the payment page. */
export async function startCheckout(interval: Interval, locale: string): Promise<Answer<string>> {
  return attempt(async (me) => {
    const prices = me.forSale();
    // Asked anew, so nobody pays twice while the news of the first payment is still on its way.
    await syncBilling(me.id);
    if (await me.running()) throw new Refused("already");
    return checkout({ user: me.id, email: me.email, interval: intervalOf(interval), prices, locale, success: `${page("/account", locale)}?paid=1#plan`, back: page("/pro", locale) });
  });
}

const asked = new Map<string, number>();

/** Reads the payments again after a purchase. True when PRO is on. */
export async function checkPayment(): Promise<Answer<boolean>> {
  return attempt(async (me) => {
    // The provider answers a limited number of questions, so one member cannot use them up.
    if (Date.now() - (asked.get(me.id) ?? 0) > 2000) {
      if (asked.size > 1000) asked.clear();
      asked.set(me.id, Date.now());
      await syncBilling(me.id);
    }
    revalidatePath("/[locale]/account", "page");
    return Boolean(await me.running());
  });
}

export async function setRenewal(on: boolean): Promise<Answer> {
  return change((s) => renew(s.provider_ref, on === true));
}

/** Choosing the interval that is running now takes back a change that waits for the end of the year. */
export async function changeInterval(to: Interval): Promise<Answer> {
  const interval = intervalOf(to);
  return change((s, me) => (s.interval === interval.toUpperCase() ? dropSwitch(s.provider_ref) : switchTo(s.provider_ref, interval, me.forSale())));
}

export async function openPortal(locale: string): Promise<Answer<string>> {
  return attempt((me) => portal(me.id, page("/account", locale)));
}

export async function openInvoice(payment: string): Promise<Answer<string>> {
  return attempt(async (me) => {
    // Row Level Security shows members only their own payments.
    const { data } = await me.client.from("payment_transactions").select("provider_ref").eq("id", payment).eq("provider", PROVIDER).maybeSingle();
    if (!data) throw new Refused("none");
    return invoice(data.provider_ref).catch((e) => {
      throw e instanceof PolarError && e.status === 422 ? new Refused("address") : e;
    });
  });
}
