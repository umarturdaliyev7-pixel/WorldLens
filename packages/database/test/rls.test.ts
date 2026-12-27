import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const EVE = "00000000-0000-0000-0000-00000000000e"; // suspended
const EARLY = "00000000-0000-0000-0000-0000000000ea";
const LIVE = "10000000-0000-0000-0000-000000000001";
const DRAFT = "10000000-0000-0000-0000-000000000002";
let db: PGlite;

/** Runs a query the way Supabase does for a signed-in user (or anon when user is null). */
async function as(user: string | null, sql: string) {
  return db.transaction(async (tx) => {
    await tx.exec(`SET LOCAL ROLE ${user ? "authenticated" : "anon"}; SELECT set_config('request.jwt.claim.sub', '${user ?? ""}', true);`);
    return tx.query<Record<string, unknown>>(sql);
  });
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  // The parts of Supabase the migrations rely on, including its broad default grants.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
    CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, raw_user_meta_data jsonb DEFAULT '{}', instance_id uuid, aud text, role text, email text UNIQUE, encrypted_password text, email_confirmed_at timestamptz,
      raw_app_meta_data jsonb, created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz, banned_until timestamptz,
      confirmation_token text, recovery_token text, email_change text, email_change_token_new text);
    CREATE TABLE auth.sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users ON DELETE CASCADE);
    CREATE TABLE auth.identities (id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users ON DELETE CASCADE, provider_id text, provider text, identity_data jsonb, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
    CREATE SCHEMA storage; GRANT USAGE ON SCHEMA storage TO authenticated;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects (id uuid DEFAULT gen_random_uuid(), bucket_id text, name text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT ALL ON storage.objects TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
    -- Signed up before the setup ran
    INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('${EARLY}', 'early@example.com', '{"display_name":"Early"}');`);
  // The very file that is pasted into Supabase
  await db.exec(readFileSync(join(import.meta.dirname, "../../../supabase/1-setup.sql"), "utf8"));
  await db.exec(`
    INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('${ALICE}', 'alice@example.com', '{"display_name":"Alice","role":"SUPER_ADMIN","country_id":"uz"}'), ('${BOB}', 'bob@example.com', '{"country_id":"??"}'), ('${EVE}', 'eve@example.com', '{}');
    UPDATE profiles SET suspended_at = now() WHERE id = '${EVE}';
    INSERT INTO destinations (id, slug, category_id, country_id, names, latitude, longitude, status) VALUES
      ('${LIVE}', 'registan', 'historical', 'UZ', '{"en":"Registan"}', 39.65, 66.97, 'PUBLISHED'),
      ('${DRAFT}', 'draft', 'historical', 'UZ', '{"en":"Draft"}', 40, 65, 'DRAFT');
    INSERT INTO collections (id, user_id, name, is_public) VALUES
      ('20000000-0000-0000-0000-000000000001', '${ALICE}', 'Private', false),
      ('20000000-0000-0000-0000-000000000002', '${ALICE}', 'Public', true);
    INSERT INTO collection_items (collection_id, destination_id) SELECT id, '${LIVE}' FROM collections;
    INSERT INTO favorites (user_id, destination_id) VALUES ('${ALICE}', '${LIVE}');
    INSERT INTO platform_settings VALUES ('prices', '{}', true), ('secret', '{}', false);
    INSERT INTO admin_audit_logs (actor_id, action, target_type) VALUES ('${ALICE}', 'test', 'user');`);
}, 60000);

describe("schema", () => {
  it("has RLS on every table", async () => {
    const { rows } = await db.query("SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity");
    expect(rows).toEqual([]);
  });
  it("creates a profile with only the USER role, whatever the sign-up metadata says", async () => {
    expect((await db.query(`SELECT display_name, country_id FROM profiles WHERE id IN ('${ALICE}', '${BOB}', '${EARLY}') ORDER BY id`)).rows).toEqual([
      { display_name: "Alice", country_id: "UZ" },
      { display_name: "Traveller", country_id: null },
      { display_name: "Early", country_id: null },
    ]);
    expect((await db.query(`SELECT role FROM user_roles WHERE user_id = '${ALICE}'`)).rows).toEqual([{ role: "USER" }]);
  });
  it("keeps the audit log append-only", async () => {
    await expect(db.exec("DELETE FROM admin_audit_logs")).rejects.toThrow(/append-only/);
    await expect(db.exec("UPDATE admin_audit_logs SET action = 'x'")).rejects.toThrow(/append-only/);
  });
});

describe("reading", () => {
  it("shows visitors only published destinations and public settings", async () => {
    expect((await as(null, "SELECT slug FROM destinations")).rows).toEqual([{ slug: "registan" }]);
    expect((await as(null, "SELECT key FROM platform_settings ORDER BY key")).rows).toEqual(["free_collections", "free_photos", "free_questions", "free_trip_days", "free_trips", "prices", "pro_photos", "pro_questions"].map((key) => ({ key })));
  });
  it.each(["profiles", "favorites", "collections", "collection_items", "trips", "trip_stops", "subscriptions", "payment_transactions", "admin_audit_logs", "user_roles"])("denies visitors %s", async (t) => {
    await expect(as(null, `SELECT * FROM ${t}`)).rejects.toThrow(/permission denied/);
  });
  it("hides private data from other users", async () => {
    expect((await as(BOB, "SELECT id FROM profiles")).rows).toEqual([{ id: BOB }]);
    expect((await as(BOB, "SELECT * FROM favorites")).rows).toEqual([]);
    // Shared collections open with their link only; see "plans and collections"
    expect((await as(BOB, "SELECT name FROM collections")).rows).toEqual([]);
    expect((await as(BOB, "SELECT * FROM collection_items")).rows).toEqual([]);
    expect((await as(ALICE, "SELECT * FROM collections")).rows).toHaveLength(2);
  });
  it("denies signed-in users the audit log", async () => {
    await expect(as(ALICE, "SELECT * FROM admin_audit_logs")).rejects.toThrow(/permission denied/);
  });
});

describe("escalation attempts", () => {
  it.each([
    ["grant a role", `INSERT INTO user_roles (user_id, role) VALUES ('${BOB}', 'SUPER_ADMIN')`],
    ["give themselves PRO", `INSERT INTO subscriptions (user_id, provider, provider_ref, interval, status, current_period_start, current_period_end) VALUES ('${BOB}', 'x', 'x', 'YEAR', 'ACTIVE', now(), now() + interval '1 year')`],
    ["edit a destination", `UPDATE destinations SET popularity = 1`],
    ["change a price", `UPDATE platform_settings SET value = '0'`],
    ["change suspension", `UPDATE profiles SET suspended_at = NULL`],
    ["set review status", `INSERT INTO reviews (user_id, destination_id, rating, status) VALUES ('${BOB}', '${LIVE}', 5, 'VISIBLE')`],
  ])("a user cannot %s", async (_, sql) => {
    await expect(as(BOB, sql)).rejects.toThrow(/permission denied/);
  });
  it("a user cannot act as someone else", async () => {
    await expect(as(BOB, `INSERT INTO favorites (user_id, destination_id) VALUES ('${ALICE}', '${LIVE}')`)).rejects.toThrow(/row-level security/);
    await expect(as(BOB, `INSERT INTO collection_items (collection_id, destination_id) VALUES ('20000000-0000-0000-0000-000000000002', '${LIVE}')`)).rejects.toThrow(/row-level security/);
    expect((await as(BOB, "UPDATE collections SET name = 'Stolen'")).affectedRows).toBe(0);
    expect((await as(BOB, "DELETE FROM collections")).affectedRows).toBe(0);
  });
  it("a suspended user cannot write", async () => {
    await expect(as(EVE, `INSERT INTO reviews (user_id, destination_id, rating) VALUES ('${EVE}', '${LIVE}', 1)`)).rejects.toThrow(/row-level security/);
    expect((await as(EVE, "UPDATE profiles SET display_name = 'x'")).affectedRows).toBe(0);
  });
});

describe("allowed writes", () => {
  it("a review updates the destination rating and cannot be out of range", async () => {
    await as(BOB, `INSERT INTO reviews (user_id, destination_id, rating, body) VALUES ('${BOB}', '${LIVE}', 4, 'Good')`);
    await as(ALICE, `INSERT INTO reviews (user_id, destination_id, rating) VALUES ('${ALICE}', '${LIVE}', 5)`);
    expect((await db.query(`SELECT rating_avg::float AS avg, rating_count AS n FROM destinations WHERE id = '${LIVE}'`)).rows).toEqual([{ avg: 4.5, n: 2 }]);
    await expect(as(BOB, "UPDATE reviews SET rating = 9")).rejects.toThrow(/rating_range/);
  });
  it("a user edits their own profile, favourites, collections and history", async () => {
    expect((await as(BOB, "UPDATE profiles SET display_name = 'Bob'")).affectedRows).toBe(1);
    await as(BOB, `INSERT INTO favorites (user_id, destination_id) VALUES ('${BOB}', '${LIVE}')`);
    await as(BOB, `INSERT INTO collections (user_id, name) VALUES ('${BOB}', 'European Trip')`);
    await as(BOB, `INSERT INTO travel_history (user_id, destination_id) VALUES ('${BOB}', '${LIVE}')`);
    expect((await as(BOB, "SELECT name FROM collections WHERE NOT is_public")).rows).toEqual([{ name: "European Trip" }]);
  });
});

describe("admin panel", () => {
  let owner: string;
  const rpc = async (user: string | null, call: string) => (await as(user, `SELECT * FROM ${call}`)).rows;
  const place = (over: object = {}) =>
    `admin_save_place('${JSON.stringify({ names: { en: "Zaamin's Peak", uz: " Zomin ", xx: "?", ru: "" }, descriptions: { en: "Pines." }, category_id: "nature", country_id: "UZ", latitude: 39.6, longitude: 68.4, status: "DRAFT", ...over }).replaceAll("'", "''")}')`;
  const image = { url: "https://x.example/a.jpg", width: 4, height: 3, author: "Umar", license: "CC BY 4.0", source_url: "" };
  const one = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows[0];

  beforeAll(async () => {
    await db.exec("SELECT private.create_admin('Owner', 'secret1')");
    owner = (await one("SELECT id FROM auth.users WHERE email = 'owner@users.worldlens.invalid'")).id as string;
  });

  it("makes the first super admin with a hashed password", async () => {
    const user = await one(`SELECT encrypted_password AS p, encrypted_password = extensions.crypt('secret1', encrypted_password) AS ok, (SELECT count(*)::int FROM auth.identities WHERE user_id = u.id) AS identities FROM auth.users u WHERE id = '${owner}'`);
    expect(user).toMatchObject({ ok: true, identities: 1 });
    expect(user.p).toMatch(/^\$2/);
    expect((await rpc(owner, "my_access()"))[0].my_access).toMatchObject({ name: "Owner", roles: ["USER", "SUPER_ADMIN"], pro: true });
  });
  it("nobody can call create_admin through the site", async () => {
    for (const user of [null, BOB, owner]) await expect(as(user, "SELECT private.create_admin('Hacker', 'secret1')")).rejects.toThrow(/permission denied/);
  });

  const calls = ["admin_stats()", "admin_list_users()", "admin_list_log()", "admin_list_subscriptions()", "admin_list_payments()", `admin_set_suspended('${ALICE}', true)`, `admin_set_role('${BOB}', 'SUPER_ADMIN', true)`, `admin_grant_pro('${BOB}', 12)`, `admin_revoke_pro('${BOB}')`,
    `admin_save_setting('prices', '{"currency":"USD","month":1,"year":1}')`, `admin_delete_place('${LIVE}')`, "admin_import_places('[]')", `admin_save_ad('{"title":"x"}')`, `admin_delete_ad('${LIVE}')`, place(),
    "admin_list_reviews()", "admin_list_reports()", `admin_hide_review('${LIVE}', true)`, `admin_close_report('destination', '${LIVE}', 'keep')`, "admin_health()", "admin_catalogue()"];
  it.each(calls)("refuses visitors and ordinary members: %s", async (call) => {
    await expect(rpc(null, call)).rejects.toThrow(/permission denied/);
    await expect(rpc(BOB, call)).rejects.toThrow(/forbidden/);
  });
  it("covers every admin function in the list above", async () => {
    const names = (await db.query<{ n: string }>("SELECT proname AS n FROM pg_proc WHERE proname LIKE 'admin\\_%'")).rows.map((r) => r.n).sort();
    expect([...new Set(calls.map((c) => c.split("(")[0]))].sort()).toEqual(names);
  });

  it("lists, searches and filters users", async () => {
    expect(await rpc(owner, "admin_list_users('ALICE@')")).toMatchObject([{ email: "alice@example.com", name: "Alice", roles: ["USER"], pro: false, total: 1 }]);
    expect((await rpc(owner, "admin_list_users('', 'staff')")).map((u) => u.name)).toEqual(["Owner"]);
    expect((await rpc(owner, "admin_list_users('', 'suspended')")).map((u) => u.email)).toEqual(["eve@example.com"]);
    expect(await rpc(owner, "admin_list_users('%')")).toEqual([]);
  });
  it("suspends a member, ends their sessions and restores them", async () => {
    await db.exec(`INSERT INTO auth.sessions (user_id) VALUES ('${BOB}')`);
    await rpc(owner, `admin_set_suspended('${BOB}', true)`);
    expect(await one(`SELECT banned_until > now() + interval '90 years' AS banned, (SELECT count(*)::int FROM auth.sessions WHERE user_id = u.id) AS sessions FROM auth.users u WHERE id = '${BOB}'`)).toEqual({ banned: true, sessions: 0 });
    await rpc(owner, `admin_set_suspended('${BOB}', false)`);
    expect(await one(`SELECT banned_until, (SELECT suspended_at FROM profiles WHERE id = u.id) AS s FROM auth.users u WHERE id = '${BOB}'`)).toEqual({ banned_until: null, s: null });
  });
  it("limits what each role can do", async () => {
    await rpc(owner, `admin_set_role('${ALICE}', 'ADMIN', true)`);
    await expect(rpc(ALICE, `admin_set_role('${ALICE}', 'SUPER_ADMIN', true)`)).rejects.toThrow(/forbidden/);
    await expect(rpc(ALICE, `admin_set_suspended('${owner}', true)`)).rejects.toThrow(/forbidden/);
    await expect(rpc(owner, `admin_set_suspended('${owner}', true)`)).rejects.toThrow(/own_account/);
    await expect(rpc(owner, `admin_set_role('${owner}', 'SUPER_ADMIN', false)`)).rejects.toThrow(/own_account/);
    await rpc(owner, `admin_set_role('${ALICE}', 'ADMIN', false)`);
    await rpc(owner, `admin_set_role('${ALICE}', 'CONTENT_MANAGER', true)`);
    await expect(rpc(ALICE, "admin_list_users()")).rejects.toThrow(/forbidden/);
    expect((await rpc(ALICE, "admin_stats()"))[0].admin_stats).toMatchObject({ revenue: null });
    await rpc(owner, `admin_set_role('${ALICE}', 'CONTENT_MANAGER', false)`);
    await expect(rpc(ALICE, "admin_stats()")).rejects.toThrow(/forbidden/);
  });

  it("gives PRO, extends it and takes it back", async () => {
    const pro = async () => ((await rpc(BOB, "my_access()"))[0].my_access as { pro: boolean }).pro;
    expect(await pro()).toBe(false);
    await rpc(owner, `admin_grant_pro('${BOB}', 1)`);
    await rpc(owner, `admin_grant_pro('${BOB}', 12)`);
    expect(await pro()).toBe(true);
    const list = await rpc(owner, "admin_list_subscriptions()");
    expect(list).toMatchObject([{ email: "bob@example.com", provider: "manual", status: "ACTIVE", total: 1 }]);
    expect((list[0].period_end as Date).getTime() - Date.now()).toBeGreaterThan(390 * 864e5);
    await rpc(owner, `admin_revoke_pro('${BOB}')`);
    expect(await pro()).toBe(false);
    await expect(rpc(owner, `admin_grant_pro('${BOB}', 0)`)).rejects.toThrow(/invalid_months/);
  });
  it("lets free members have three collections and PRO members more", async () => {
    const add = (n: number) => as(BOB, `INSERT INTO collections (user_id, name) SELECT '${BOB}', 'C' || n FROM generate_series(1, ${n}) n`);
    await db.exec(`DELETE FROM collections WHERE user_id = '${BOB}'`);
    await add(3);
    await expect(add(1)).rejects.toThrow(/collection_limit/);
    await rpc(owner, `admin_grant_pro('${BOB}', 1)`);
    await add(2);
    await rpc(owner, `admin_revoke_pro('${BOB}')`);
  });
  it("saves prices and refuses nonsense", async () => {
    await rpc(owner, `admin_save_setting('prices', '{"currency":"USD","month":499,"year":3999}')`);
    expect((await as(null, "SELECT value FROM platform_settings WHERE key = 'prices'")).rows).toEqual([{ value: { currency: "USD", month: 499, year: 3999 } }]);
    for (const [k, v] of [["prices", '{"currency":"usd","month":1,"year":1}'], ["prices", "{}"], ["free_collections", "0"], ["free_trips", "100"], ["free_trip_days", "61"], ["secret", "1"]]) await expect(rpc(owner, `admin_save_setting('${k}', '${v}')`)).rejects.toThrow(/invalid_setting/);
  });

  it("adds a place that visitors see only when it is published", async () => {
    const id = (await rpc(owner, place()))[0].admin_save_place as string;
    expect(await one(`SELECT slug, names, descriptions FROM destinations WHERE id = '${id}'`)).toEqual({ slug: "zaamins-peak", names: { en: "Zaamin's Peak", uz: "Zomin" }, descriptions: { en: "Pines." } });
    const seen = async (user: string | null) => (await as(user, `SELECT d.slug, i.url FROM destinations d LEFT JOIN destination_images i ON i.destination_id = d.id WHERE d.id = '${id}'`)).rows;
    expect(await seen(null)).toEqual([]);
    expect(await seen(owner)).toHaveLength(1);
    await expect(rpc(owner, place({ id, status: "PUBLISHED" }))).rejects.toThrow(/photo_required/);
    await rpc(owner, place({ id, status: "PUBLISHED", image }));
    await rpc(owner, place({ id, status: "PUBLISHED" })); // editing the text keeps the photo
    expect(await seen(null)).toEqual([{ slug: "zaamins-peak", url: image.url }]);
    expect((await one(`SELECT slug FROM destinations WHERE id = '${(await rpc(owner, place()))[0].admin_save_place}'`)).slug).toBe("zaamins-peak-2");
    await rpc(owner, `admin_delete_place('${id}')`);
    expect(await seen(owner)).toEqual([]);
  });
  it("refuses wrong places", async () => {
    await expect(rpc(owner, place({ names: { uz: "Zomin" } }))).rejects.toThrow(/name_required/);
    await expect(rpc(owner, place({ latitude: 91 }))).rejects.toThrow(/destinations_position/);
    await expect(rpc(owner, place({ country_id: "XX" }))).rejects.toThrow(/foreign key/);
    await expect(rpc(owner, place({ image: { ...image, author: " " } }))).rejects.toThrow(/author_required/);
    await expect(rpc(owner, place({ image: { ...image, source_url: "javascript:alert(1)" } }))).rejects.toThrow(/images_web/);
  });
  it("imports the starting catalogue once", async () => {
    const items = JSON.stringify([{ wikidata_id: "Q513", category_id: "mountain", country_id: "NP", names: { en: "Mount Everest" }, wiki: {}, latitude: 27.9, longitude: 86.9, is_unesco: false, popularity: 9, trend: -2, has_panorama: true, image }]);
    expect((await rpc(owner, `admin_import_places('${items}')`))[0].admin_import_places).toBe(1);
    expect((await rpc(owner, `admin_import_places('${items}')`))[0].admin_import_places).toBe(0);
    expect((await as(null, "SELECT slug, trend, (SELECT count(*)::int FROM destination_images i WHERE i.destination_id = d.id) AS photos FROM destinations d WHERE wikidata_id = 'Q513'")).rows).toEqual([{ slug: "mount-everest-q513", trend: -2, photos: 1 }]);
  });

  it("shows visitors only running advertisements", async () => {
    const id = (await rpc(owner, `admin_save_ad('{"title":"Tour","target_url":"https://t.example","is_active":true}')`))[0].admin_save_ad;
    await rpc(owner, `admin_save_ad('{"title":"Later","target_url":"https://t.example"}')`);
    expect((await as(null, "SELECT title FROM advertisements")).rows).toEqual([{ title: "Tour" }]);
    expect((await as(owner, "SELECT title FROM advertisements")).rows).toHaveLength(2);
    await expect(rpc(owner, `admin_save_ad('{"title":"Bad","target_url":"javascript:alert(1)"}')`)).rejects.toThrow(/ads_web/);
    await rpc(owner, `admin_delete_ad('${id}')`);
    expect((await as(null, "SELECT title FROM advertisements")).rows).toEqual([]);
  });
  it("lets only editors upload photos", async () => {
    const upload = (user: string) => as(user, "INSERT INTO storage.objects (bucket_id, name) VALUES ('places', 'a.jpg')");
    await expect(upload(BOB)).rejects.toThrow(/row-level security/);
    await upload(owner);
    await expect(as(owner, "INSERT INTO storage.objects (bucket_id, name) VALUES ('other', 'a.jpg')")).rejects.toThrow(/row-level security/);
  });
  it("writes every change to the log", async () => {
    const log = await rpc(owner, "admin_list_log(200)");
    expect(new Set(log.map((l) => l.action))).toEqual(new Set(["test", "role.grant", "role.revoke", "user.suspend", "user.restore", "pro.grant", "pro.revoke", "setting.save", "place.add", "place.edit", "place.delete", "place.import", "ad.save", "ad.delete"]));
    expect(log[0]).toMatchObject({ actor: "Owner" });
    expect(log.find((l) => l.action === "pro.grant")).toMatchObject({ target_name: "Bob" });
  });
});

describe("saved places follow the account", () => {
  const sync = async (user: string, saved: string[], recent: string[], merge: boolean) => (await as(user, `SELECT sync_places('{${saved}}', '{${recent}}', ${merge}) AS r`)).rows[0].r;
  it("adds what the browser had, then follows the account", async () => {
    await db.exec(`DELETE FROM favorites WHERE user_id = '${BOB}'; DELETE FROM travel_history WHERE user_id = '${BOB}'`);
    expect(await sync(BOB, ["registan", "Q999"], ["Q513"], true)).toEqual({ saved: ["registan", "Q999"], recent: ["Q513"] });
    await as(BOB, "SELECT save_place('Q513', true)");
    await as(BOB, "SELECT save_place('registan', false)");
    await as(BOB, "SELECT record_visit('registan')");
    await as(BOB, "SELECT record_visit('registan')");
    expect(await sync(BOB, ["registan"], [], false)).toEqual({ saved: ["Q513"], recent: ["registan", "Q513"] });
    expect((await as(BOB, "SELECT * FROM travel_history")).rows).toHaveLength(2);
  });
  it("is closed to visitors and suspended members", async () => {
    await expect(as(null, "SELECT save_place('Q513', true)")).rejects.toThrow(/permission denied/);
    await expect(as(EVE, "SELECT save_place('Q513', true)")).rejects.toThrow(/row-level security/);
  });
});

describe("plans and collections", () => {
  type List = { kind: string; id: string; name: string; version: string; slug: string; days?: number; items: { place: string; day?: number; note: string }[] };
  const save = async (user: string | null, list: object) => (await as(user, `SELECT save_list('${JSON.stringify(list).replaceAll("'", "''")}') AS r`)).rows[0].r as List;
  const mine = async (user: string) => (await as(user, "SELECT my_lists() AS r")).rows[0].r as List[];
  const shared = async (user: string | null, slug: string) => (await as(user, `SELECT shared_list('${slug}') AS r`)).rows[0]?.r ?? null;
  const trip = { kind: "trip", name: " Silk Road ", days: 3, start_date: "2027-04-02", items: [{ place: "Q513", day: 2, note: "Boots" }, { place: "registan", day: 1 }, { place: "registan", day: 9 }, { place: "Q999", day: 1 }] };

  beforeAll(() => db.exec("DELETE FROM collections; DELETE FROM trips"));

  it("makes a plan, keeps its order and drops places it does not know", async () => {
    const made = await save(BOB, trip);
    expect(made).toMatchObject({ kind: "trip", name: "Silk Road", days: 3, start_date: "2027-04-02", is_public: false });
    expect(made.items).toEqual([{ place: "registan", day: 1, note: "" }, { place: "Q513", day: 2, note: "Boots" }, { place: "registan", day: 3, note: "" }]);
    const turned = await save(BOB, { ...made, days: 2, items: made.items.toReversed() });
    expect(turned.items.map((i) => [i.place, i.day])).toEqual([["registan", 1], ["registan", 2], ["Q513", 2]]);
    expect(await mine(BOB)).toEqual([turned]);
  });
  it("refuses to overwrite what another device saved", async () => {
    const [old] = await mine(BOB);
    await save(BOB, { ...old, name: "Newer" });
    await expect(save(BOB, { ...old, name: "Older" })).rejects.toThrow(/changed_elsewhere/);
    expect((await mine(BOB))[0].name).toBe("Newer");
  });
  it("keeps places that are hidden for a while", async () => {
    await db.exec(`UPDATE destinations SET status = 'DRAFT' WHERE wikidata_id = 'Q513'`);
    const [list] = await mine(BOB);
    expect(list.items).toHaveLength(2);
    await save(BOB, list);
    await db.exec(`UPDATE destinations SET status = 'PUBLISHED' WHERE wikidata_id = 'Q513'`);
    expect((await mine(BOB))[0].items).toHaveLength(3);
  });
  it("makes a collection with every place once", async () => {
    const made = await save(BOB, { kind: "collection", name: "Peaks", items: [{ place: "Q513", note: "x" }, { place: "registan" }, { place: "Q513" }] });
    expect(made.items).toEqual([{ place: "Q513", note: "x" }, { place: "registan", note: "" }]);
    expect((await mine(BOB)).map((l) => l.kind)).toEqual(["trip", "collection"]);
    await expect(save(BOB, { ...made, name: "  " })).rejects.toThrow(/name_required/);
    await expect(save(BOB, { ...made, items: Array(201).fill({ place: "Q513" }) })).rejects.toThrow(/too_many_places/);
  });
  it("opens a shared list only to people with its link, without the owner's id", async () => {
    for (const list of await mine(BOB)) {
      expect(await shared(null, list.slug)).toBeNull();
      const open = await save(BOB, { ...list, is_public: true });
      const seen = (await shared(null, list.slug)) as Record<string, unknown>;
      expect(seen).toMatchObject({ name: list.name, by: "Bob", items: list.items });
      expect(JSON.stringify(seen)).not.toContain(BOB);
      expect(seen).not.toHaveProperty("id");
      await save(BOB, { ...open, is_public: false });
      expect(await shared(ALICE, list.slug)).toBeNull();
    }
    await db.exec(`UPDATE trips SET is_public = true; UPDATE profiles SET suspended_at = now() WHERE id = '${BOB}'`);
    expect(await shared(null, (await mine(BOB))[0].slug)).toBeNull();
    await db.exec(`UPDATE profiles SET suspended_at = NULL WHERE id = '${BOB}'`);
  });
  it("is closed to other people, visitors and suspended members", async () => {
    const [list, collection] = await mine(BOB);
    expect(await mine(ALICE)).toEqual([]);
    for (const l of [list, collection]) {
      await expect(save(ALICE, { ...l, name: "Stolen" })).rejects.toThrow(/not_found/);
      expect((await as(ALICE, `SELECT delete_list('${l.id}') AS r`)).rows).toEqual([{ r: false }]);
    }
    await expect(as(ALICE, `INSERT INTO trip_stops (trip_id, destination_id) VALUES ('${list.id}', '${LIVE}')`)).rejects.toThrow(/row-level security/);
    await expect(as(ALICE, `INSERT INTO trips (user_id, name) VALUES ('${BOB}', 'x')`)).rejects.toThrow(/row-level security/);
    for (const call of ["my_lists()", "save_list('{}')", `delete_list('${list.id}')`]) await expect(as(null, `SELECT ${call}`)).rejects.toThrow(/permission denied/);
    await expect(save(EVE, trip)).rejects.toThrow(/row-level security/);
  });
  it("limits the free plan and frees it with PRO", async () => {
    await expect(save(BOB, { ...trip, days: 8 })).rejects.toThrow(/day_limit/);
    await save(BOB, trip);
    await save(BOB, trip);
    await expect(save(BOB, trip)).rejects.toThrow(/trip_limit/);
    const period = "now(), now() + interval '1 month'";
    await db.exec(`INSERT INTO subscriptions (user_id, provider, provider_ref, interval, status, current_period_start, current_period_end) VALUES ('${BOB}', 'manual', 'plans', 'MONTH', 'ACTIVE', ${period})`);
    const long = await save(BOB, { ...trip, days: 30 });
    await expect(save(BOB, { ...trip, days: 61 })).rejects.toThrow(/trips_days/);
    await db.exec("DELETE FROM subscriptions WHERE provider_ref = 'plans'");
    // What was made with PRO can still be read and edited, but not made longer
    const edited = await save(BOB, { ...long, name: "Long" });
    await expect(save(BOB, { ...edited, days: 31 })).rejects.toThrow(/day_limit/);
  });
  it("deletes a list with its places", async () => {
    for (const { id } of await mine(BOB)) expect((await as(BOB, `SELECT delete_list('${id}') AS r`)).rows).toEqual([{ r: true }]);
    expect(await mine(BOB)).toEqual([]);
    expect((await db.query("SELECT 1 FROM trip_stops UNION ALL SELECT 1 FROM collection_items")).rows).toEqual([]);
  });
});

describe("profile photos", () => {
  const upload = (user: string, folder: string, name = "avatar") => as(user, `INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', '${folder}/${name}')`);
  it("go only into the member's own place", async () => {
    await upload(BOB, BOB);
    await expect(upload(BOB, ALICE)).rejects.toThrow(/row-level security/);
    await expect(upload(BOB, BOB, "other")).rejects.toThrow(/row-level security/);
    await expect(upload(EVE, EVE)).rejects.toThrow(/row-level security/);
    expect((await as(ALICE, "DELETE FROM storage.objects WHERE bucket_id = 'avatars'")).affectedRows).toBe(0);
    expect((await as(BOB, "DELETE FROM storage.objects WHERE bucket_id = 'avatars'")).affectedRows).toBe(1);
  });
  it("are linked only to the member's own file", async () => {
    await as(BOB, `UPDATE profiles SET avatar_path = '${BOB}/avatar?v=17'`);
    expect(((await as(BOB, "SELECT my_access() AS a")).rows[0].a as { avatar: string }).avatar).toBe(`${BOB}/avatar?v=17`);
    for (const path of [`${ALICE}/avatar?v=1`, "https://x.example/a.png", `${BOB}/avatar?v=1&x`]) await expect(as(BOB, `UPDATE profiles SET avatar_path = '${path}'`)).rejects.toThrow(/profiles_avatar/);
  });
});

describe("the travel journal", () => {
  const add = (user: string, more = "") => as(user, `INSERT INTO visits (name, latitude, longitude, place${more ? ", photos" : ""}) VALUES ('Registan', 39.65, 66.97, 'Q1373583'${more}) RETURNING id`);
  const file = (user: string, folder: string, name = crypto.randomUUID() + ".webp") => as(user, `INSERT INTO storage.objects (bucket_id, name) VALUES ('journal', '${folder}/${name}')`);
  it("belongs to its owner alone", async () => {
    const id = (await add(BOB)).rows[0].id;
    expect((await as(BOB, "SELECT * FROM visits")).rows).toHaveLength(1);
    expect((await as(ALICE, "SELECT * FROM visits")).rows).toHaveLength(0);
    await expect(as(null, "SELECT * FROM visits")).rejects.toThrow(/permission denied/);
    expect((await as(ALICE, `UPDATE visits SET note = 'x' WHERE id = '${id}'`)).affectedRows).toBe(0);
    expect((await as(ALICE, `DELETE FROM visits WHERE id = '${id}'`)).affectedRows).toBe(0);
    expect((await as(BOB, `UPDATE visits SET note = 'At sunset', visited_on = '2025-05-01' WHERE id = '${id}'`)).affectedRows).toBe(1);
  });
  it("cannot be written for somebody else, nor by a suspended member", async () => {
    await expect(as(BOB, `INSERT INTO visits (user_id, name, latitude, longitude) VALUES ('${ALICE}', 'x', 1, 1)`)).rejects.toThrow(/row-level security/);
    await expect(as(BOB, `UPDATE visits SET user_id = '${ALICE}'`)).rejects.toThrow(/row-level security/);
    await expect(add(EVE)).rejects.toThrow(/row-level security/);
  });
  it("refuses impossible entries", async () => {
    await expect(add(BOB, `, '${JSON.stringify(Array(13).fill({}))}'`)).rejects.toThrow(/visits_photos/);
    await expect(add(BOB, ", '{}'")).rejects.toThrow(/visits_photos/);
    await expect(as(BOB, "INSERT INTO visits (name, latitude, longitude) VALUES (' ', 1, 1)")).rejects.toThrow(/visits_name/);
    await expect(as(BOB, "INSERT INTO visits (name, latitude, longitude) VALUES ('x', 91, 1)")).rejects.toThrow(/visits_position/);
  });
  it("keeps photos in the member's own folder, unseen by others, up to the limit", async () => {
    await file(BOB, BOB);
    await expect(file(BOB, ALICE)).rejects.toThrow(/row-level security/);
    await expect(file(BOB, BOB, "page.html")).rejects.toThrow(/row-level security/);
    await expect(file(EVE, EVE)).rejects.toThrow(/row-level security/);
    expect((await as(ALICE, "SELECT * FROM storage.objects WHERE bucket_id = 'journal'")).rows).toHaveLength(0);
    expect((await as(ALICE, "DELETE FROM storage.objects WHERE bucket_id = 'journal'")).affectedRows).toBe(0);
    await db.exec("UPDATE platform_settings SET value = '1' WHERE key = 'free_photos'");
    await expect(file(BOB, BOB)).rejects.toThrow(/row-level security/);
    await db.exec("UPDATE platform_settings SET value = '60' WHERE key = 'free_photos'");
    expect((await as(BOB, "DELETE FROM storage.objects WHERE bucket_id = 'journal'")).affectedRows).toBe(1);
  });
  it("goes when the account is emptied", async () => {
    await add(ALICE);
    await db.transaction(async (tx) => {
      await tx.exec(`UPDATE profiles SET deleted_at = now() WHERE id = '${ALICE}'`);
      expect((await tx.query(`SELECT * FROM visits WHERE user_id = '${ALICE}'`)).rows).toHaveLength(0);
      await tx.rollback();
    });
    await db.exec("DELETE FROM visits");
  });
});

describe("online payment", () => {
  const PAYER = "00000000-0000-0000-0000-0000000000fa";
  const days = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
  const sub = (over: object = {}) => ({ ref: "sub_1", interval: "MONTH", next_interval: null, status: "ACTIVE", starts: days(-1), ends: days(29), cancels: false, amount: 499, currency: "usd", created: days(-1), ...over });
  const pay = (over: object = {}) => ({ ref: "ord_1", subscription: "sub_1", amount: 599, tax: 100, currency: "usd", status: "SUCCEEDED", refunded: 0, created: days(-1), ...over });
  /** The way the server calls it, with the secret key */
  const sync = (subs: object[], pays: object[] = [], at = new Date().toISOString(), user = PAYER, provider = "polar") =>
    db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE service_role");
      return (await tx.query<{ ok: boolean }>("SELECT billing_sync($1, $2, $3, $4, $5) AS ok", [user, provider, at, JSON.stringify(subs), JSON.stringify(pays)])).rows[0].ok;
    });
  const access = async () => (await as(PAYER, "SELECT my_access() AS a")).rows[0].a as { pro: boolean; pro_until: string | null };
  beforeAll(async () => void (await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${PAYER}', 'payer@example.com')`)));

  it("cannot be written by anyone who uses the site", async () => {
    const owner = (await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = 'owner@users.worldlens.invalid'")).rows[0].id;
    for (const user of [null, PAYER, owner]) await expect(as(user, `SELECT billing_sync('${PAYER}', 'polar', now(), '[]', '[]')`)).rejects.toThrow(/permission denied/);
    await expect(as(PAYER, `INSERT INTO subscriptions (user_id, provider, provider_ref, interval, status, current_period_start, current_period_end) VALUES ('${PAYER}', 'polar', 'x', 'YEAR', 'ACTIVE', now(), now() + interval '1 year')`)).rejects.toThrow(/permission denied/);
    await expect(as(PAYER, "UPDATE subscriptions SET status = 'ACTIVE'")).rejects.toThrow(/permission denied/);
  });
  it("turns PRO on, and an older answer never overwrites a newer one", async () => {
    expect((await access()).pro).toBe(false);
    expect(await sync([sub()], [pay()])).toBe(true);
    expect(await access()).toMatchObject({ pro: true });
    await sync([sub({ status: "CANCELED" })], [pay({ status: "PENDING" })], days(-0.01));
    expect((await access()).pro).toBe(true);
    expect((await as(PAYER, "SELECT status, amount_minor, tax_minor, currency, subscription_id IS NOT NULL AS linked FROM payment_transactions")).rows).toEqual([{ status: "SUCCEEDED", amount_minor: 599, tax_minor: 100, currency: "USD", linked: true }]);
    expect((await as(BOB, "SELECT 1 FROM payment_transactions")).rows).toEqual([]);
  });
  it("gives a renewing subscription one more day, but not one that was cancelled", async () => {
    await sync([sub({ starts: days(-30), ends: days(-0.5) })]);
    expect((await access()).pro).toBe(true);
    await sync([sub({ starts: days(-30), ends: days(-0.5), cancels: true })]);
    expect((await access()).pro).toBe(false);
    await sync([sub({ starts: days(-32), ends: days(-2) })]);
    expect((await access()).pro).toBe(false);
  });
  it("ends PRO when the provider ends it, and records refunds", async () => {
    await sync([sub({ interval: "YEAR", next_interval: "MONTH" })]);
    expect((await access()).pro).toBe(true);
    await sync([sub({ status: "CANCELED", ends: days(-1) })], [pay({ status: "PARTIALLY_REFUNDED", refunded: 200 }), pay({ ref: "ord_2", refunded: 9999, status: "REFUNDED" })]);
    expect((await access()).pro).toBe(false);
    expect((await as(PAYER, "SELECT refunded_minor FROM payment_transactions ORDER BY provider_ref")).rows).toEqual([{ refunded_minor: 200 }, { refunded_minor: 599 }]);
  });
  it("shows staff the payments and counts revenue without tax", async () => {
    const owner = (await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = 'owner@users.worldlens.invalid'")).rows[0].id;
    expect((await as(owner, "SELECT * FROM admin_list_payments()")).rows).toMatchObject([{ email: "payer@example.com", provider: "polar", total: 2 }, {}]);
    expect(((await as(owner, "SELECT admin_stats() AS s")).rows[0].s as { revenue: unknown }).revenue).toEqual([{ currency: "USD", minor: 299 }]);
  });
  it("leaves other people's rows, unknown members and PRO given by staff alone", async () => {
    await sync([sub({ interval: "YEAR" })], [], days(1), BOB);
    expect((await db.query("SELECT user_id, interval FROM subscriptions WHERE provider_ref = 'sub_1'")).rows).toEqual([{ user_id: PAYER, interval: "MONTH" }]);
    expect(await sync([sub()], [], days(1), "00000000-0000-0000-0000-0000000000ff")).toBe(false);
    await expect(sync([sub()], [], days(1), PAYER, "manual")).rejects.toThrow(/invalid_provider/);
  });
});

describe("reviews, reports and notifications", () => {
  const CARLA = "00000000-0000-0000-0000-0000000000c1", DAN = "00000000-0000-0000-0000-0000000000d1", MOD = "00000000-0000-0000-0000-0000000000f1";
  const PLACE = "10000000-0000-0000-0000-000000000009";
  type Row = Record<string, unknown>;
  const one = async (user: string | null, sql: string) => Object.values((await as(user, sql)).rows[0] as Row)[0] as Row;
  const reviews = (user: string | null) => one(user, "SELECT place_reviews('khiva')") as Promise<{ average: number; count: number; stars: number[]; mine: Row | null; items: Row[] }>;
  const news = async (user: string) => (await as(user, "SELECT type, payload FROM notifications ORDER BY created_at, id")).rows as { type: string; payload: Row }[];
  const review = async (user: string) => (await db.query<{ id: string }>(`SELECT id FROM reviews WHERE user_id = '${user}' AND destination_id = '${PLACE}'`)).rows[0]?.id;

  beforeAll(async () => {
    await db.exec(`
      INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('${CARLA}', 'carla@example.com', '{"display_name":"Carla"}'), ('${DAN}', 'dan@example.com', '{"display_name":"Dan"}'), ('${MOD}', 'mod@example.com', '{"display_name":"Mod"}');
      INSERT INTO user_roles (user_id, role) VALUES ('${MOD}', 'MODERATOR');
      INSERT INTO destinations (id, slug, category_id, country_id, names, latitude, longitude, status) VALUES ('${PLACE}', 'khiva', 'historical', 'UZ', '{"en":"Khiva"}', 41.4, 60.4, 'PUBLISHED');`);
  });

  it("shows everyone the reviews, with the writer's name and nothing else about them", async () => {
    expect(await reviews(null)).toMatchObject({ average: 0, count: 0, stars: [0, 0, 0, 0, 0], mine: null, items: [] });
    await as(CARLA, "SELECT save_review('khiva', 4, '  Quiet in the morning ')");
    await as(CARLA, "SELECT save_review('khiva', 5, 'Quiet in the morning')"); // changes the first one
    await as(DAN, "SELECT save_review('khiva', 2, NULL)");
    const seen = await reviews(null);
    expect(seen).toMatchObject({ average: 3.5, count: 2, stars: [0, 1, 0, 0, 1], mine: null });
    expect(Object.keys(seen.items[0]).sort()).toEqual(["at", "avatar", "body", "id", "name", "rating"]);
    expect(seen.items.map((r) => r.name).sort()).toEqual(["Carla", "Dan"]);
    const own = await reviews(CARLA);
    expect(own.mine).toMatchObject({ rating: 5, body: "Quiet in the morning", hidden: false });
    expect(own.items.map((r) => r.name)).toEqual(["Dan"]);
  });
  it("refuses reviews from visitors, suspended members, for hidden places and out of range", async () => {
    await expect(as(null, "SELECT save_review('khiva', 5, 'x')")).rejects.toThrow(/permission denied/);
    await expect(as(EVE, "SELECT save_review('khiva', 5, 'x')")).rejects.toThrow(/row-level security/);
    await expect(as(CARLA, "SELECT save_review('draft', 5, 'x')")).rejects.toThrow(/not_found/);
    await expect(as(CARLA, "SELECT save_review('khiva', 6, 'x')")).rejects.toThrow(/rating_range/);
  });
  it("takes a report once for each thing, and only about something that is there", async () => {
    const id = await review(CARLA);
    await as(DAN, `SELECT report('review', '${id}', 'offensive', 'Rude')`);
    await as(DAN, `SELECT report('review', '${id}', 'spam', 'An advert')`);
    await as(DAN, "SELECT report('destination', 'khiva', 'wrong')");
    expect((await as(DAN, "SELECT target_type, category, reason FROM reports ORDER BY target_type")).rows).toEqual([
      { target_type: "destination", category: "wrong", reason: "" },
      { target_type: "review", category: "spam", reason: "An advert" },
    ]);
    await expect(as(CARLA, `SELECT report('review', '${id}', 'spam')`)).rejects.toThrow(/not_found/); // her own
    await expect(as(DAN, "SELECT report('review', 'x', 'spam')")).rejects.toThrow(/not_found/);
    await expect(as(DAN, "SELECT report('user', 'x', 'spam')")).rejects.toThrow(/not_found/);
    await expect(as(DAN, "SELECT report('destination', 'khiva', 'nonsense')")).rejects.toThrow(/reports_category/);
    await expect(as(EVE, "SELECT report('destination', 'khiva', 'wrong')")).rejects.toThrow(/forbidden/);
    await expect(as(null, "SELECT report('destination', 'khiva', 'wrong')")).rejects.toThrow(/permission denied/);
    await expect(as(DAN, `INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES ('${DAN}', 'review', '1', 'x')`)).rejects.toThrow(/permission denied/);
  });
  it("is moderated only by staff, who see what was reported and by whom", async () => {
    for (const sql of ["admin_list_reviews()", "admin_list_reports()", `admin_hide_review('${await review(CARLA)}', true)`, "admin_close_report('destination', 'x', 'keep')", "admin_health()"])
      await expect(as(DAN, `SELECT ${sql}`), sql).rejects.toThrow(/forbidden/);
    await expect(as(MOD, "SELECT admin_health()")).rejects.toThrow(/forbidden/);
    const open = (await as(MOD, "SELECT * FROM admin_list_reports()")).rows as Row[];
    expect(open).toHaveLength(2);
    expect(open.find((r) => r.target_type === "review")).toMatchObject({ notes: [{ category: "spam", note: "An advert", name: "Dan" }], subject: { name: "Carla", rating: 5, body: "Quiet in the morning", place: "khiva", hidden: false } });
    expect((await as(MOD, "SELECT name, reports FROM admin_list_reviews('khiva') ORDER BY name")).rows).toEqual([{ name: "Carla", reports: 1 }, { name: "Dan", reports: 0 }]);
    expect((await as(MOD, "SELECT name FROM admin_list_reviews('MORNING', 'text')")).rows).toEqual([{ name: "Carla" }]);
  });
  it("hides a review from everyone but its writer, tells both sides, and can bring it back", async () => {
    const id = await review(CARLA);
    await as(MOD, `SELECT admin_close_report('review', '${id}', 'remove')`);
    expect(await reviews(null)).toMatchObject({ average: 2, count: 1 });
    expect((await reviews(CARLA)).mine).toMatchObject({ hidden: true });
    expect(await news(CARLA)).toMatchObject([{ type: "review_hidden", payload: { place: "khiva", names: { en: "Khiva" } } }]);
    expect(await news(DAN)).toMatchObject([{ type: "report_resolved", payload: { about: "review" } }]);
    await as(MOD, "SELECT admin_close_report('destination', '" + PLACE + "', 'fixed')");
    expect((await news(DAN)).map((n) => n.type)).toEqual(["report_resolved", "report_resolved"]);
    expect((await as(MOD, "SELECT * FROM admin_list_reports()")).rows).toEqual([]);
    expect((await as(MOD, "SELECT * FROM admin_list_reports(false)")).rows).toHaveLength(2);
    await as(CARLA, "SELECT save_review('khiva', 5, 'Changed')"); // stays hidden
    expect((await reviews(null)).count).toBe(1);
    await as(MOD, `SELECT admin_hide_review('${id}', false)`);
    expect((await reviews(null)).count).toBe(2);
    await expect(as(MOD, `SELECT admin_hide_review('${id}', false)`)).rejects.toThrow(/not_found/);
    expect((await db.query("SELECT action FROM admin_audit_logs WHERE target_type IN ('review', 'destination') ORDER BY id")).rows).toEqual([{ action: "review.hide" }, { action: "report.fixed" }, { action: "review.restore" }]);
  });
  it("takes a reported shared list off the web and tells its owner", async () => {
    await as(CARLA, "INSERT INTO trips (user_id, name, is_public) VALUES (auth.uid(), 'Bad plan', true)");
    const { id, slug } = (await db.query<{ id: string; slug: string }>("SELECT id, share_slug AS slug FROM trips WHERE name = 'Bad plan'")).rows[0];
    await as(DAN, `SELECT report('list', '${slug}', 'offensive')`);
    expect((await as(MOD, "SELECT subject FROM admin_list_reports()")).rows).toMatchObject([{ subject: { list: "Bad plan", slug, shared: true, name: "Carla" } }]);
    await expect(as(MOD, `SELECT admin_close_report('list', '${id}', 'fixed')`)).rejects.toThrow(/invalid_action/);
    await as(MOD, `SELECT admin_close_report('list', '${id}', 'remove')`);
    expect(await one(null, `SELECT shared_list('${slug}')`)).toBeNull();
    expect((await news(CARLA)).at(-1)).toMatchObject({ type: "list_unshared", payload: { name: "Bad plan" } });
  });
  it("lets members read and mark only their own notifications", async () => {
    expect(await one(DAN, "SELECT my_access()")).toMatchObject({ unread: 3 });
    expect((await as(BOB, `UPDATE notifications SET read_at = now() WHERE user_id = '${DAN}'`)).affectedRows).toBe(0);
    await as(DAN, "UPDATE notifications SET read_at = now() WHERE read_at IS NULL");
    expect(await one(DAN, "SELECT my_access()")).toMatchObject({ unread: 0 });
    await expect(as(DAN, `INSERT INTO notifications (user_id, type) VALUES ('${DAN}', 'pro_given')`)).rejects.toThrow(/permission denied/);
    await expect(as(DAN, "UPDATE notifications SET type = 'x'")).rejects.toThrow(/permission denied/);
  });
  it("tells about PRO: given, about to end, ended and a payment that failed", async () => {
    const owner = (await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = 'owner@users.worldlens.invalid'")).rows[0].id;
    const types = async () => (await news(CARLA)).map((n) => n.type).filter((x) => x.startsWith("p"));
    await as(owner, `SELECT admin_grant_pro('${CARLA}', 1)`);
    await as(owner, `SELECT admin_grant_pro('${CARLA}', 1)`);
    expect(await types()).toEqual(["pro_given", "pro_given"]);
    await db.exec(`UPDATE subscriptions SET current_period_start = now() - interval '29 days', current_period_end = now() + interval '1 day' WHERE user_id = '${CARLA}'`);
    for (let i = 0; i < 2; i++) await as(CARLA, "SELECT my_access()");
    expect((await types()).slice(2)).toEqual(["pro_ends"]);
    await db.exec(`UPDATE subscriptions SET current_period_end = now() - interval '1 hour' WHERE user_id = '${CARLA}'`);
    for (let i = 0; i < 2; i++) await as(CARLA, "SELECT my_access()");
    expect((await types()).slice(3)).toEqual(["pro_ended"]);
    const row = (status: string) => `SELECT billing_sync('${CARLA}', 'polar', clock_timestamp(), '[{"ref":"c1","interval":"MONTH","status":"${status}","starts":"${new Date().toISOString()}","ends":"${new Date(Date.now() + 864e6).toISOString()}","cancels":false,"amount":599,"currency":"usd"}]', '[]')`;
    for (const status of ["ACTIVE", "ACTIVE", "PAST_DUE", "PAST_DUE", "ACTIVE", "EXPIRED"]) await db.query(row(status));
    expect((await types()).slice(4)).toEqual(["pro_started", "payment_late", "pro_ended"]);
  });
  it("sends news to phones once, only through the server", async () => {
    const token = "ExponentPushToken[abcdefghij1234567890ab]";
    await expect(as(DAN, "SELECT save_push_token('https://evil.example')")).rejects.toThrow(/invalid_token/);
    await as(DAN, `SELECT save_push_token('${token}')`);
    await as(CARLA, `SELECT save_push_token('${token}')`); // someone else signs in on the same phone
    await expect(as(CARLA, "SELECT * FROM push_batch()")).rejects.toThrow(/permission denied/);
    await expect(as(CARLA, "SELECT * FROM push_tokens")).rejects.toThrow(/permission denied/);
    const sent = (await db.query<{ token: string; locale: string }>("SELECT * FROM push_batch()")).rows;
    expect(sent.length).toBeGreaterThan(3);
    expect(new Set(sent.map((s) => s.token))).toEqual(new Set([token]));
    expect((await db.query("SELECT * FROM push_batch()")).rows).toEqual([]);
    await as(DAN, `SELECT forget_push_token('${token}')`);
    expect((await db.query("SELECT user_id FROM push_tokens")).rows).toEqual([{ user_id: CARLA }]);
    await db.query("SELECT drop_push_tokens($1)", [[token]]);
    expect((await db.query("SELECT * FROM push_tokens")).rows).toEqual([]);
  });
  it("counts the questions to the assistant and stops at the limit of the plan", async () => {
    expect(await one(DAN, "SELECT ask_question()")).toEqual({ limit: 5, left: 5, pro: false });
    for (let i = 4; i >= 0; i--) expect(await one(DAN, "SELECT ask_question(true)")).toMatchObject({ left: i });
    await expect(as(DAN, "SELECT ask_question(true)")).rejects.toThrow(/question_limit/);
    await expect(as(DAN, `SELECT return_question('${DAN}')`)).rejects.toThrow(/permission denied/);
    await db.query(`SELECT return_question('${DAN}')`);
    expect(await one(DAN, "SELECT ask_question()")).toMatchObject({ left: 1 });
    expect(await one(MOD, "SELECT ask_question()")).toMatchObject({ limit: 50, pro: true });
    await expect(as(null, "SELECT ask_question()")).rejects.toThrow(/permission denied/);
  });
  it("adds up what the server counted, for the owner to see", async () => {
    const owner = (await db.query<{ id: string }>("SELECT id FROM auth.users WHERE email = 'owner@users.worldlens.invalid'")).rows[0].id;
    await expect(as(DAN, "SELECT record_platform('[]', '[]')")).rejects.toThrow(/permission denied/);
    for (const error of [null, "timeout"])
      await db.query("SELECT record_platform($1, $2)", [
        JSON.stringify([{ service: "geoapify", calls: 2, failures: error ? 1 : 0, ms: 300, error }]),
        JSON.stringify([{ key: "k1", source: "browser", message: "Oops", path: "/explore", count: 3 }]),
      ]);
    const health = await one(owner, "SELECT admin_health()");
    expect(health.usage).toMatchObject([{ service: "geoapify", calls: 4, failures: 1, total_ms: 600, last_error: "timeout" }]);
    expect(health.errors).toMatchObject([{ message: "Oops", count: 6, source: "browser" }]);
    expect(Number(health.database_bytes)).toBeGreaterThan(0);
    const stats = await one(owner, "SELECT admin_stats()") as { growth: { count: number }[]; reviews: number; open_reports: number; top_countries: { names: { en: string } }[] };
    expect(stats.growth).toHaveLength(30);
    expect(stats.growth.at(-1)!.count).toBeGreaterThan(3);
    expect(stats).toMatchObject({ open_reports: 0 });
    expect(stats.top_countries.map((c) => c.names.en)).toContain("Uzbekistan");
    await db.query("SELECT daily_work()");
    const catalogue = (await one(owner, "SELECT admin_catalogue()")) as { places: number; languages: { id: string; names: number }[]; countries: { id: string; places: number }[] };
    expect(catalogue.languages.map((l) => l.id)).toEqual(["en", "uz", "ru", "es", "fr", "de", "ar", "zh", "ja"]);
    expect(catalogue.languages[0].names).toBe(catalogue.places);
    expect(catalogue.countries).toHaveLength(249);
    expect(catalogue.countries.reduce((n, c) => n + c.places, 0)).toBe(catalogue.places);
  });
  it("deletes an account with everything in it, and keeps only the payments of someone who paid", async () => {
    await as(DAN, "SELECT delete_my_account()");
    expect((await db.query(`SELECT 1 FROM auth.users WHERE id = '${DAN}'`)).rows).toEqual([]);
    expect((await db.query(`SELECT 1 FROM reviews WHERE user_id = '${DAN}'`)).rows).toEqual([]);
    expect((await reviews(null)).count).toBe(1);

    await expect(as(MOD, "SELECT delete_my_account()")).rejects.toThrow(/staff_account/);
    await expect(as(null, "SELECT delete_my_account()")).rejects.toThrow(/permission denied/);
    await db.exec(`UPDATE subscriptions SET status = 'ACTIVE' WHERE user_id = '${CARLA}' AND provider = 'polar'`);
    await expect(as(CARLA, "SELECT delete_my_account()")).rejects.toThrow(/active_subscription/);
    await db.exec(`UPDATE subscriptions SET cancel_at_period_end = true WHERE user_id = '${CARLA}' AND provider = 'polar'`);
    await as(CARLA, "SELECT delete_my_account()");
    expect((await db.query(`SELECT display_name, deleted_at IS NOT NULL AS gone FROM profiles WHERE id = '${CARLA}'`)).rows).toEqual([{ display_name: "Deleted account", gone: true }]);
    expect((await db.query(`SELECT email, encrypted_password FROM auth.users WHERE id = '${CARLA}'`)).rows).toEqual([{ email: `${CARLA}@deleted.invalid`, encrypted_password: "" }]);
    for (const table of ["reviews", "trips", "notifications", "favorites"]) expect((await db.query(`SELECT 1 FROM ${table} WHERE user_id = '${CARLA}'`)).rows, table).toEqual([]);
    expect(await one(CARLA, "SELECT my_access()")).toBeNull();
  });
});
