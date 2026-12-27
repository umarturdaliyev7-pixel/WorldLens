import { readJson } from "@/lib/body";
import { getGeo } from "@/lib/geo-server";
import { hasPro, PRIVATE, proOnly } from "@/lib/pro";
import { arrange } from "@/lib/route";

/** Finds a short order for the stops of a plan. Answers with the index and the new day of each stop; nothing is saved here. */
export async function POST(request: Request) {
  if (!(await hasPro())) return proOnly();
  const refused = () => Response.json({ error: "stops" }, { status: 400, headers: PRIVATE });
  const body = await readJson<{ stops?: { place?: unknown; day?: unknown }[]; days?: unknown; spread?: unknown }>(request, 50_000);
  const { stops, days, spread } = body ?? {};
  const isDay = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 60;
  if (!Array.isArray(stops) || stops.length > 200 || !isDay(days)) return refused();
  const places = new Map((await getGeo("en")).places.map((p) => [p.id, p]));
  const known = stops.map((s) => ({ at: places.get(String(s?.place)), day: s?.day }));
  if (!known.every((s) => s.at && isDay(s.day))) return refused();
  const order = arrange(known.map((s) => ({ lat: s.at!.lat, lng: s.at!.lng, day: s.day as number })), days, spread === true);
  return Response.json({ order }, { headers: PRIVATE });
}
