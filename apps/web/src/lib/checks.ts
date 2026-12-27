import "server-only";
import { hasAssistant } from "./assistant/available";
import { hasRoads } from "./roads";
import { hasSecret } from "./supabase/secret";
import { hasSupabase, SUPABASE_KEY, SUPABASE_URL } from "./supabase/config";

/** Asks every service the site depends on for something tiny. "off": its key is missing, so nothing was asked. */
export interface Check {
  key: "database" | "rates" | "wikipedia" | "wikimedia" | "satellite" | "nasa" | "panoramax" | "polar" | "roads" | "ai" | "server";
  state: "ok" | "failed" | "off";
  ms?: number;
  /** What went wrong, for the person who fixes it */
  detail?: string;
}

const agent = { "User-Agent": "WorldLens/1.0 (health check)" };
async function ask(key: Check["key"], url: string, init: RequestInit = {}): Promise<Check> {
  const start = Date.now();
  try {
    const res = await fetch(url, { cache: "no-store", ...init, headers: { ...agent, ...init.headers }, signal: AbortSignal.timeout(8000) });
    await res.body?.cancel();
    return { key, state: res.ok ? "ok" : "failed", ms: Date.now() - start, ...(!res.ok && { detail: String(res.status) }) };
  } catch (e) {
    return { key, state: "failed", ms: Date.now() - start, detail: (e as Error).name === "TimeoutError" ? "8 s" : (e as Error).message };
  }
}
/** Lists one model, which costs nothing. */
async function askClaude(): Promise<Check> {
  const start = Date.now();
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  try {
    await new Anthropic({ timeout: 8000, maxRetries: 0 }).models.list({ limit: 1 });
    return { key: "ai", state: "ok", ms: Date.now() - start };
  } catch (e) {
    return { key: "ai", state: "failed", ms: Date.now() - start, detail: String((e as { status?: number }).status ?? (e as Error).message) };
  }
}
const off = (key: Check["key"]): Check => ({ key, state: "off" });

export function runChecks(): Promise<Check[]> {
  const polar = process.env.POLAR_ACCESS_TOKEN;
  return Promise.all([
    hasSupabase ? ask("database", `${SUPABASE_URL}/rest/v1/platform_settings?select=key&limit=1`, { headers: { apikey: SUPABASE_KEY } }) : off("database"),
    ask("satellite", "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/0/0/0.jpg"),
    ask("wikipedia", "https://en.wikipedia.org/api/rest_v1/page/summary/Registan"),
    ask("wikimedia", "https://commons.wikimedia.org/w/api.php?action=query&meta=siteinfo&format=json"),
    ask("panoramax", "https://api.panoramax.xyz/api/search?limit=1&bbox=2.3,48.8,2.301,48.801"),
    ask("nasa", "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/0/0/0.jpeg"),
    ask("rates", "https://open.er-api.com/v6/latest/USD"),
    polar ? ask("polar", `${process.env.POLAR_API_URL || "https://api.polar.sh"}/v1/products/?limit=1`, { headers: { Authorization: `Bearer ${polar}`, "Polar-Version": "2027-01" } }) : off("polar"),
    hasAssistant ? askClaude() : off("ai"),
    // A test question to the road service would cost money, so only the key is looked at; its real calls are counted below.
    { key: "roads", state: hasRoads ? "ok" : "off" } satisfies Check,
    { key: "server", state: hasSecret ? "ok" : "off" } satisfies Check,
  ]);
}
