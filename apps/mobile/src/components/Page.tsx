import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** A page that scrolls. tab: it has no header of its own and stands above the tab bar */
export function Page({ children, tab, gap = 34 }: { children: ReactNode; tab?: boolean; gap?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={tab ? 0 : 90} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap, width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 18, paddingTop: tab ? insets.top + 18 : 12, paddingBottom: 28 + (tab ? 0 : insets.bottom) }}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
