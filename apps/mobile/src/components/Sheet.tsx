import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { H, IconButton } from "./ui";

/** A task on top of the page: comes from below, goes away with a touch beside it or the back button. fixed: what is inside scrolls by itself. keep: there is unsaved work in it, so only the cross and its own buttons close it */
export function Sheet({ title, onClose, fixed, keep, children }: { title: string; fixed?: boolean; keep?: boolean; onClose(): void; children: ReactNode }) {
  const c = useColors();
  const t = useTranslations("lists");
  const { bottom } = useSafeAreaInsets();
  const leave = () => {
    if (!keep) onClose();
  };
  return (
    <Modal transparent animationType="slide" onRequestClose={leave} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessible={false} importantForAccessibility="no" onPress={leave} style={[StyleSheet.absoluteFill, { backgroundColor: c.shade }]} />
        <View accessibilityViewIsModal style={{ maxHeight: "86%", width: "100%", maxWidth: 640, alignSelf: "center", backgroundColor: c.base, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, borderColor: c.line }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingStart: 20, paddingEnd: 10, paddingTop: 12 }}>
            <H size="xl" style={{ flex: 1, paddingTop: 6 }}>
              {title}
            </H>
            <IconButton icon="close" label={t("close")} solid={false} onPress={onClose} />
          </View>
          {fixed ? (
            <View style={{ flexShrink: 1, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 + bottom, gap: 12 }}>{children}</View>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 + bottom, gap: 18 }}>
              {children}
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
