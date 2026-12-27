import { Tabs } from "expo-router/js-tabs";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/icons";
import { FONT } from "@/components/ui";
import { useAccount } from "@/lib/account";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";

const icon =
  (name: IconName) =>
  ({ color }: { color: unknown }) => <Icon name={name} size={24} color={color as string} />;

export default function TabsLayout() {
  const t = useTranslations();
  const c = useColors();
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const unread = useAccount()?.unread;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.base, borderTopColor: c.line, height: 60 + bottom, paddingTop: 4 },
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarAllowFontScaling: false, // the five names share one line
        tabBarLabelStyle: { fontFamily: FONT[500], fontSize: width < 380 ? 10 : 11, lineHeight: 15 },
        tabBarBadgeStyle: { backgroundColor: c.primary, color: c.onPrimary, fontFamily: FONT[600] },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("app.globe"), tabBarIcon: icon("globe") }} />
      <Tabs.Screen name="places" options={{ title: t("app.places"), tabBarAccessibilityLabel: t("nav.destinations"), tabBarIcon: icon("photos") }} />
      <Tabs.Screen name="trips" options={{ title: t("app.trips"), tabBarAccessibilityLabel: t("trips.title"), tabBarIcon: icon("bookmark") }} />
      <Tabs.Screen name="assistant" options={{ title: t("assistant.it"), tabBarIcon: icon("chat") }} />
      <Tabs.Screen name="account" options={{ title: t("account.title"), tabBarIcon: icon("person"), tabBarBadge: unread || undefined, tabBarAccessibilityLabel: unread ? `${t("account.title")}, ${t("nav.unread", { count: unread })}` : undefined }} />
    </Tabs>
  );
}
