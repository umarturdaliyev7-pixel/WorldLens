import { beforeEach, expect, test, vi } from "vitest";

/** What the account holds, and whether the connection works */
const db = vi.hoisted(() => ({ saved: [] as string[], online: true, reply: null as Promise<void> | null }));
const people = vi.hoisted(() => ({ account: null as { id: string } | null, watch: (() => {}) as (a: { id: string }) => void }));

vi.mock("./account", () => ({ currentAccount: () => people.account, onAccount: (f: typeof people.watch) => void (people.watch = f) }));
vi.mock("./supabase/browser", () => ({
  supabase: async () => ({
    rpc: async (name: string, p: { p_place: string; p_saved: never; p_merge: boolean }) => {
      if (!db.online) return { data: null, error: { code: "", message: "Failed to fetch" } };
      if (name === "save_place") {
        if (p.p_place === "gone") return { data: null, error: { code: "23503", message: "no such place" } };
        db.saved = [...((p.p_saved as boolean) ? [p.p_place] : []), ...db.saved.filter((i) => i !== p.p_place)];
        return { data: null, error: null };
      }
      if (p.p_merge) db.saved = [...new Set([...(p.p_saved as string[]), ...db.saved])];
      const answer = { saved: [...db.saved], recent: [] };
      await db.reply;
      return { data: answer, error: null };
    },
  }),
}));

const memory = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) });

const { savedPlaces, toggleSaved } = await import("./store");
const { startSync } = await import("./sync");
startSync();
const settle = () => new Promise((r) => setTimeout(r, 20));
const arrive = async () => {
  people.account = { id: "u1" };
  people.watch(people.account);
};

beforeEach(async () => {
  await settle();
  memory.clear();
  Object.assign(db, { saved: [], online: true, reply: null });
  people.account = null;
});

test("a place saved before the account is known reaches the account", async () => {
  memory.set("wl:owner", "u1");
  toggleSaved("Q1");
  await arrive();
  await settle();
  expect(db.saved).toEqual(["Q1"]);
  expect(savedPlaces.get()).toEqual(["Q1"]);
});

test("a place saved while the account is being read stays", async () => {
  memory.set("wl:owner", "u1");
  db.saved = ["Q2"];
  let answer = () => {};
  db.reply = new Promise((r) => (answer = r));
  await arrive();
  await settle();
  toggleSaved("Q1");
  answer();
  await settle();
  expect(savedPlaces.get()).toEqual(["Q1", "Q2"]);
  expect(db.saved).toEqual(["Q1", "Q2"]);
});

test("a change made without a connection is sent on the next visit", async () => {
  memory.set("wl:owner", "u1");
  db.saved = ["Q2"];
  await arrive();
  await settle();
  db.online = false;
  toggleSaved("Q1");
  toggleSaved("Q2");
  await settle();
  expect(savedPlaces.get()).toEqual(["Q1"]);
  db.online = true;
  await arrive();
  await settle();
  expect(db.saved).toEqual(["Q1"]);
  expect(savedPlaces.get()).toEqual(["Q1"]);
});

test("a change the database refuses is taken back once", async () => {
  memory.set("wl:owner", "u1");
  await arrive();
  await settle();
  toggleSaved("gone");
  await settle();
  expect(savedPlaces.get()).toEqual([]);
  expect(memory.get("wl:unsent")).toBe("{}");
});

test("the first login adds what the browser held", async () => {
  toggleSaved("Q1");
  db.saved = ["Q2"];
  await arrive();
  await settle();
  expect(savedPlaces.get()).toEqual(["Q1", "Q2"]);
  expect(memory.get("wl:owner")).toBe("u1");
});
