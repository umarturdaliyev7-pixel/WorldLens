import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { simplify } from "../route";
import { isSigned, memberOf, toPayment, toSubscription, type PolarSubscription } from "./map";

const subscription = (over: Partial<PolarSubscription> = {}): PolarSubscription => ({
  id: "s", status: "active", recurring_interval: "month", current_period_start: "2027-01-01T00:00:00Z", current_period_end: "2027-02-01T00:00:00Z",
  cancel_at_period_end: false, created_at: "2027-01-01T00:00:00Z", amount: 499, currency: "usd", product_id: "m", ...over,
});

describe("subscriptions from the provider", () => {
  it("keeps the period of a running one", () => expect(toSubscription(subscription())).toMatchObject([{ status: "ACTIVE", interval: "MONTH", next_interval: null, ends: "2027-02-01T00:00:00Z", cancels: false }]));
  it("leaves out a purchase that was never finished", () => expect(toSubscription(subscription({ status: "incomplete" }))).toEqual([]));
  it("gives a week after a failed renewal, whatever the new period says", () =>
    expect(toSubscription(subscription({ status: "past_due", past_due_at: "2027-01-01T00:00:00Z" }))).toMatchObject([{ status: "PAST_DUE", ends: "2027-01-08T00:00:00.000Z" }]));
  it("ends when it was ended, not when the period would have", () => {
    for (const status of ["canceled", "unpaid"]) expect(toSubscription(subscription({ status, ended_at: "2027-01-10T00:00:00Z" }))).toMatchObject([{ status: "CANCELED", ends: "2027-01-10T00:00:00Z" }]);
  });
  it("knows a change that waits for the end of the year", () => {
    expect(toSubscription(subscription({ recurring_interval: "year", product_id: "y", pending_update: { product_id: "m" } }))).toMatchObject([{ interval: "YEAR", next_interval: "MONTH" }]);
    expect(toSubscription(subscription({ pending_update: { product_id: null } }))).toMatchObject([{ next_interval: null }]);
  });
  it("counts refunds with their tax", () =>
    expect(toPayment({ id: "o", status: "partially_refunded", subscription_id: "s", total_amount: 600, tax_amount: 100, refunded_amount: 250, refunded_tax_amount: 50, currency: "usd", created_at: "x" })).toMatchObject([{ status: "PARTIALLY_REFUNDED", amount: 600, tax: 50, refunded: 300 }]));
});

describe("messages from the provider", () => {
  const secret = `whsec_${Buffer.from("a test secret of our own").toString("base64")}`;
  const now = 1_800_000_000_000;
  const message = (body: string, key: Buffer | string, time = now / 1000) =>
    new Headers({ "webhook-id": "m1", "webhook-timestamp": String(time), "webhook-signature": `v1a,xx v1,${createHmac("sha256", key).update(`m1.${time}.${body}`).digest("base64")}` });
  const key = Buffer.from("a test secret of our own");
  it("accepts our signature, in both forms of the key", () => {
    expect(isSigned(secret, message("{}", key), "{}", now)).toBe(true);
    expect(isSigned(secret, message("{}", secret), "{}", now)).toBe(true);
  });
  it("refuses a changed text, another secret, an old message and an empty secret", () => {
    expect(isSigned(secret, message("{}", key), "{ }", now)).toBe(false);
    expect(isSigned(secret, message("{}", "other"), "{}", now)).toBe(false);
    expect(isSigned(secret, message("{}", key, now / 1000 - 400), "{}", now)).toBe(false);
    expect(isSigned("", message("{}", ""), "{}", now)).toBe(false);
    expect(isSigned(secret, new Headers(), "{}", now)).toBe(false);
  });
  it("finds the member only in payment messages", () => {
    const id = "00000000-0000-0000-0000-0000000000fa";
    expect(memberOf({ type: "order.paid", data: { customer: { external_id: id } } })).toBe(id);
    expect(memberOf({ type: "product.updated", data: { customer: { external_id: id } } })).toBeNull();
    for (const external_id of [null, "x", `${id}' OR 1`]) expect(memberOf({ type: "order.paid", data: { customer: { external_id } } })).toBeNull();
    expect(memberOf(null)).toBeNull();
  });
});

describe("simplified roads", () => {
  it("keeps the ends and the bends and drops the rest", () => {
    const line = Array.from({ length: 1001 }, (_, i): [number, number] => [i, i <= 500 ? i : 1000 - i]);
    expect(simplify(line, 300)).toEqual([[0, 0], [500, 500], [1000, 0]]);
    expect(simplify([[1, 1]], 300)).toEqual([[1, 1]]);
  });
  it("copes with a round trip", () => expect(simplify([[0, 0], [5, 5], [0, 0]], 300)).toEqual([[0, 0], [5, 5], [0, 0]]));
});
