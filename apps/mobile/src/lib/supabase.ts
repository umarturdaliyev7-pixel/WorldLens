import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { SITE, SUPABASE_KEY, SUPABASE_URL } from "./config";
import { sessionKeep } from "./session-keep";

let made: SupabaseClient | undefined;

/** The one connection to the project. Throws when the app was built without its address. */
export async function supabase(): Promise<SupabaseClient> {
  if (made) return made;
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage: sessionKeep, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, flowType: "pkce" } });
  made = client;
  // A phone stops the timers of an app that is not on the screen.
  if (Platform.OS !== "web")
    AppState.addEventListener("change", (state) => {
      if (state === "active") void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    });
  return client;
}

/** Asks the website as the signed-in person. */
export async function askSite(path: string, init: { method?: "POST"; body?: unknown; signal?: AbortSignal } = {}): Promise<Response> {
  const { data } = await (await supabase()).auth.getSession();
  return fetch(SITE + path, {
    method: init.method,
    signal: init.signal,
    headers: { ...(data.session && { Authorization: `Bearer ${data.session.access_token}` }), ...(init.body !== undefined && { "Content-Type": "application/json" }) },
    ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
  });
}
