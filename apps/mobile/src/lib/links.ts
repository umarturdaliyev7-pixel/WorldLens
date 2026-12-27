import { openBrowserAsync } from "expo-web-browser";
import { Linking, Platform } from "react-native";
import { SITE } from "./config";

/** Opens a page on top of the app, so that going back is one touch. */
export function openLink(url: string) {
  if (Platform.OS === "web") return void Linking.openURL(url);
  openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => {}));
}

/** Opens a page of the website in the language of the app. */
export const openPage = (page: string, locale: string) => openLink(`${SITE}${locale === "en" ? "" : `/${locale}`}/${page}`);
