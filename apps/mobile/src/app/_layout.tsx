import "@/lib/polyfills";
import { Geologica_400Regular } from "@expo-google-fonts/geologica/400Regular";
import { Geologica_500Medium } from "@expo-google-fonts/geologica/500Medium";
import { Geologica_600SemiBold } from "@expo-google-fonts/geologica/600SemiBold";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { setBackgroundColorAsync } from "expo-system-ui";
import { useEffect, useMemo } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { FONT } from "@/components/ui";
import { startAccount } from "@/lib/account";
import { startCatalogue } from "@/lib/catalogue";
import { Texts, useTranslations } from "@/lib/i18n";
import { startPush } from "@/lib/push";
import { Theme, useColors } from "@/lib/theme";

export { ErrorBoundary } from "@/components/ErrorScreen";

void SplashScreen.preventAutoHideAsync();

function Pages() {
  const t = useTranslations();
  const c = useColors();
  const theme = useMemo(() => {
    const base = c.dark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, primary: c.primary, background: c.base, card: c.base, text: c.text, border: c.line, notification: c.primary } };
  }, [c]);
  useEffect(() => void setBackgroundColorAsync(c.base).catch(() => {}), [c.base]);
  return (
    <ThemeProvider value={theme}>
      <StatusBar style={c.dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerTitleStyle: { fontFamily: FONT[500], fontSize: 18 }, headerTintColor: c.text, headerShadowVisible: false, headerBackButtonDisplayMode: "minimal", contentStyle: { backgroundColor: c.base } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="panorama" options={{ title: t("panorama.title") }} />
        <Stack.Screen name="list/[id]" options={{ title: "" }} />
        <Stack.Screen name="login" options={{ title: t("account.loginTitle") }} />
        <Stack.Screen name="register" options={{ title: t("account.registerTitle") }} />
        <Stack.Screen name="notifications" options={{ title: t("news.title") }} />
        <Stack.Screen name="settings" options={{ title: t("app.settings") }} />
        <Stack.Screen name="profile" options={{ title: t("app.editProfile") }} />
        <Stack.Screen name="security" options={{ title: t("account.security") }} />
        <Stack.Screen name="pro" options={{ title: t("pro.title") }} />
        <Stack.Screen name="about" options={{ title: t("app.about") }} />
        <Stack.Screen name="+not-found" options={{ title: t("notFound.title") }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function Layout() {
  const [ready, failed] = useFonts({ Geologica_400Regular, Geologica_500Medium, Geologica_600SemiBold });
  useEffect(() => {
    startAccount();
    void startCatalogue();
    return startPush();
  }, []);
  useEffect(() => {
    if (ready || failed) SplashScreen.hide();
  }, [ready, failed]);
  // Without its font the app still opens, with the one of the phone.
  if (!ready && !failed) return null;
  return (
    <SafeAreaProvider>
      <Theme>
        <Texts>
          <Pages />
        </Texts>
      </Theme>
    </SafeAreaProvider>
  );
}
