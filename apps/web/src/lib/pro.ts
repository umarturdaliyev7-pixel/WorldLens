import "server-only";
import { hasSupabase } from "./supabase/config";
import { serverClient } from "./supabase/server";

/** Whether the visitor has PRO, asked from the database. A changed page cannot influence the answer. */
export async function hasPro(): Promise<boolean> {
  if (!hasSupabase) return false;
  const { data } = await (await serverClient()).rpc("my_access");
  return Boolean((data as { pro?: boolean } | null)?.pro);
}

export const PRIVATE = { "Cache-Control": "private, no-store" };
export const proOnly = () => Response.json({ error: "pro" }, { status: 403, headers: PRIVATE });
