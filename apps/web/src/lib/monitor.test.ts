import { beforeEach, describe, expect, it, vi } from "vitest";

const secretRpc = vi.fn(async (fn: string, args: Record<string, unknown>) => void [fn, args]);
vi.mock("next/server", () => ({
  after: () => {
    throw new Error("outside a request");
  },
}));
vi.mock("./supabase/secret", () => ({ hasSecret: true, secretRpc }));
const { clean, flush, recordError, track } = await import("./monitor");
const { tooOften, visitor } = await import("./limit");

beforeEach(async () => {
  await flush();
  secretRpc.mockClear();
});

describe("figures about outside services", () => {
  it("adds calls up and sends them together", async () => {
    expect(await track("ai", async () => ({ in: 10, out: 4 }), (r) => [r.in, r.out])).toEqual({ in: 10, out: 4 });
    await track("ai", async () => ({ in: 1, out: 1 }), (r) => [r.in, r.out]);
    await expect(track("polar", () => Promise.reject(new Error("401 for someone@example.com")))).rejects.toThrow("401");
    await flush();
    const usage = secretRpc.mock.calls.flatMap(([, args]) => args.p_usage as { service: string; calls: number; failures: number; units_in: number; error: string | null }[]);
    expect(usage.filter((u) => u.service === "ai").reduce((n, u) => n + u.calls, 0)).toBe(2);
    expect(usage.filter((u) => u.service === "ai").reduce((n, u) => n + u.units_in, 0)).toBe(11);
    expect(usage.find((u) => u.service === "polar")).toMatchObject({ failures: 1, error: "401 for [email]" });
  });
  it("keeps the same error as one, and sends nothing when there is nothing", async () => {
    for (let i = 0; i < 3; i++) recordError("browser", "TypeError: x is undefined", "/explore");
    await flush();
    await flush();
    const errors = secretRpc.mock.calls.flatMap(([, args]) => args.p_errors as { count: number; key: string }[]);
    expect(errors.reduce((n, e) => n + e.count, 0)).toBe(3);
    expect(new Set(errors.map((e) => e.key)).size).toBe(1);
  });
  it("removes what can belong to a person", () => {
    expect(clean("GET /auth?code=abc123&x=1 failed for a.b@c.uz with eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig, order 123456789", 500)).toBe("GET /auth?code=…&x=… failed for [email] with [key], order [number]");
    expect(clean("abcdef", 3)).toBe("abc");
  });
});

describe("tooOften", () => {
  it("counts one visitor for one thing, and starts again later", () => {
    const now = 1000;
    expect([1, 2, 3].map(() => tooOften("t", "a", 2, 60, now))).toEqual([false, false, true]);
    expect(tooOften("t", "b", 2, 60, now)).toBe(false);
    expect(tooOften("other", "a", 2, 60, now)).toBe(false);
    expect(tooOften("t", "a", 2, 60, now + 61000)).toBe(false);
  });
  it("does not believe an address the visitor wrote", () => {
    expect(visitor(new Headers({ "x-forwarded-for": "1.1.1.1, 9.9.9.9" }))).toBe("9.9.9.9");
    expect(visitor(new Headers())).toBe("local");
  });
});
