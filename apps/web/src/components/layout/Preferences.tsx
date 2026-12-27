"use client";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/i18n/routing";
import { Icon } from "@/components/ui/icons";
import { CURRENCIES, currency } from "@/lib/store";
import { setTheme, useTheme } from "@/lib/theme";
import { useReady } from "@/lib/use-ready";

// A choice made before the page came alive would be lost, so the controls wait for it, without looking any different.
export const waiting = "disabled:cursor-default disabled:border-transparent disabled:bg-transparent disabled:text-base-content";
const field = `select select-sm h-10 w-auto border-transparent bg-transparent text-sm hover:bg-base-300/60 focus:outline-primary ${waiting}`;

export function LanguageSelect() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const ready = useReady();
  return (
    <select
      aria-label={t("language")}
      className={field}
      value={locale}
      disabled={!ready}
      // Keeps the open country or place when the language changes.
      onChange={(e) => router.replace(`${pathname}${window.location.search}`, { locale: e.target.value as Locale })}
    >
      {LOCALES.map((l) => (
        <option key={l} value={l} lang={l} className="bg-base-200">
          {LOCALE_NAMES[l]}
        </option>
      ))}
    </select>
  );
}

export function ThemeButton() {
  const t = useTranslations("theme");
  const light = useTheme() === "day-sky";
  const label = light ? t("dark") : t("light");
  const ready = useReady();
  return (
    <button className={`btn btn-ghost btn-circle size-11 ${waiting}`} disabled={!ready} aria-label={label} title={label} onClick={() => setTheme(light ? "night-sky" : "day-sky")}>
      <Icon name={light ? "moon" : "sun"} />
    </button>
  );
}

export function CurrencySelect() {
  const t = useTranslations("nav");
  const value = currency.use();
  const ready = useReady();
  return (
    <select aria-label={t("currency")} className={field} value={value} disabled={!ready} onChange={(e) => currency.set(() => e.target.value)}>
      {CURRENCIES.map((c) => (
        <option key={c} className="bg-base-200">
          {c}
        </option>
      ))}
    </select>
  );
}
