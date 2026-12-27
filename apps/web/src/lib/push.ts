import "server-only";
import { createTranslator, type Messages } from "next-intl";
import { hasLocale } from "next-intl";
import { after } from "next/server";
import { routing } from "@/i18n/routing";
import { track } from "./monitor";
import { newsText, type News } from "./news";
import { hasSecret, secretRpc } from "./supabase/secret";

interface Push {
  token: string;
  locale: string;
  type: string;
  payload: News["payload"];
}
/** Expo carries messages to Android and iPhone. It needs no key. */
const EXPO = process.env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send";

async function send() {
  const batch = await secretRpc<Push[]>("push_batch");
  const messages: { to: string; body: string; sound: "default"; data: { type: string; place?: string } }[] = [];
  for (const p of batch) {
    const locale = hasLocale(routing.locales, p.locale) ? p.locale : routing.defaultLocale;
    const t = createTranslator({ locale, messages: (await import(`../../messages/${locale}.json`)).default as Messages, namespace: "news" });
    const body = newsText(t, { type: p.type, payload: p.payload }, locale);
    if (body) messages.push({ to: p.token, body, sound: "default", data: { type: p.type, place: p.payload.place } });
  }
  if (!messages.length) return;
  const answer = await track("push", async () => {
    const res = await fetch(EXPO, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(messages), cache: "no-store", signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error(`Expo answered ${res.status}`);
    return (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
  });
  // The app was removed from these phones.
  const gone = messages.filter((_, i) => answer.data?.[i]?.details?.error === "DeviceNotRegistered").map((m) => m.to);
  if (gone.length) await secretRpc("drop_push_tokens", { p_tokens: gone });
}

export async function sendPushes() {
  if (hasSecret) await send().catch((e: Error) => console.error("Push:", e.message));
}
/** Called after anything that may have told a member something: the answer to the visitor does not wait for it. */
export const pushSoon = () => hasSecret && after(sendPushes);
