import "server-only";
import { track } from "../monitor";
import type { Prices } from "../settings";
import { toPayment, toSubscription, type PolarOrder, type PolarSubscription } from "./map";

/**
 * Polar (polar.sh) sells PRO: it takes the payment, handles tax and sends the invoice.
 * Another provider needs only the functions of this file and map.ts.
 */
export const PROVIDER = "polar";
export type Interval = "month" | "year";

const API = process.env.POLAR_API_URL || "https://api.polar.sh";
export const isTest = API !== "https://api.polar.sh";
export const hasToken = Boolean(process.env.POLAR_ACCESS_TOKEN);

export class PolarError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const polar = <T>(path: string, method = "GET", body?: object): Promise<T> => track("polar", () => ask<T>(path, method, body));

async function ask<T>(path: string, method: string, body?: object): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.POLAR_ACCESS_TOKEN}`, "Polar-Version": "2027-01", ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  const text = await res.text();
  if (!res.ok) throw new PolarError(res.status, `${method} ${path}: ${res.status} ${text.slice(0, 400)}`);
  return (text ? JSON.parse(text) : null) as T;
}

interface Product {
  id: string;
  is_archived: boolean;
  prices: { is_archived?: boolean; amount_type: string; price_amount?: number; price_currency?: string }[];
}

/** The product for one month or one year, at the price from our database. It is made or corrected when they differ; running subscriptions keep their price. */
async function product(interval: Interval, prices: Prices): Promise<string> {
  const external_id = `worldlens-${interval}`;
  const price = { amount_type: "fixed", price_amount: prices[interval], price_currency: prices.currency.toLowerCase() };
  const found = (await polar<{ items: Product[] }>(`/v1/products/?external_id=${external_id}`)).items[0];
  if (!found) return (await polar<Product>("/v1/products/", "POST", { external_id, name: interval === "month" ? "WorldLens PRO, monthly" : "WorldLens PRO, yearly", recurring_interval: interval, prices: [price] })).id;
  const [now, ...others] = found.prices.filter((p) => !p.is_archived);
  if (found.is_archived || others.length || now?.amount_type !== "fixed" || now.price_amount !== price.price_amount || now.price_currency !== price.price_currency)
    await polar(`/v1/products/${found.id}`, "PATCH", { is_archived: false, prices: [price] });
  return found.id;
}

export async function checkout(o: { user: string; email: string | null; interval: Interval; prices: Prices; locale: string; success: string; back: string }): Promise<string> {
  const { url } = await polar<{ url: string }>("/v1/checkouts/", "POST", {
    products: [await product(o.interval, o.prices)],
    external_customer_id: o.user,
    ...(o.email && { customer_email: o.email }),
    locale: o.locale,
    success_url: o.success,
    return_url: o.back,
  });
  return url;
}

/** Everything Polar knows about one member, as rows for billing_sync() */
export async function history(user: string) {
  const query = `?external_customer_id=${encodeURIComponent(user)}&limit=100`;
  const [subscriptions, orders] = await Promise.all([polar<{ items: PolarSubscription[] }>(`/v1/subscriptions/${query}`), polar<{ items: PolarOrder[] }>(`/v1/orders/${query}`)]);
  return { subscriptions: subscriptions.items.flatMap(toSubscription), payments: orders.items.flatMap(toPayment) };
}

export const renew = (subscription: string, on: boolean) => polar(`/v1/subscriptions/${subscription}`, "PATCH", { cancel_at_period_end: !on });
/** To yearly at once, with the rest of the month taken off; to monthly when the paid year is over. */
export const switchTo = async (subscription: string, interval: Interval, prices: Prices) => polar(`/v1/subscriptions/${subscription}`, "PATCH", { product_id: await product(interval, prices), proration_behavior: "auto" });
export const dropSwitch = (subscription: string) => polar(`/v1/subscriptions/${subscription}`, "PATCH", { pending_update: null });

/** A page of Polar where the member changes the card and the billing address */
export const portal = async (user: string, back: string) => (await polar<{ customer_portal_url: string }>("/v1/customer-sessions/", "POST", { external_customer_id: user, return_url: back })).customer_portal_url;

/** Address of the invoice. Polar makes it when it is asked for the first time, which takes a few seconds. */
export async function invoice(order: string): Promise<string> {
  const get = () => polar<{ url: string }>(`/v1/orders/${order}/invoice`).then((r) => r.url, (e) => (e instanceof PolarError && e.status === 404 ? null : Promise.reject(e)));
  const ready = await get();
  if (ready) return ready;
  await polar(`/v1/orders/${order}/invoice`, "POST");
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const url = await get();
    if (url) return url;
  }
  throw new PolarError(504, `The invoice of ${order} is not ready yet`);
}
