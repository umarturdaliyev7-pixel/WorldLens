import "server-only";
import { hasLocale } from "next-intl";
import { createTranslator } from "next-intl";
import { getMessages } from "next-intl/server";
import { cache } from "react";
import type en from "@/components/admin/messages/en.json";
import type { Role } from "./account";
import { serverClient } from "./supabase/server";

/** The admin panel is written in the languages the team works in; the others see English. */
export const adminMessages = cache(async (locale: string): Promise<typeof en> => {
  const own = hasLocale(["en", "uz", "ru"] as const, locale) ? locale : "en";
  return (await import(`@/components/admin/messages/${own}.json`)).default;
});

export async function adminTranslator(locale: string) {
  return createTranslator({ locale, messages: { ...(await getMessages()), admin: await adminMessages(locale) } as { admin: typeof en }, namespace: "admin" });
}

/** Roles of the visitor, from the database. Pages use them to choose what to show; the database refuses what is not allowed. */
export const staffRoles = cache(async (): Promise<Role[]> => {
  const { data } = await (await serverClient()).rpc("my_access");
  return ((data as { roles?: Role[] } | null)?.roles ?? []).filter((r) => r !== "USER");
});

export const TABS = [
  { path: "", key: "dashboard", roles: ["SUPPORT", "MODERATOR", "CONTENT_MANAGER", "ADMIN", "SUPER_ADMIN"] },
  { path: "/users", key: "users", roles: ["SUPPORT", "MODERATOR", "ADMIN", "SUPER_ADMIN"] },
  { path: "/pro", key: "pro", roles: ["SUPPORT", "ADMIN", "SUPER_ADMIN"] },
  { path: "/places", key: "places", roles: ["CONTENT_MANAGER", "ADMIN", "SUPER_ADMIN"] },
  { path: "/catalogue", key: "catalogue", roles: ["CONTENT_MANAGER", "ADMIN", "SUPER_ADMIN"] },
  { path: "/reviews", key: "reviews", roles: ["MODERATOR", "ADMIN", "SUPER_ADMIN"] },
  { path: "/reports", key: "reports", roles: ["MODERATOR", "ADMIN", "SUPER_ADMIN"] },
  { path: "/ads", key: "ads", roles: ["ADMIN", "SUPER_ADMIN"] },
  { path: "/health", key: "health", roles: ["ADMIN", "SUPER_ADMIN"] },
  { path: "/log", key: "log", roles: ["ADMIN", "SUPER_ADMIN"] },
] as const;

export const allowed = (roles: Role[], key: (typeof TABS)[number]["key"]) => TABS.some((t) => t.key === key && t.roles.some((r) => (roles as string[]).includes(r)));

export const PAGE_SIZE = 25;
/** ?page= as a row offset */
export const offsetOf = (page: string | undefined) => (Math.max(1, Number.parseInt(page ?? "1", 10) || 1) - 1) * PAGE_SIZE;

/** Lets a word typed by a person stand inside a PostgREST filter. */
export const filterText = (q: string) => q.replace(/["\\%_*,()]/g, " ").trim().slice(0, 100);
