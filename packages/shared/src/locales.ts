export const LOCALES = ["en", "uz", "ru", "es", "fr", "de", "ar", "zh", "ja"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  uz: "O‘zbekcha",
  ru: "Русский",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  ar: "العربية",
  zh: "中文",
  ja: "日本語",
};

export const isRtl = (locale: string) => locale === "ar";
export const isLocale = (value: unknown): value is Locale => (LOCALES as readonly unknown[]).includes(value);
