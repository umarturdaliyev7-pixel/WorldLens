import { beforeEach, expect, test, vi } from "vitest";

const world = vi.hoisted(() => ({
  prices: null as { currency: string; month: number; year: number } | null,
  subscription: null as { provider_ref: string; interval: "MONTH" | "YEAR" } | null,
}));
const polar = vi.hoisted(() => ({ checkout: vi.fn(), renew: vi.fn(), switchTo: vi.fn(), dropSwitch: vi.fn(), portal: vi.fn(), invoice: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ getPathname: ({ href }: { href: string }) => href }));
vi.mock("./settings", () => ({ getSettings: async () => ({ prices: world.prices }) }));
vi.mock("./billing", () => ({
  SITE_URL: "https://site.test",
  syncBilling: vi.fn(),
  billingState: (prices: unknown) => ({ token: true, database: true, open: Boolean(prices) }),
}));
vi.mock("./billing/polar", () => ({ ...polar, PROVIDER: "polar", PolarError: class extends Error {} }));
vi.mock("./supabase/server", () => ({
  serverClient: async () => {
    const rows = { data: world.subscription ? [world.subscription] : [] };
    const query = { select: () => query, eq: () => query, or: () => query, order: () => query, limit: async () => rows };
    return { auth: { getClaims: async () => ({ data: { claims: { sub: "u1", email: "a@example.com" } } }) }, from: () => query };
  },
}));

const { changeInterval, openPortal, setRenewal, startCheckout } = await import("./billing-actions");
const closed = { ok: false, error: "closed" };

beforeEach(() => {
  vi.clearAllMocks();
  world.prices = null;
  world.subscription = { provider_ref: "s1", interval: "YEAR" };
});

test("without prices nothing is sold", async () => {
  world.subscription = null;
  expect(await startCheckout("month", "en")).toEqual(closed);
  expect(polar.checkout).not.toHaveBeenCalled();
});

test("without prices a member can still cancel, change the card and keep the interval", async () => {
  polar.portal.mockResolvedValue("https://portal.test");
  expect(await setRenewal(false)).toEqual({ ok: true, data: null });
  expect(polar.renew).toHaveBeenCalledWith("s1", false);
  expect(await openPortal("en")).toEqual({ ok: true, data: "https://portal.test" });
  expect(await changeInterval("year")).toEqual({ ok: true, data: null });
  expect(polar.dropSwitch).toHaveBeenCalledWith("s1");
  expect(await changeInterval("month")).toEqual(closed);
  expect(polar.switchTo).not.toHaveBeenCalled();
});

test("with prices a member without a subscription gets the payment page, one with a subscription does not", async () => {
  world.prices = { currency: "USD", month: 499, year: 3900 };
  polar.checkout.mockResolvedValue("https://pay.test");
  expect(await startCheckout("year", "en")).toEqual({ ok: false, error: "already" });
  world.subscription = null;
  expect(await startCheckout("year", "en")).toEqual({ ok: true, data: "https://pay.test" });
  expect(polar.checkout.mock.calls[0][0]).toMatchObject({ user: "u1", interval: "year", prices: world.prices });
});
