import "server-only";
import { hasSupabase, SUPABASE_KEY, SUPABASE_URL } from "./supabase/config";

export const SETTINGS_TAG = "settings";

export interface Prices {
  currency: string;
  /** In the smallest unit, such as cents */
  month: number;
  year: number;
}

/** Public settings chosen in the admin panel. */
export async function getSettings(): Promise<{ prices: Prices | null; freeCollections: number; questions: { free: number; pro: number } }> {
  let rows: { key: string; value: unknown }[] = [];
  if (hasSupabase)
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/platform_settings?select=key,value`, { headers: { apikey: SUPABASE_KEY }, signal: AbortSignal.timeout(15000), next: { tags: [SETTINGS_TAG], revalidate: 3600 } });
      if (res.ok) rows = await res.json();
    } catch (e) {
      console.warn("Settings did not load from Supabase.", (e as Error).message);
    }
  const value = (key: string) => rows.find((r) => r.key === key)?.value;
  return { prices: (value("prices") as Prices | undefined) ?? null, freeCollections: Number(value("free_collections") ?? 3), questions: { free: Number(value("free_questions") ?? 5), pro: Number(value("pro_questions") ?? 50) } };
}
