import type { EmailOtpType, User } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { localePrefix, safeNext } from "@/lib/auth";
import { serverClient } from "@/lib/supabase/server";

// A relative address keeps people on the host they came from.
const go = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

/** Google knows the name of a new member; the account was made without it. */
async function takeName(client: Awaited<ReturnType<typeof serverClient>>, user: User | null | undefined) {
  const name = String(user?.user_metadata.full_name ?? user?.user_metadata.name ?? "").trim().slice(0, 80);
  if (user && name && user.app_metadata.provider !== "email") await client.from("profiles").update({ display_name: name }).eq("id", user.id).eq("display_name", "Traveller");
}

/** Links in confirmation and password emails end here, and people who come back from Google. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next")) ?? "/account";
  const code = params.get("code");
  const hash = params.get("token_hash");
  const client = await serverClient();
  const { auth } = client;

  const { data, error } = code
    ? await auth.exchangeCodeForSession(code)
    : hash
      ? await auth.verifyOtp({ type: (params.get("type") ?? "email") as EmailOtpType, token_hash: hash })
      : { data: null, error: true };
  if (!error) {
    await takeName(client, data?.user);
    return go(next);
  }

  const prefix = localePrefix(next);
  if (next.endsWith("/reset-password")) return go(`${prefix}/forgot-password?link=expired`);
  // A code means Supabase has confirmed the address; only the session is missing, because the link was opened in another browser.
  return go(`${prefix}/login?link=${code ? "confirmed" : "expired"}`);
}
