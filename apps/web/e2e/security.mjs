/**
 * What somebody without rights gets from a running server, and whether a secret has slipped into the files for browsers.
 *   node e2e/local-supabase.mjs   then build and start the site with the values of e2e/test.env on port 3100
 *   node e2e/security.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const DATA = "http://localhost:54321";
const web = join(import.meta.dirname, "..");
let failed = 0;
const check = async (name, test) => {
  try {
    const wrong = await test();
    if (wrong) failed++;
    console.log(wrong ? `FAIL  ${name}: ${wrong}` : `ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.message}`);
  }
};
const get = (path, init) => fetch(BASE + path, { redirect: "manual", ...init });
const post = (path, body, headers = {}) => get(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers } });
/** Says what is wrong with the first answer that has another status than expected */
const statuses = async (list) => {
  for (const [what, answer, wanted] of list) {
    const { status } = await answer;
    if (![wanted].flat().includes(status)) return `${what} answered ${status}, not ${[wanted].flat().join(" or ")}`;
  }
};
const login = async (email, password) => {
  const res = await fetch(`${DATA}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: "sb_publishable_test", "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  return (await res.json()).access_token;
};
const newMember = async () => {
  const email = `now-security-${Date.now()}@example.com`;
  await fetch(`${DATA}/auth/v1/signup`, { method: "POST", headers: { apikey: "sb_publishable_test", "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "travel-2026", data: { display_name: "Eve", role: "SUPER_ADMIN", locale: "en" } }) });
  return login(email, "travel-2026");
};
const rest = (token, path, init) => fetch(`${DATA}/rest/v1/${path}`, { ...init, headers: { apikey: "sb_publishable_test", "Content-Type": "application/json", Authorization: `Bearer ${token}` } });

await check("headers of every page", async () => {
  for (const path of ["/", "/uz/explore", "/api/app", "/login"]) {
    const { headers } = await get(path);
    for (const [name, part] of [["content-security-policy", "frame-ancestors 'none'"], ["content-security-policy", "object-src 'none'"], ["x-content-type-options", "nosniff"], ["strict-transport-security", "max-age"], ["referrer-policy", "strict-origin"], ["permissions-policy", "camera=()"]]) if (!headers.get(name)?.includes(part)) return `${path} has no ${name} with ${part}`;
    if (headers.get("x-powered-by")) return `${path} says what it runs on`;
  }
});
await check("a visitor gets nothing that needs an account", () =>
  statuses([
    ["the admin panel", get("/super-admin"), 307],
    ["the account", get("/uz/account"), 307],
    ["one of the trips", get("/my-trips/1"), 307],
    ["notifications", get("/notifications"), 307],
    ["the assistant", post("/api/assistant", { turns: [{ role: "user", text: "Hello" }] }), 401],
    ["PRO layers", get("/api/pro/layers"), 403],
    ["roads", post("/api/pro/roads", { mode: "drive", pairs: [["Q243", "Q10285"]] }), 403],
    ["the shortest order", post("/api/pro/arrange", { stops: [], days: 1 }), 403],
    ["the calendar", get("/api/pro/calendar?id=1"), 403],
  ]),
);
await check("a member cannot reach what belongs to the team or to PRO", async () => {
  const token = await newMember();
  if (!token) return "nobody could register";
  const bearer = { Authorization: `Bearer ${token}` };
  const access = await (await rest(token, "rpc/my_access", { method: "POST", body: "{}" })).json();
  if (JSON.stringify(access).match(/ADMIN|"pro":\s*true/)) return `a made-up role was accepted: ${JSON.stringify(access)}`;
  const id = JSON.parse(Buffer.from(token.split(".")[1], "base64url")).sub;
  await rest(token, "user_roles", { method: "POST", body: JSON.stringify({ user_id: id, role: "SUPER_ADMIN" }) });
  await rest(token, "subscriptions", { method: "POST", body: JSON.stringify({ user_id: id, status: "ACTIVE" }) });
  const after = await (await rest(token, "rpc/my_access", { method: "POST", body: "{}" })).json();
  if (JSON.stringify(after) !== JSON.stringify(access)) return `the member raised their own rights: ${JSON.stringify(after)}`;
  return statuses([
    ["PRO layers", get("/api/pro/layers", { headers: bearer }), 403],
    ["roads", post("/api/pro/roads", { mode: "drive", pairs: [["Q243", "Q10285"]] }, bearer), 403],
    ["the list of members", rest(token, "rpc/admin_list_users", { method: "POST", body: "{}" }), [400, 401, 403]],
    ["giving away PRO", rest(token, "rpc/admin_grant_pro", { method: "POST", body: JSON.stringify({ p_user: id, p_months: 12 }) }), [400, 401, 403]],
    ["the daily job", get("/api/jobs/daily", { headers: bearer }), 401],
  ]);
});
await check("a made-up session is refused", async () => {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const forged = `${part({ alg: "none", typ: "JWT" })}.${part({ sub: "00000000-0000-0000-0000-000000000001", role: "service_role", exp: 9999999999 })}.x`;
  return statuses([
    ["the assistant", post("/api/assistant", { turns: [{ role: "user", text: "Hello" }] }, { Authorization: `Bearer ${forged}` }), 401],
    ["PRO layers", get("/api/pro/layers", { headers: { Authorization: `Bearer ${forged}` } }), 403],
  ]);
});
await check("messages about payments need the right signature", () =>
  statuses([
    ["no signature", post("/api/billing/webhook", { type: "subscription.active" }), 403],
    ["a wrong one", post("/api/billing/webhook", { type: "subscription.active" }, { "webhook-id": "1", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": "v1,AAAA" }), 403],
    ["the daily job with a wrong password", get("/api/jobs/daily", { headers: { Authorization: "Bearer wrong" } }), 401],
  ]),
);
await check("other sites and huge requests are refused", () =>
  statuses([
    ["an error from another site", post("/api/errors", { message: "x" }, { "Sec-Fetch-Site": "cross-site" }), 403],
    ["a huge error", post("/api/errors", { message: "x".repeat(100_000) }), 400],
    ["a huge question", post("/api/assistant", { turns: [{ role: "user", text: "x".repeat(300_000) }] }), 400],
    ["a huge payment message", post("/api/billing/webhook", "x".repeat(1_100_000)), 403],
  ]),
);
await check("links do not lead away from the site", async () => {
  for (const next of ["https://example.com", "//example.com", "/\\example.com", "javascript:alert(1)"]) {
    const to = (await get(`/auth/callback?next=${encodeURIComponent(next)}`)).headers.get("location") ?? "";
    if (!to.startsWith("/") || /^\/[/\\]/.test(to) || to.includes("example.com")) return `${next} led to ${to}`;
  }
});
await check("no secret in the files for browsers", () => {
  const secrets = readFileSync(join(web, "e2e/test.env"), "utf8")
    .split("\n")
    .flatMap((line) => {
      const [, name, value] = /^(\w+)=["']?([^"'\r]+)/.exec(line) ?? [];
      return name && !name.startsWith("NEXT_PUBLIC_") && value.length > 5 ? [[name, value]] : [];
    });
  if (secrets.length < 6) return "the list of secrets is empty";
  const folder = join(web, ".next/static");
  const files = readdirSync(folder, { recursive: true }).filter((f) => /\.(js|css|json|map)$/.test(f));
  for (const file of files) {
    if (file.endsWith(".map")) return `the source map ${file} is public`;
    const text = readFileSync(join(folder, file), "utf8");
    for (const [name, value] of [...secrets, ["the name of a secret", "SUPABASE_SECRET_KEY"]]) if (text.includes(value)) return `${file} contains ${name}`;
    // supabase-js itself contains the bare beginning of a secret key, to tell the kinds of keys apart
    for (const [name, key] of [["a Supabase secret key", /sb_secret_\w/], ["an Anthropic key", /sk-ant-\w/], ["a service key", /service_role/]]) if (key.test(text)) return `${file} contains ${name}`;
  }
  if (files.length < 20) return "the build was not found";
});
process.exit(failed ? 1 : 0);
