import names from "@/data/names.json";
import { dayDate } from "@worldlens/shared/calendar";
import type { List } from "@worldlens/shared/lists";
import { useMemo } from "react";
import { useLocale, useTranslations } from "./i18n";

type Names = Record<string, string[]>;
type Unit = keyof typeof names.units;

/** Numbers, dates and names in the language of the app. Only uses what the JavaScript engine of every phone can do. */
export function makeFormat(locale: string) {
  const at = names.locales.indexOf(locale);
  const number = (n: number, digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
  const unit = (n: number, of: Unit, digits = 0) => names.units[of][at].replace("#", number(n, digits));
  const date = (d: Date | string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) => new Intl.DateTimeFormat(locale, options).format(new Date(d));
  const utc = (d: Date) => date(d, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return {
    number,
    date,
    /** "2 – 4 April 2027" where the phone can write it so, otherwise both dates in full */
    range(from: Date, to: Date) {
      if (from.getTime() === to.getTime()) return utc(from);
      const format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
      return typeof format.formatRange === "function" ? format.formatRange(from, to) : `${utc(from)} – ${utc(to)}`;
    },
    list: (items: string[]) => items.join(locale === "ar" ? "، " : locale === "zh" || locale === "ja" ? "、" : ", "),
    distance: (km: number) => (km < 1 ? unit(Math.round(km * 1000), "meter") : unit(km, "kilometer", km < 10 ? 1 : 0)),
    area: (km2: number) => unit(km2, "area"),
    duration: (minutes: number) => [...(minutes >= 60 ? [unit(Math.floor(minutes / 60), "hour")] : []), ...(minutes % 60 || minutes < 60 ? [unit(minutes % 60, "minute")] : [])].join(" "),
    language: (code: string) => (names.languages as Names)[code]?.[at],
    currency: (code: string) => (names.currencies as Names)[code]?.[at] ?? code,
    /** "USD 1 = UZS 12,050" */
    money(value: number, code: string) {
      const digits = Math.max(0, Math.min(6, 4 - Math.floor(Math.log10(Math.abs(value) || 1))));
      return `${number(value, digits)} ${code}`;
    },
  };
}
export type Format = ReturnType<typeof makeFormat>;

export function useFormat(): Format {
  const locale = useLocale();
  return useMemo(() => makeFormat(locale), [locale]);
}

/** The dates of a plan, or the number of its days when it has no date yet */
export function useDates() {
  const t = useTranslations("lists");
  const format = useFormat();
  return ({ start_date, days = 1 }: Pick<List, "start_date" | "days">) => (start_date ? format.range(dayDate(start_date, 1), dayDate(start_date, days)) : t("days", { count: days }));
}
