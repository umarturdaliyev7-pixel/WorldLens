import { LOCALES } from "@worldlens/shared/locales";
import { defineRouting } from "next-intl/routing";

export * from "@worldlens/shared/locales";

export const routing = defineRouting({ locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed" });
