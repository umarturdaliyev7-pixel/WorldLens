import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { hasAssistant } from "@/lib/assistant/available";
import { readTurns, type AssistantEvent } from "@/lib/assistant/protocol";
import { answer } from "@/lib/assistant/run";
import { readJson } from "@/lib/body";
import { getGeo } from "@/lib/geo-server";
import { tooOften, visitor } from "@/lib/limit";
import { recordError } from "@/lib/monitor";
import { PRIVATE } from "@/lib/pro";
import { hasSecret, secretRpc } from "@/lib/supabase/secret";
import { serverClient, visitorId } from "@/lib/supabase/server";

export const maxDuration = 120;

const refuse = (error: string, status: number) => Response.json({ error }, { status, headers: PRIVATE });

/** How many questions remain today. */
export async function GET() {
  if (!hasAssistant) return refuse("off", 503);
  const { data, error } = await (await serverClient()).rpc("ask_question");
  if (error) return error.code === "42501" ? refuse("session", 401) : refuse("off", 503);
  return Response.json(data, { headers: PRIVATE });
}

/** Answers a question. Counts it in the database first: the page cannot change how many are left. */
export async function POST(request: Request) {
  if (!hasAssistant) return refuse("off", 503);
  if (tooOften("assistant", visitor(request.headers), 12, 60)) return refuse("busy", 429);
  const body = await readJson<{ locale?: unknown; about?: unknown; turns?: unknown }>(request, 200_000);
  const turns = readTurns(body?.turns);
  const locale = typeof body?.locale === "string" && hasLocale(routing.locales, body.locale) ? body.locale : "en";
  if (!turns) return refuse("question", 400);

  const client = await serverClient();
  const { data, error } = await client.rpc("ask_question", { p_take: true });
  if (error) {
    if (error.message.includes("question_limit")) return refuse("question_limit", 429);
    if (error.code === "42501") return refuse("session", 401);
    console.error("ask_question:", error.message);
    return refuse("off", 503);
  }
  const { left } = data as { left: number };
  const giveBack = async () => {
    const user = hasSecret && (await visitorId(client));
    if (!user) return left;
    return secretRpc("return_question", { p_user: user }).then(() => left + 1, () => left);
  };

  const geo = await getGeo(locale);
  const place = geo.places.find((p) => p.id === body?.about);
  const country = geo.countries.find((c) => c.id === body?.about);
  const about = place ? `${place.en}, a place in ${place.countryName} (id ${place.id})` : country?.en;

  const stop = new AbortController();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let written = false;
      const emit = (event: AssistantEvent) => {
        if (stop.signal.aborted) return;
        if (event.type === "text") written = true;
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      try {
        const state = await answer({ turns, locale, about, places: geo.places, emit, signal: stop.signal });
        emit({ type: "end", state, left: state === "refused" && !written ? await giveBack() : left });
      } catch (e) {
        if (stop.signal.aborted) return; // the visitor has left
        console.error("The assistant failed:", e);
        recordError("server", `Assistant: ${(e as Error).message}`, "/api/assistant");
        emit({ type: "end", state: "failed", left: await giveBack() });
      }
      if (!stop.signal.aborted) controller.close();
    },
    cancel: () => stop.abort(),
  });
  return new Response(stream, { headers: { ...PRIVATE, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
}
