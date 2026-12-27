import { isLocale, isRtl, type Locale } from "@worldlens/shared/locales";
import { getLocales } from "expo-localization";
import { reloadAppAsync } from "expo";
import { useEffect, type ReactNode } from "react";
import { I18nManager, Platform } from "react-native";
import { IntlProvider } from "use-intl";
import { chosenLocale, useStore } from "./keep";

export { useFormatter, useLocale, useTranslations } from "use-intl";

/* eslint-disable @typescript-eslint/no-require-imports */
/** The texts of the website and the few that only the app has. Only the language in use is read. */
const TEXTS: Record<Locale, () => object> = {
  en: () => ({ ...require("@web/messages/en.json"), app: require("@/messages/en.json") }),
  uz: () => ({ ...require("@web/messages/uz.json"), app: require("@/messages/uz.json") }),
  ru: () => ({ ...require("@web/messages/ru.json"), app: require("@/messages/ru.json") }),
  es: () => ({ ...require("@web/messages/es.json"), app: require("@/messages/es.json") }),
  fr: () => ({ ...require("@web/messages/fr.json"), app: require("@/messages/fr.json") }),
  de: () => ({ ...require("@web/messages/de.json"), app: require("@/messages/de.json") }),
  ar: () => ({ ...require("@web/messages/ar.json"), app: require("@/messages/ar.json") }),
  zh: () => ({ ...require("@web/messages/zh.json"), app: require("@/messages/zh.json") }),
  ja: () => ({ ...require("@web/messages/ja.json"), app: require("@/messages/ja.json") }),
};
/* eslint-enable */

const read = new Map<Locale, object>();
function textsOf(locale: Locale) {
  let texts = read.get(locale);
  if (!texts) read.set(locale, (texts = TEXTS[locale]()));
  return texts;
}

const phoneLocale = (): Locale => getLocales().map((l) => l.languageCode).find((c): c is Locale => isLocale(c ?? "")) ?? "en";
export const currentLocale = (): Locale => {
  const chosen = chosenLocale.get();
  return isLocale(chosen) ? chosen : phoneLocale();
};

/** Arabic is laid out from right to left. The phone changes direction only when the app starts again. */
export function useDirection(locale: Locale) {
  useEffect(() => {
    const rtl = isRtl(locale);
    if (Platform.OS === "web") {
      document.documentElement.dir = rtl ? "rtl" : "ltr";
      document.documentElement.lang = locale;
      return;
    }
    if (I18nManager.isRTL === rtl) return;
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    void reloadAppAsync("The language changed its direction");
  }, [locale]);
}

export function Texts({ children }: { children: ReactNode }) {
  useStore(chosenLocale);
  const locale = currentLocale();
  useDirection(locale);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <IntlProvider locale={locale} messages={textsOf(locale) as never} timeZone={timeZone} onError={(e) => console.warn(e.message)}>
      {children}
    </IntlProvider>
  );
}
