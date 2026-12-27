import { beforeEach, expect, it, vi } from "vitest";

const chain = new Map<string, string>();
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (k: string) => chain.get(k) ?? null,
  deleteItemAsync: async (k: string) => void chain.delete(k),
  setItemAsync: async (k: string, v: string) => {
    if (!/^[\w.-]+$/.test(k)) throw new Error(`Bad key ${k}`);
    if (Buffer.byteLength(v) > 2000) throw new Error("Too long");
    chain.set(k, v);
  },
}));
const { sessionKeep } = await import("./session-keep");
const KEY = "sb-project-auth-token";
beforeEach(() => chain.clear());

it("keeps a long session in parts", async () => {
  const long = "ўғқ".repeat(1500);
  await sessionKeep.setItem(KEY, long);
  expect(await sessionKeep.getItem(KEY)).toBe(long);
  await sessionKeep.setItem(KEY, "short");
  expect(await sessionKeep.getItem(KEY)).toBe("short");
  expect(chain.size).toBe(2);
});
it("never gives half a session", async () => {
  await sessionKeep.setItem(KEY, "x".repeat(1500));
  chain.delete(`${KEY}.1`);
  expect(await sessionKeep.getItem(KEY)).toBeNull();
});
it("leaves nothing behind", async () => {
  await sessionKeep.setItem(KEY, "x".repeat(1500));
  await sessionKeep.removeItem(KEY);
  expect(chain.size).toBe(0);
  expect(await sessionKeep.getItem(KEY)).toBeNull();
});
