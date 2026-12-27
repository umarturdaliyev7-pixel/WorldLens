import "server-only";
import { pushSoon } from "../push";
import type { Prices } from "../settings";
import { hasSecret, secretRpc } from "../supabase/secret";
import { hasToken, history, isTest, PROVIDER } from "./polar";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
// Payment news cannot reach a computer at home. There the site asks for it itself, which is enough for trying things out.
const atHome = SITE_URL.startsWith("http://localhost");

/** What online payment still needs. It opens by itself when everything is there. */
export function billingState(prices: Prices | null) {
  const has = { prices: Boolean(prices), token: hasToken, database: hasSecret, webhook: Boolean(process.env.POLAR_WEBHOOK_SECRET) || atHome };
  return { ...has, test: isTest, open: Object.values(has).every(Boolean) };
}

/** Copies the subscriptions and payments of one member from the payment provider into the database. */
export async function syncBilling(user: string) {
  const at = new Date().toISOString();
  const { subscriptions, payments } = await history(user);
  await secretRpc("billing_sync", { p_user: user, p_provider: PROVIDER, p_at: at, p_subscriptions: subscriptions, p_payments: payments });
  pushSoon();
}
