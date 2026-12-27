import type { MetadataRoute } from "next";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

const PAGES = ["/", "/explore", "/destinations", "/popular-places", "/panorama", "/assistant", "/pro", "/privacy", "/terms"];

/** Every public page in every language, each with its other languages */
export default function sitemap(): MetadataRoute.Sitemap {
  const url = (href: string, locale: (typeof routing.locales)[number]) => new URL(getPathname({ href, locale }), process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").href;
  return PAGES.flatMap((href) => {
    const languages = Object.fromEntries(routing.locales.map((locale) => [locale, url(href, locale)]));
    return routing.locales.map((locale) => ({ url: url(href, locale), alternates: { languages } }));
  });
}
