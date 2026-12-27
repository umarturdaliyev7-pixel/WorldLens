import type { MetadataRoute } from "next";

/** Pages that belong to one person are of no use to a search engine. Shared plans say so themselves. */
const PRIVATE = ["/account", "/my-trips", "/notifications", "/super-admin", "/reset-password", "/auth/", "/api/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE.flatMap((path) => (path.endsWith("/") ? [path] : [path, `/*${path}`])) },
    sitemap: new URL("/sitemap.xml", process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").href,
  };
}
