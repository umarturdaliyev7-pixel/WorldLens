import { createServerClient, type CookieOptions } from "@supabase/ssr";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { LOCALES, routing } from "./i18n/routing";
import { cookieOptions, hasSupabase, SUPABASE_KEY, SUPABASE_URL } from "./lib/supabase/config";

const localize = createMiddleware(routing);
const MEMBERS = new RegExp(`^(/(?:${LOCALES.join("|")}))?/(?:account|notifications|super-admin|my-trips/[^/]+)(?:/|$)`);

/** Members' pages need a live session: it is renewed here, and visitors without one are sent to the login page. */
export default async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const members = MEMBERS.exec(pathname);
  if (!members) return localize(request);

  const renewed: { name: string; value: string; options: CookieOptions }[] = [];
  let signedIn = false;
  if (hasSupabase) {
    const client = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
      cookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list) {
          for (const c of list) request.cookies.set(c.name, c.value);
          renewed.push(...list);
        },
      },
    });
    signedIn = Boolean((await client.auth.getClaims()).data?.claims);
  }

  let response: NextResponse;
  if (signedIn) response = localize(request);
  else {
    const login = new URL(`${members[1] ?? ""}/login`, request.url);
    login.searchParams.set("next", pathname + search);
    response = NextResponse.redirect(login);
  }
  for (const { name, value, options } of renewed) response.cookies.set(name, value, options);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/((?!api|auth|data|_next|_vercel|.*\\..*).*)"] };
