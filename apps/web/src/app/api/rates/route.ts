import { track } from "@/lib/monitor";

/** Daily reference exchange rates against USD. Source: open.er-api.com (attribution shown in the footer). */
// Rendered on request so a failed upstream call is never frozen into the build; the fetch itself is cached.
export const dynamic = "force-dynamic";
const revalidate = 43200;

export async function GET() {
  try {
    const body = await track("rates", async () => {
      const res = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "force-cache", next: { revalidate }, signal: AbortSignal.timeout(8000) });
      const body = (await res.json()) as { result: string; rates: Record<string, number>; time_last_update_utc: string };
      if (!res.ok || body.result !== "success") throw new Error(`The rates service answered ${res.status}`);
      return body;
    });
    return Response.json({ rates: body.rates, updated: body.time_last_update_utc });
  } catch {
    return Response.json({ error: "rates_unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
