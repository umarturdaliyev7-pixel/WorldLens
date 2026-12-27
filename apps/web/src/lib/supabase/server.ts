import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cookieOptions, SUPABASE_KEY, SUPABASE_URL } from "./config";

/** The mobile app has no cookies and sends its session in a header. */
const sent = async () => /^Bearer (\S+)$/.exec((await headers()).get("authorization") ?? "")?.[1];

/** Acts with the rights of the signed-in visitor, never with more. */
export async function serverClient(): Promise<SupabaseClient> {
  const token = await sent();
  if (token) return createClient(SUPABASE_URL, SUPABASE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Pages cannot set cookies while rendering; proxy.ts has already refreshed the session.
        }
      },
    },
  }) as unknown as SupabaseClient;
}

/** Id of the signed-in visitor, from a session whose signature is checked. */
export const visitorId = async (client: SupabaseClient): Promise<string | null> => (await client.auth.getClaims(await sent())).data?.claims.sub ?? null;
