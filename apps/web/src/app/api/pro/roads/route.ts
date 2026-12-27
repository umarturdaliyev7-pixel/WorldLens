import { readJson } from "@/lib/body";
import { getGeo } from "@/lib/geo-server";
import { tooOften, visitor } from "@/lib/limit";
import { hasPro, PRIVATE, proOnly } from "@/lib/pro";
import { hasRoads, MODES, road, type Leg, type Mode } from "@/lib/roads";

const MOST = 20;

/** Roads between pairs of places of the catalogue: { mode, pairs: [[from, to], …] }. null where there is no road. */
export async function POST(request: Request) {
  if (!(await hasPro())) return proOnly();
  if (tooOften("roads", visitor(request.headers), 30, 60)) return Response.json({ error: "busy" }, { status: 429, headers: PRIVATE });
  if (!hasRoads) return Response.json({ error: "closed" }, { status: 503, headers: PRIVATE });
  const body = await readJson<{ mode?: unknown; pairs?: unknown }>(request, 10_000);
  const places = new Map((await getGeo("en")).places.map((p) => [p.id, p]));
  const pairs = Array.isArray(body?.pairs) ? body.pairs.map((p) => [places.get(String(p?.[0])), places.get(String(p?.[1]))]) : [];
  if (!MODES.includes(body?.mode as Mode) || !pairs.length || pairs.length > MOST || !pairs.every(([a, b]) => a && b)) return Response.json({ error: "pairs" }, { status: 400, headers: PRIVATE });
  const legs: (Leg | null)[] = [];
  try {
    // Four at a time: the free plan of the service allows five requests a second.
    for (let i = 0; i < pairs.length; i += 4) legs.push(...(await Promise.all(pairs.slice(i, i + 4).map(([a, b]) => road(body!.mode as Mode, a!, b!)))));
  } catch (e) {
    console.error("Roads:", (e as Error).message);
    return Response.json({ error: "service" }, { status: 502, headers: PRIVATE });
  }
  return Response.json({ legs }, { headers: PRIVATE });
}
