/** One notification. The database keeps what happened; the words are chosen here, in the language of the reader. */
export interface News {
  type: string;
  payload: { place?: string; names?: Record<string, string>; name?: string; until?: string; about?: string };
}
export const NEWS_TYPES = ["review_hidden", "review_restored", "report_resolved", "report_dismissed", "list_unshared", "pro_given", "pro_started", "pro_ends", "pro_ended", "payment_late"] as const;
type NewsType = (typeof NEWS_TYPES)[number];

export const isNews = (type: string): type is NewsType => (NEWS_TYPES as readonly string[]).includes(type);

/** null for a type this version does not know */
export function newsText(t: (key: `types.${NewsType}`, values: { name: string; date: string }) => string, n: News, locale: string): string | null {
  if (!isNews(n.type)) return null;
  const { names, name, until } = n.payload;
  return t(`types.${n.type}`, {
    name: name ?? names?.[locale] ?? names?.en ?? "",
    date: until ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(until)) : "",
  });
}

/** Where a notification leads, and the words of that link (news.links.*) */
export function newsLink(n: News): { href: string; label: "place" | "trips" | "plan" | "pro" } | null {
  if (n.type.startsWith("review_") && n.payload.place) return { href: `/explore?place=${encodeURIComponent(n.payload.place)}`, label: "place" };
  if (n.type === "list_unshared") return { href: "/my-trips", label: "trips" };
  if (n.type === "payment_late" || n.type === "pro_given" || n.type === "pro_started") return { href: "/account#plan", label: "plan" };
  if (n.type === "pro_ends" || n.type === "pro_ended") return { href: "/pro", label: "pro" };
  return null;
}
