import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { toCalendar } from "@/lib/calendar";
import { getGeo } from "@/lib/geo-server";
import type { List } from "@/lib/lists";
import { hasPro, PRIVATE, proOnly } from "@/lib/pro";
import { serverClient } from "@/lib/supabase/server";

/** A plan of the signed-in member as a calendar file, with names in the language of the page. */
export async function GET(request: Request) {
  if (!(await hasPro())) return proOnly();
  const query = new URL(request.url).searchParams;
  const locale = query.get("locale");
  const { data } = await (await serverClient()).rpc("my_lists");
  const plan = (data as List[] | null)?.find((l) => l.id === query.get("id") && l.kind === "trip");
  if (!plan?.start_date) return Response.json({ error: "plan" }, { status: 404, headers: PRIVATE });
  const places = new Map((await getGeo(hasLocale(routing.locales, locale) ? locale : routing.defaultLocale)).places.map((p) => [p.id, p]));
  const stops = plan.items.flatMap(({ place, day, note }) => {
    const p = places.get(place);
    return p ? [{ name: p.name, country: p.countryName, lat: p.lat, lng: p.lng, day: day ?? 1, note }] : [];
  });
  return new Response(toCalendar({ id: plan.id, name: plan.name, start: plan.start_date, version: plan.version }, stops), {
    headers: { ...PRIVATE, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="worldlens.ics"; filename*=UTF-8''${encodeURIComponent(plan.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}.ics` },
  });
}
