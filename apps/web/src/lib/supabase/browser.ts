"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookieOptions, SUPABASE_KEY, SUPABASE_URL } from "./config";

let client: Promise<SupabaseClient> | undefined;

/** Loaded on first use, so visitors without an account never download it. */
export function supabase(): Promise<SupabaseClient> {
  client ??= import("@supabase/ssr").then(
    ({ createBrowserClient }) => createBrowserClient(SUPABASE_URL, SUPABASE_KEY, { cookieOptions }) as unknown as SupabaseClient,
    (e) => {
      client = undefined; // a dropped connection must not break the next attempt
      throw e;
    },
  );
  return client;
}
