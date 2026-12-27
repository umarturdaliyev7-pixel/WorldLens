"use server";
import { revalidatePath, updateTag } from "next/cache";
import { CATALOGUE_TAG, startingPanoramas, startingPlaces } from "./geo-server";
import { toImport } from "./catalogue";
import { pushSoon } from "./push";
import { SETTINGS_TAG } from "./settings";
import { serverClient } from "./supabase/server";

export type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

const KNOWN = ["forbidden", "own_account", "not_found", "name_required", "photo_required", "author_required", "paid_subscription", "invalid_action"];

/** Every right is checked inside the database function, with the visitor's own session. */
async function call<T>(fn: string, args: Record<string, unknown>): Promise<Result<T>> {
  const { data, error } = await (await serverClient()).rpc(fn, args);
  if (!error) return { ok: true, data: data as T };
  const text = error.message;
  const key =
    KNOWN.find((k) => text.includes(k)) ??
    (/JWT|permission denied/.test(text) ? "session" : text.includes("_position") ? "position" : /_web|ads_/.test(text) ? "web" : text.includes("invalid_setting") ? "price" : "unknown");
  if (key === "unknown") console.error(`${fn}: ${error.code} ${text}`);
  return { ok: false, error: key };
}

async function change<T>(fn: string, args: Record<string, unknown>, tag?: string): Promise<Result<T>> {
  const result = await call<T>(fn, args);
  if (result.ok) {
    if (tag) updateTag(tag);
    revalidatePath("/[locale]/super-admin", "layout");
  }
  return result;
}

export const setSuspended = async (user: string, suspended: boolean) => change("admin_set_suspended", { p_user: user, p_suspended: suspended });
export const setRole = async (user: string, role: string, granted: boolean) => change("admin_set_role", { p_user: user, p_role: role, p_granted: granted });
/** For changes that a member hears about */
async function tell<T>(result: Promise<Result<T>>): Promise<Result<T>> {
  if ((await result).ok) pushSoon();
  return result;
}
export const grantPro = async (user: string, months: number) => tell(change<string>("admin_grant_pro", { p_user: user, p_months: months }));
export const revokePro = async (user: string) => tell(change("admin_revoke_pro", { p_user: user }));
export const hideReview = async (review: string, hidden: boolean) => tell(change("admin_hide_review", { p_review: review, p_hidden: hidden }, CATALOGUE_TAG));
export const closeReport = async (type: string, target: string, action: "remove" | "fixed" | "keep") => tell(change("admin_close_report", { p_type: type, p_target: target, p_action: action }, action === "remove" && type === "review" ? CATALOGUE_TAG : undefined));
export const savePrices = async (value: { currency: string; month: number; year: number }) => change("admin_save_setting", { p_key: "prices", p_value: value }, SETTINGS_TAG);
/** Each limit is a setting of its own, so the log shows exactly what was changed. */
export async function saveLimits(limits: Partial<Record<"free_collections" | "free_trips" | "free_trip_days" | "free_questions" | "pro_questions", number>>): Promise<Result> {
  for (const [key, value] of Object.entries(limits)) {
    const result = await change("admin_save_setting", { p_key: key, p_value: value }, SETTINGS_TAG);
    if (!result.ok) return result;
  }
  return { ok: true, data: null };
}
export const saveAd = async (ad: Record<string, unknown>) => change<string>("admin_save_ad", { p: ad });
export const deleteAd = async (id: string) => change("admin_delete_ad", { p_ad: id });
export const savePlace = async (place: Record<string, unknown>) => change<string>("admin_save_place", { p: place }, CATALOGUE_TAG);
export const deletePlace = async (id: string) => change("admin_delete_place", { p_place: id }, CATALOGUE_TAG);

/** Copies the catalogue that ships with the site into the database, in parts. Running it again adds only what is missing. */
export async function importPlaces(): Promise<Result<number>> {
  const items = startingPlaces.map((p) => toImport(startingPanoramas.has(p.id) ? { ...p, pano: true } : p));
  let added = 0;
  for (let i = 0; i < items.length; i += 90) {
    const result = await call<number>("admin_import_places", { p_items: items.slice(i, i + 90) });
    if (!result.ok) return result;
    added += result.data;
  }
  updateTag(CATALOGUE_TAG);
  revalidatePath("/[locale]/super-admin", "layout");
  return { ok: true, data: added };
}
