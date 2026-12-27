import { timingSafeEqual } from "node:crypto";
import { sendPushes } from "@/lib/push";
import { hasSecret, secretRpc } from "@/lib/supabase/secret";

/** Once a day, called by the hosting with "Authorization: Bearer CRON_SECRET" (see vercel.json): reminders about PRO, and old figures are removed. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return new Response(null, { status: 401 });
  if (!hasSecret) return Response.json({ error: "closed" }, { status: 503 });
  await secretRpc("daily_work");
  await sendPushes();
  return Response.json({ ok: true });
}
