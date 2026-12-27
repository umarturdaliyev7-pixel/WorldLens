// A small stand-in for a Supabase project, for tests only: real Postgres (PGlite) with the real setup SQL,
// signed tokens, and the few requests the site makes. Everything lives in memory.
// It also plays the payment service (/polar), the road service (/roads) and the language model (/claude), as their documentation describes them.
//   node e2e/local-supabase.mjs   then build and start the site with the values of e2e/test.env
import { createHash, createHmac, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const PORT = Number(process.env.PORT ?? 54321);
const URL_ = `http://localhost:${PORT}`;
const db = new PGlite({ extensions: { pgcrypto }, parsers: { 1082: (day) => day } }); // dates stay "2026-05-12", as PostgREST answers
const test = readFileSync(join(import.meta.dirname, "../../../packages/database/test/rls.test.ts"), "utf8");
// The same stand-ins for auth and storage that the database tests use
await db.exec(/await db\.exec\(`\s*(CREATE ROLE anon;[\s\S]*?)-- Signed up before/.exec(test)[1]);
await db.exec(readFileSync(join(import.meta.dirname, "../../../supabase/1-setup.sql"), "utf8"));
await db.exec("SELECT private.create_admin('Tester', 'Tester009')");
// Photos live on http://localhost here, which the real rules refuse.
await db.exec("ALTER TABLE destination_images DROP CONSTRAINT images_web; ALTER TABLE advertisements DROP CONSTRAINT ads_web");

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const kid = randomUUID(); // a site that still knows the key of the last run then asks for this one
const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", use: "sig", key_ops: ["verify"] };
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const refresh = new Map();
const files = new Map();
const phones = [];
const links_ = new Set(); // photos somebody has a signed link for

function session(user) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", typ: "JWT", kid })}.${b64({ iss: `${URL_}/auth/v1`, sub: user.id, aud: "authenticated", role: "authenticated", email: user.email, session_id: randomUUID(), iat: now, exp: now + 3600, user_metadata: user.raw_user_meta_data ?? {} })}`;
  const access_token = `${body}.${sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  const refresh_token = randomUUID();
  refresh.set(refresh_token, user.id);
  return { access_token, refresh_token, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: shape(user) };
}
const shape = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.email_confirmed_at, user_metadata: u.raw_user_meta_data ?? {}, app_metadata: { provider: "email" }, identities: [{ id: u.id }], created_at: new Date() });
const person = (req) => {
  if (req.headers.apikey === "sb_secret_test") return SERVER;
  const token = /^Bearer (.+\..+\..+)$/.exec(req.headers.authorization ?? "")?.[1];
  return token ? JSON.parse(Buffer.from(token.split(".")[1], "base64url")).sub : null;
};
const SERVER = "server"; // whoever holds the secret key
const as = (user, sql, params) =>
  db.transaction(async (tx) => {
    if (user === SERVER) {
      await tx.exec("SET LOCAL ROLE service_role");
      return tx.query(sql, params);
    }
    await tx.exec(`SET LOCAL ROLE ${user ? "authenticated" : "anon"}; SELECT set_config('request.jwt.claim.sub', '${user ?? ""}', true);`);
    return tx.query(sql, params);
  });
const id = (name) => {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`bad name ${name}`);
  return `"${name}"`;
};

async function rpc(user, name, args) {
  const { rows } = await db.query("SELECT proretset, prorettype::regtype::text AS type, proargnames[1:pronargs] AS names, proargtypes::regtype[]::text[] AS types FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace", [name]);
  if (!rows.length) return [404, { code: "PGRST202", message: "Could not find the function" }];
  const f = rows[0];
  const keys = Object.keys(args);
  const value = (k) => (args[k] === null ? null : f.types[f.names.indexOf(k)] === "jsonb" ? JSON.stringify(args[k]) : args[k]);
  const call = `public.${id(name)}(${keys.map((k, i) => `${id(k)} => $${i + 1}::${f.types[f.names.indexOf(k)]}`).join(", ")})`;
  const result = await as(user, `SELECT ${f.proretset ? `coalesce(jsonb_agg(r), '[]') FROM ${call} r` : `to_jsonb(${f.type === "void" ? `null::int) FROM ${call}` : `${call})`}`} ${f.proretset || f.type === "void" ? "" : ""}`.replace("jsonb_agg(r), '[]')", "jsonb_agg(r), '[]') AS out"), keys.map(value));
  return [200, Object.values(result.rows[0] ?? { x: null })[0]];
}

/** The part of PostgREST the site uses: select with one embedded table, eq, is, in, or(ilike), order, limit and count. */
async function table(req, user, name, q, body) {
  const params = [];
  const p = (v) => `$${params.push(v)}`;
  const column = (c) => (c.includes("->>") ? `${id(c.split("->>")[0])} ->> ${p(c.split("->>")[1])}` : id(c));
  const test = (c, rule) => {
    const [, not, op, v] = /^(not\.)?(eq|is|ilike|in)\.(.*)$/.exec(rule);
    const sql = op === "eq" ? `${column(c)}::text = ${p(v)}` : op === "is" ? `${column(c)} IS NULL` : op === "in" ? `${column(c)}::text IN (${v.slice(1, -1).split(",").map(p).join(", ")})` : `${column(c)} ILIKE ${p(v.replaceAll('"', "").replaceAll("*", "%"))}`;
    return not ? `NOT (${sql})` : sql;
  };
  const where = [];
  for (const [k, v] of q) {
    if (["select", "order", "limit", "offset", "columns"].includes(k)) continue;
    if (k === "or") where.push(`(${v.slice(1, -1).split(",").map((x) => test(x.slice(0, x.indexOf(".")), x.slice(x.indexOf(".") + 1))).join(" OR ")})`);
    else where.push(test(k, v));
  }
  const cond = where.length ? ` WHERE ${where.join(" AND ")}` : "";
  // Writing answers with the row when the site asks for it: .select().single()
  const wanted = req.method !== "GET" && req.method !== "HEAD" && (q.get("select") ?? "").replace(/\s/g, "").split(",").filter(Boolean).map(id).join(", ");
  const written = (rows, status) => (!wanted ? [status === 201 ? 201 : 204, null] : rows.length === 1 ? [status, rows[0]] : [406, { code: "PGRST116", message: `The result contains ${rows.length} rows` }]);
  if (req.method === "POST") {
    const keys = Object.keys(body);
    const { rows } = await as(user, `INSERT INTO public.${id(name)} (${keys.map(id).join(", ")}) VALUES (${keys.map((k) => p(body[k])).join(", ")})${wanted && ` RETURNING ${wanted}`}`, params);
    return written(rows, 201);
  }
  if (req.method === "PATCH") {
    const set = Object.entries(body).map(([k, v]) => `${id(k)} = ${p(v)}`).join(", ");
    const { rows } = await as(user, `UPDATE public.${id(name)} SET ${set}${cond}${wanted && ` RETURNING ${wanted}`}`, params);
    return written(rows, 200);
  }
  if (req.method === "DELETE") {
    if (!cond) return [400, { code: "21000", message: "DELETE requires a WHERE clause" }];
    await as(user, `DELETE FROM public.${id(name)}${cond}`, params);
    return [204, null];
  }
  const select = (q.get("select") ?? "*").replace(/\s/g, "");
  const embed = /destination_images\(([^)]*)\)/.exec(select);
  const plain = select.replace(/,?destination_images\([^)]*\)/, "").split(",").filter(Boolean);
  const cols = plain.map((c) => (c === "*" ? "*" : id(c)));
  if (embed) cols.push(`(SELECT coalesce(jsonb_agg(jsonb_build_object(${embed[1].split(",").map((c) => `'${c}', i.${id(c)}`).join(", ")})), '[]') FROM public.destination_images i WHERE i.destination_id = destinations.id) AS destination_images`);
  const order = q.get("order")?.split(",").map((o) => `${id(o.split(".")[0])} ${o.endsWith(".desc") ? "DESC" : "ASC"}`);
  const count = /count=exact/.test(req.headers.prefer ?? "") ? (await as(user, `SELECT count(*)::int AS n FROM public.${id(name)}${cond}`, params)).rows[0].n : null;
  const { rows } = await as(user, `SELECT ${cols.join(", ")} FROM public.${id(name)}${cond}${order ? ` ORDER BY ${order.join(", ")}` : ""} LIMIT ${Number(q.get("limit") ?? 1000)} OFFSET ${Number(q.get("offset") ?? 0)}`, params);
  const headers = { "content-range": `0-${Math.max(rows.length - 1, 0)}/${count ?? "*"}` };
  if (/vnd\.pgrst\.object/.test(req.headers.accept ?? "")) return rows.length === 1 ? [200, rows[0], headers] : [406, { code: "PGRST116", details: `The result contains ${rows.length} rows`, message: "" }];
  return [200, rows, headers];
}

async function auth(req, path, q, body) {
  const user = async (where, v) => (await db.query(`SELECT * FROM auth.users WHERE ${where} = $1`, [v])).rows[0];
  if (path === ".well-known/jwks.json") return [200, { keys: [jwk] }];
  if (path === "signup") {
    if (await user("email", body.email)) return [422, { code: "user_already_exists", error_code: "user_already_exists", msg: "User already registered" }];
    const { rows } = await db.query("INSERT INTO auth.users (id, email, encrypted_password, raw_user_meta_data) VALUES (gen_random_uuid(), $1, extensions.crypt($2, extensions.gen_salt('bf', 4)), $3) RETURNING *", [body.email, body.password, JSON.stringify(body.data ?? {})]);
    if (!/^now/.test(body.email)) return [200, shape(rows[0])]; // asks for confirmation, like a new project
    await db.query("UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1", [rows[0].id]);
    return [200, session(rows[0])];
  }
  if (path === "token" && q.get("grant_type") === "password") {
    const { rows } = await db.query("SELECT * FROM auth.users WHERE email = $1 AND encrypted_password = extensions.crypt($2, encrypted_password)", [body.email, body.password]);
    const u = rows[0];
    if (!u) return [400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" }];
    if (!u.email_confirmed_at) return [400, { code: "email_not_confirmed", error_code: "email_not_confirmed", msg: "Email not confirmed" }];
    if (u.banned_until > new Date()) return [400, { code: "user_banned", error_code: "user_banned", msg: "User is banned" }];
    await db.query("UPDATE auth.users SET last_sign_in_at = now() WHERE id = $1", [u.id]);
    return [200, session(u)];
  }
  if (path === "token") {
    const u = refresh.has(body.refresh_token) && (await user("id", refresh.get(body.refresh_token)));
    return u ? [200, session(u)] : [400, { code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }];
  }
  if (path === "user" && req.method === "PUT") {
    await db.query("UPDATE auth.users SET encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 4)) WHERE id = $1", [person(req), body.password]);
    return [200, shape(await user("id", person(req)))];
  }
  if (path === "user") return [200, shape(await user("id", person(req)))];
  if (path === "logout") return [204, null];
  if (path === "recover" || path === "resend") return [200, {}];
  return [404, { msg: path }];
}

createServer(async (req, res) => {
  const url = new URL(req.url, URL_);
  const cors = { "access-control-allow-origin": req.headers.origin ?? "*", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,HEAD", "access-control-expose-headers": "content-range" };
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks);
  let answer;
  try {
    const [, area, , ...rest] = url.pathname.split("/");
    if (area === "polar") answer = await polar(req, url, raw.length && req.headers["content-type"]?.includes("json") ? JSON.parse(raw) : {}, res);
    else if (area === "claude") answer = rest.length ? await claude(req, raw.length ? JSON.parse(raw) : {}, res) : [200, talks];
    else if (area === "roads") answer = road(url.searchParams);
    else if (area === "push") {
      // Expo's push service: GET shows a test what arrived
      if (req.method === "POST") phones.push(...JSON.parse(raw));
      answer = [200, req.method === "POST" ? { data: JSON.parse(raw).map((m) => (m.to.includes("removed") ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok", id: randomUUID() })) } : phones];
    }
    else if (area === "storage") {
      const path = rest.join("/");
      const name = path.replace(/^object\/(public\/|sign\/)?/, "");
      if (req.method === "POST" && path.startsWith("object/sign/")) {
        const { paths } = JSON.parse(raw);
        const seen = (await as(person(req), "SELECT name FROM storage.objects WHERE bucket_id = $1", [name])).rows.map((r) => r.name);
        const links = paths.map((p) => ({ path: p, error: seen.includes(p) ? null : "Either the object does not exist or you do not have access to it", signedURL: seen.includes(p) ? `/object/sign/${name}/${p}?token=${links_.add(`${name}/${p}`) && "test"}` : null }));
        return res.writeHead(200, { "content-type": "application/json", ...cors }).end(JSON.stringify(links));
      }
      if (req.method === "POST" && path.startsWith("object/list/")) {
        const { prefix, limit } = JSON.parse(raw);
        const { rows } = await as(person(req), "SELECT name FROM storage.objects WHERE bucket_id = $1 AND name LIKE $2 LIMIT $3", [name.replace(/^list\//, ""), `${prefix}/%`, limit]);
        return res.writeHead(200, { "content-type": "application/json", ...cors }).end(JSON.stringify(rows.map((r) => ({ name: r.name.slice(prefix.length + 1) }))));
      }
      // The journal is private: only a signed link opens its photos.
      if (req.method === "GET" && name.startsWith("journal/") && !(path.startsWith("object/sign/") && url.searchParams.get("token") && links_.has(name))) return res.writeHead(400, cors).end();
      if (req.method === "GET") return res.writeHead(files.has(name) ? 200 : 404, { ...cors, "content-type": "image/webp" }).end(files.get(name));
      if (req.method === "DELETE") {
        for (const file of JSON.parse(raw).prefixes) {
          await as(person(req), "DELETE FROM storage.objects WHERE bucket_id = $1 AND name = $2", [name, file]);
          files.delete(`${name}/${file}`);
        }
        return res.writeHead(200, { "content-type": "application/json", ...cors }).end("[]");
      }
      await as(person(req), "INSERT INTO storage.objects (bucket_id, name) VALUES ($1, $2)", [name.split("/")[0], name.split("/").slice(1).join("/")]);
      files.set(name, imagePart(raw));
      answer = [200, { Key: name, Id: createHash("sha1").update(name).digest("hex") }];
    } else {
      const body = raw.length ? JSON.parse(raw) : {};
      if (area === "auth") answer = await auth(req, rest.join("/"), url.searchParams, body);
      else if (rest[0] === "rpc") answer = await rpc(person(req), rest[1], body);
      else answer = await table(req, person(req), rest[0], url.searchParams, body);
    }
  } catch (e) {
    if (!e.code) console.error(req.method, req.url, e);
    if (res.headersSent) return res.destroy(); // a stream that broke in the middle must not stop the server
    answer = [e.code === "42501" ? 403 : 400, { code: e.code ?? "TEST", message: e.message }];
  }
  if (!answer) return; // already answered with a page
  const [status, data, headers] = answer;
  res.writeHead(status, { "content-type": "application/json", ...cors, ...headers }).end(status === 204 || req.method === "HEAD" ? undefined : JSON.stringify(data));
}).listen(PORT, () => console.log(`Local Supabase on ${URL_}, admin Tester / Tester009`));

// ---------- Payment service ----------
const shop = { products: [], checkouts: new Map(), subscriptions: [], orders: [], invoices: new Set() };
const SECRET = "whsec_" + Buffer.from("local webhook secret").toString("base64");
const product = (id_) => shop.products.find((p) => p.id === id_);
const later = (from, interval) => {
  const d = new Date(from);
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString();
};
function order(s, amount, reason) {
  const o = { id: randomUUID(), status: "paid", paid: true, subscription_id: s.id, customer: s.customer, total_amount: Math.round(amount * 1.2), tax_amount: Math.round(amount * 0.2), refunded_amount: 0, refunded_tax_amount: 0, currency: s.currency, billing_reason: reason, created_at: new Date().toISOString() };
  shop.orders.push(o);
  return o;
}
async function news(type, data) {
  const body = JSON.stringify({ type, timestamp: new Date().toISOString(), data });
  const id_ = randomUUID();
  const time = String(Math.floor(Date.now() / 1000));
  const signature = "v1," + createHmac("sha256", Buffer.from(SECRET.slice(6), "base64")).update(`${id_}.${time}.${body}`).digest("base64");
  const res = await fetch(`${process.env.SITE ?? "http://localhost:3100"}/api/billing/webhook`, { method: "POST", headers: { "content-type": "application/json", "webhook-id": id_, "webhook-timestamp": time, "webhook-signature": signature }, body });
  if (!res.ok) console.error(`webhook ${type}: ${res.status} ${await res.text()}`);
}
async function polar(req, url, body, res) {
  const path = url.pathname.replace("/polar", "");
  const [, , kind, one, extra] = path.split("/");
  const q = url.searchParams;
  // The payment page itself, for the browser
  if (path.startsWith("/pay/")) {
    const c = shop.checkouts.get(path.split("/")[2]);
    if (req.method === "GET") {
      res.writeHead(200, { "content-type": "text/html" }).end(`<h1>Test payment</h1><p>${c.product.name}: ${c.product.prices[0].price_amount} ${c.product.prices[0].price_currency}, ${c.locale}, ${c.customer_email ?? "no email"}</p><form method="post"><button>Pay</button></form>`);
      return null;
    }
    const now = new Date().toISOString();
    const s = { id: randomUUID(), status: "active", recurring_interval: c.product.recurring_interval, current_period_start: now, current_period_end: later(now, c.product.recurring_interval), cancel_at_period_end: false, created_at: now, amount: c.product.prices[0].price_amount, currency: c.product.prices[0].price_currency, product_id: c.product.id, pending_update: null, customer: { external_id: c.external_customer_id } };
    shop.subscriptions.push(s);
    const o = order(s, s.amount, "subscription_create");
    res.writeHead(303, { location: c.success_url }).end();
    await news("order.paid", o);
    return null;
  }
  // What happens at the service without our site, started by a test
  if (path.startsWith("/happens/")) {
    const s = shop.subscriptions.findLast((x) => x.customer.external_id === q.get("user"));
    const what = path.split("/")[2];
    if (what === "late") Object.assign(s, { status: "past_due", past_due_at: new Date().toISOString() });
    if (what === "ended") Object.assign(s, { status: "canceled", ended_at: new Date().toISOString() });
    if (what === "refund") {
      const o = shop.orders.findLast((x) => x.subscription_id === s.id);
      Object.assign(o, { status: "refunded", refunded_amount: o.total_amount - o.tax_amount, refunded_tax_amount: o.tax_amount });
      await news("order.refunded", o);
    } else await news(what === "late" ? "subscription.past_due" : "subscription.revoked", s);
    return [200, {}];
  }
  if (req.headers.authorization !== "Bearer polar_oat_test") return [401, { error: "Unauthorized" }];
  if (req.headers["polar-version"] !== "2027-01") return [404, { detail: "Not Found" }];
  const mine = (list) => [200, { items: list.filter((x) => x.customer.external_id === q.get("external_customer_id")), pagination: {} }];
  if (kind === "products") {
    if (req.method === "GET") return [200, { items: shop.products.filter((p) => p.external_id === q.get("external_id")) }];
    if (req.method === "POST") {
      if (!body.name || !body.recurring_interval || !body.prices?.length) return [422, { detail: "missing" }];
      shop.products.push({ id: randomUUID(), is_archived: false, ...body });
      return [201, shop.products.at(-1)];
    }
    return [200, Object.assign(product(one), body)];
  }
  if (kind === "checkouts") {
    const c = { ...body, id: randomUUID(), product: product(body.products[0]) };
    if (!c.product || !c.success_url) return [422, { detail: "missing" }];
    shop.checkouts.set(c.id, c);
    return [201, { id: c.id, url: `${URL_}/polar/pay/${c.id}` }];
  }
  if (kind === "customer-sessions") return [201, { customer_portal_url: `${URL_}/polar/portal` }];
  if (kind === "subscriptions" && req.method === "GET") return mine(shop.subscriptions);
  if (kind === "subscriptions") {
    const s = shop.subscriptions.find((x) => x.id === one);
    if (!s || s.status === "canceled") return [403, { error: "AlreadyCanceledSubscription" }];
    if ("cancel_at_period_end" in body) s.cancel_at_period_end = body.cancel_at_period_end;
    if ("pending_update" in body) s.pending_update = null;
    if (body.product_id && body.proration_behavior === "auto") {
      const to = product(body.product_id);
      if (to.recurring_interval === "month") s.pending_update = { product_id: to.id };
      else {
        Object.assign(s, { product_id: to.id, recurring_interval: "year", amount: to.prices[0].price_amount, current_period_start: new Date().toISOString(), current_period_end: later(new Date(), "year"), pending_update: null });
        order(s, s.amount - 100, "subscription_update");
      }
    }
    return [200, s];
  }
  if (kind === "orders" && extra === "invoice") {
    if (req.method === "POST") return shop.invoices.add(one), [202, {}];
    return shop.invoices.has(one) ? [200, { url: `${URL_}/polar/invoice/${one}.pdf` }] : [404, { error: "ResourceNotFound" }];
  }
  if (kind === "orders") return mine(shop.orders);
  return [404, { detail: "Not Found" }];
}

// ---------- Road service: roads bend north, and nobody can drive over the sea to Britain ----------
function road(q) {
  if (q.get("apiKey") !== "test") return [401, { statusCode: 401, error: "Unauthorized", message: "Invalid apiKey" }];
  const [a, b] = q.get("waypoints").split("|").map((p) => p.split(",").map(Number));
  if ([a, b].some(([lat, lng]) => lat > 50 && lng < 1)) return [400, { statusCode: 400, error: "Bad Request", message: "No path could be found for input" }];
  const line = Array.from({ length: 101 }, (_, i) => [a[1] + ((b[1] - a[1]) * i) / 100, a[0] + ((b[0] - a[0]) * i) / 100 + Math.sin((i / 100) * Math.PI)]);
  return [200, { type: "FeatureCollection", features: [{ type: "Feature", properties: { mode: q.get("mode"), distance: 123400, time: 5400, distance_units: "Meters" }, geometry: { type: "MultiLineString", coordinates: [line] } }] }];
}

// ---------- Language model: follows the Messages API closely enough to notice a request the real service would refuse ----------
const talks = [];
async function claude(req, body, res) {
  // The SDK sends the key as a bearer token, plain requests as x-api-key.
  if (![req.headers["x-api-key"], req.headers.authorization?.replace("Bearer ", "")].includes("sk-ant-test")) return [401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }];
  if (req.method === "GET") return [200, { data: [{ type: "model", id: "claude-opus-5-6" }], has_more: false }];
  const bad = (message) => [400, { type: "error", error: { type: "invalid_request_error", message } }];
  if (!body.stream || !body.max_tokens || !body.model || body.thinking?.type === "disabled" || body.temperature !== undefined || ["any", "tool"].includes(body.tool_choice?.type)) return bad("a setting this model refuses");
  if (body.fallbacks && !req.headers["anthropic-beta"]?.includes("server-side-fallback-2026-07-01")) return bad("fallbacks needs its beta header");
  const { messages } = body;
  if (messages[0]?.role !== "user") return bad("the first message must be from the user");
  for (const [i, m] of messages.entries()) {
    const calls = Array.isArray(m.content) && m.role === "assistant" ? m.content.filter((b) => b.type === "tool_use") : [];
    if (calls.some((c) => !messages[i + 1]?.content.some?.((r) => r.type === "tool_result" && r.tool_use_id === c.id))) return bad("a tool_use without its tool_result");
    if (calls.length && !m.content.some((b) => b.type === "thinking" && b.signature === "signed")) return bad("the thinking was changed");
  }
  const words = (m) => (typeof m.content === "string" ? m.content : "");
  const asked = words(messages.findLast((m) => m.role === "user" && typeof m.content === "string"));
  const results = messages.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((b) => b.type === "tool_result") : []));
  talks.push({ asked, turns: messages.length, results });
  if (asked.includes("overloaded")) return [529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }];

  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  let index = 0;
  const block = async (content_block, deltas) => {
    send("content_block_start", { index, content_block });
    for (const delta of deltas) {
      send("content_block_delta", { index, delta });
      await wait(60);
    }
    send("content_block_stop", { index: index++ });
  };
  send("message_start", { message: { id: `msg_${randomUUID()}`, type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 50, cache_read_input_tokens: 1200, cache_creation_input_tokens: 0, output_tokens: 1 } } });
  const end = (stop_reason) => {
    send("message_delta", { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 120 } });
    send("message_stop", {});
    res.end();
    return null;
  };
  await block({ type: "thinking", thinking: "", signature: "" }, [{ type: "signature_delta", signature: "signed" }]);
  const call = async (name, input) => {
    const json = JSON.stringify(input);
    await block({ type: "tool_use", id: `toolu_${randomUUID()}`, name, input: {} }, [json.slice(0, 9), json.slice(9)].map((partial_json) => ({ type: "input_json_delta", partial_json })));
    return end("tool_use");
  };
  const say = (text) => block({ type: "text", text: "" }, text.match(/[\s\S]{1,24}/g).map((t) => ({ type: "text_delta", text: t })));
  if (asked.includes("refuse")) return end("refusal");
  if (asked.includes("break off")) {
    await say("This answer starts well and then ");
    res.destroy();
    return null;
  }
  if (/days|kun/.test(asked)) {
    if (!results.length) return call("find_places", { countries: ["UZ", "TR"], limit: 6 });
    const found = results[0].content.split("\n").slice(0, -1).map((l) => l.split(" | "));
    // The first try names a place that does not exist, as a model might
    if (results.length === 1) return call("show_route", { title: "Silk Road in 3 days", days: [["Q0"]] });
    if (results.length === 2) return call("show_route", { title: "Silk Road in 3 days", days: [[found[0][0], found[1][0]], [found[2][0]], [found[3][0]]] });
    await say(`### Day 1\nStart at **[${found[0][1]}](place:${found[0][0]})**, then walk on.\n\n- Trains run several times a day\n- <b>Book</b> early, see [this site](https://example.com)\n\nAlso worth it: [${found[4][1]}](place:${found[4][0]}) and [Atlantis](place:Q0).`);
    return end("end_turn");
  }
  await say(`You asked: ${asked.split("</page>").at(-1).trim()}`);
  return end("end_turn");
}

/** The file inside a multipart upload */
function imagePart(raw) {
  const at = raw.indexOf("RIFF");
  return at < 0 ? raw : raw.subarray(at, at + 8 + raw.readUInt32LE(at + 4));
}
