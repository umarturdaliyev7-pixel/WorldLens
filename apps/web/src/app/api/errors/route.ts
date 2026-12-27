import { readJson } from "@/lib/body";
import { tooOften, visitor } from "@/lib/limit";
import { recordError } from "@/lib/monitor";

/** Errors that happened in a browser or in the app: { message, path, source } */
export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new Response(null, { status: 403 });
  if (tooOften("errors", visitor(request.headers), 20, 60)) return new Response(null, { status: 429 });
  const body = await readJson<{ message?: unknown; path?: unknown; source?: unknown }>(request, 4000);
  if (typeof body?.message !== "string") return new Response(null, { status: 400 });
  recordError(body.source === "mobile" ? "mobile" : "browser", body.message, typeof body.path === "string" ? body.path : "");
  return new Response(null, { status: 204 });
}
