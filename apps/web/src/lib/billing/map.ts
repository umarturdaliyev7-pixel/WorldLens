import { createHmac, timingSafeEqual } from "node:crypto";

/** The parts of Polar's answers this site uses (API version 2027-01). */
export interface PolarSubscription {
  id: string;
  status: string;
  recurring_interval: string;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  past_due_at?: string | null;
  ended_at?: string | null;
  created_at: string;
  amount: number;
  currency: string;
  product_id: string;
  pending_update?: { product_id?: string | null } | null;
}
export interface PolarOrder {
  id: string;
  status: string;
  subscription_id: string | null;
  total_amount: number;
  tax_amount: number;
  refunded_amount: number;
  refunded_tax_amount: number;
  currency: string;
  created_at: string;
}

const SUBSCRIPTION: Record<string, string> = { trialing: "TRIALING", active: "ACTIVE", past_due: "PAST_DUE", canceled: "CANCELED", unpaid: "CANCELED", paused: "CANCELED", incomplete_expired: "EXPIRED", trial_ended: "EXPIRED" };
const PAYMENT: Record<string, string> = { pending: "PENDING", paid: "SUCCEEDED", refunded: "REFUNDED", partially_refunded: "PARTIALLY_REFUNDED", void: "FAILED" };

/** Days a member keeps PRO after a renewal could not be charged, to put another card in */
export const LATE_DAYS = 7;

/** Rows for billing_sync(). A purchase that was never finished gives none. */
export function toSubscription(s: PolarSubscription) {
  const status = SUBSCRIPTION[s.status];
  if (!status) return [];
  const interval = s.recurring_interval === "year" ? "YEAR" : "MONTH";
  const next = s.pending_update?.product_id;
  const late = status === "PAST_DUE" ? new Date(Date.parse(s.past_due_at ?? s.current_period_start) + LATE_DAYS * 864e5).toISOString() : null;
  return [
    {
      ref: s.id,
      interval,
      // There are two products, so a change that waits can only lead to the other one.
      next_interval: next && next !== s.product_id ? (interval === "YEAR" ? "MONTH" : "YEAR") : null,
      status,
      starts: s.current_period_start,
      ends: late ?? s.ended_at ?? s.current_period_end,
      cancels: s.cancel_at_period_end,
      amount: s.amount,
      currency: s.currency,
      created: s.created_at,
    },
  ];
}

export function toPayment(o: PolarOrder) {
  const status = PAYMENT[o.status];
  if (!status) return [];
  return [{ ref: o.id, subscription: o.subscription_id, amount: o.total_amount, tax: o.tax_amount - o.refunded_tax_amount, currency: o.currency, status, refunded: o.refunded_amount + o.refunded_tax_amount, created: o.created_at }];
}

/** Whether a message was signed with our secret in the last five minutes (Standard Webhooks). */
export function isSigned(secret: string, headers: Headers, body: string, now = Date.now()): boolean {
  const id = headers.get("webhook-id");
  const time = headers.get("webhook-timestamp");
  if (!secret || !id || !time || !(Math.abs(now / 1000 - Number(time)) < 300)) return false;
  // The standard uses the decoded secret as the key; Polar secrets made before September 2026 use its plain text.
  const expected = [Buffer.from(secret.replace(/^whsec_/, ""), "base64"), Buffer.from(secret)].map((key) => createHmac("sha256", key).update(`${id}.${time}.${body}`).digest());
  return (headers.get("webhook-signature") ?? "").split(" ").some((part) => {
    const given = Buffer.from(part.replace(/^v1,/, ""), "base64");
    return part.startsWith("v1,") && expected.some((e) => e.length === given.length && timingSafeEqual(e, given));
  });
}

/** The member a message is about: the id this site gave to Polar as the customer's external id */
export function memberOf(event: unknown): string | null {
  const { type, data } = (event ?? {}) as { type?: string; data?: { customer?: { external_id?: string | null } | null } };
  const id = data?.customer?.external_id;
  return /^(subscription|order)\./.test(type ?? "") && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id ?? "") ? id! : null;
}
