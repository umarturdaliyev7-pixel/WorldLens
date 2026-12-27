import { SUPABASE_URL } from "./config";

/** Only for the server: this key passes every rule of the database. It has no NEXT_PUBLIC_ name, so it can never reach a browser. */
const KEY = process.env.SUPABASE_SECRET_KEY;
export const hasSecret = Boolean(KEY && SUPABASE_URL);

/** Calls a database function that is closed to everyone but the server. */
export async function secretRpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: KEY!, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}
