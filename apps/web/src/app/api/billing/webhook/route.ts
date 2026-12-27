import { readText } from "@/lib/body";
import { syncBilling } from "@/lib/billing";
import { isSigned, memberOf } from "@/lib/billing/map";

/**
 * News from the payment provider. A message only says whose payments changed; the facts are then asked from the provider,
 * so a message that is late, repeated or out of order does no harm. An error answer makes the provider send it again.
 */
export async function POST(request: Request) {
  const body = await readText(request, 1_000_000);
  if (body === null || !isSigned(process.env.POLAR_WEBHOOK_SECRET ?? "", request.headers, body)) return Response.json({ error: "signature" }, { status: 403 });
  let user: string | null;
  try {
    user = memberOf(JSON.parse(body));
  } catch {
    return Response.json({ error: "body" }, { status: 400 });
  }
  if (!user) return Response.json({ ok: true, ignored: true });
  try {
    await syncBilling(user);
  } catch (e) {
    console.error("A payment message was not processed:", (e as Error).message);
    return Response.json({ error: "try again" }, { status: 503 });
  }
  return Response.json({ ok: true });
}
