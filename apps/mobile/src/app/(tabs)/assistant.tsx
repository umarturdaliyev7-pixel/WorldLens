import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MOST_LETTERS } from "@worldlens/shared/assistant/protocol";
import { Answer } from "@/components/Answer";
import { Icon } from "@/components/icons";
import { LoginLinks } from "@/components/lists";
import { Button, FONT, H, T } from "@/components/ui";
import { useAccount } from "@/lib/account";
import { useGeo } from "@/lib/catalogue";
import { askAssistant, clearChat, openChat, stopAssistant, useChat } from "@/lib/chat";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";

const EXAMPLES = ["silkRoad", "italy", "budget", "nearby"] as const;
const ABOUT_EXAMPLES = ["before", "around", "days"] as const;

/** A conversation with the travel assistant. about: what the person was looking at, a place or a country */
export default function AssistantScreen() {
  const t = useTranslations("assistant");
  const th = useTranslations("home");
  const c = useColors();
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const account = useAccount();
  const owner = account?.id;
  const geo = useGeo();
  const { messages, phase, error, left, pro } = useChat();
  const params = useLocalSearchParams<{ about?: string }>();
  const aboutId = params.about || undefined;
  const about = aboutId && (geo.place(aboutId)?.name ?? geo.country(aboutId)?.name);
  const [draft, setDraft] = useState("");
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  /** Whether the reader is at the end. Only then the page follows the answer. */
  const atEnd = useRef(true);
  const busy = phase !== "idle";
  const empty = messages.length === 0;

  useEffect(() => {
    if (owner) void openChat(owner);
  }, [owner]);

  const ask = async (question: string) => {
    if (busy || left === 0 || !owner) return;
    if (!question.trim()) return field.current?.focus();
    setDraft("");
    atEnd.current = true;
    if (!(await askAssistant(question, locale, aboutId))) setDraft((now) => now || question);
  };

  if (account === null)
    return (
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: insets.top + 18, gap: 16 }}>
        <H size="title">{t("title")}</H>
        <T tone="muted">{t("body")}</T>
        <T>{t("login")}</T>
        <LoginLinks />
      </ScrollView>
    );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView
        ref={page}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={60}
        onScroll={({ nativeEvent: e }) => (atEnd.current = e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 120)}
        onContentSizeChange={() => !empty && atEnd.current && page.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ flexGrow: 1, width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 18, paddingTop: insets.top + 18, paddingBottom: 18 }}
      >
        <H size="title">{t("title")}</H>
        {empty ? (
          <>
            <T tone="muted" style={{ marginTop: 6 }}>
              {t("body")}
            </T>
            <T size="sm" tone="muted" style={{ marginTop: 26 }}>
              {about ? t("about", { name: about }) : t("examplesTitle")}
            </T>
            {(about ? ABOUT_EXAMPLES.map((key) => t(`aboutExamples.${key}`, { name: about })) : EXAMPLES.map((key) => t(`examples.${key}`))).map((example) => (
              <Pressable key={example} accessibilityRole="button" disabled={!owner || left === 0} onPress={() => ask(example)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.7 : 1 })}>
                <T size="lg" style={{ flex: 1 }}>
                  {example}
                </T>
                <Icon name="up" size={18} color={c.muted} />
              </Pressable>
            ))}
          </>
        ) : (
          <View style={{ gap: 26, marginTop: 20 }}>
            {messages.map((m, i) =>
              m.role === "user" ? (
                <View key={i} accessible accessibilityLabel={`${t("you")}: ${m.text}`} style={{ alignSelf: "flex-end", maxWidth: "86%", borderRadius: 18, backgroundColor: c.chip, paddingHorizontal: 16, paddingVertical: 10 }}>
                  <T>{m.text}</T>
                </View>
              ) : (
                <Answer key={i} message={m} placeOf={geo.place} />
              ),
            )}
          </View>
        )}
        {(phase === "thinking" || phase === "searching") && (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18 }}>
            <ActivityIndicator size="small" color={c.primary} />
            <T tone="muted">{t(phase)}</T>
          </View>
        )}
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderColor: c.line, backgroundColor: c.base, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8 }}>
        <View style={{ width: "100%", maxWidth: 732, alignSelf: "center", gap: 6 }}>
          {error && (
            <T size="sm" tone="error" accessibilityRole="alert">
              {t(`errors.${error}`)}
            </T>
          )}
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
            <TextInput
              ref={field}
              accessibilityLabel={t("question")}
              multiline
              maxLength={MOST_LETTERS}
              value={draft}
              onChangeText={setDraft}
              placeholder={about ? t("placeholderAbout", { name: about }) : t("placeholder")}
              placeholderTextColor={c.muted}
              selectionColor={c.primary}
              style={{ flex: 1, minWidth: 0, minHeight: 48, maxHeight: 130, borderRadius: 24, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, color: c.text, fontFamily: FONT[400], fontSize: 16, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 12 }}
            />
            {busy ? <Button kind="outline" icon="stop" title={t("stop")} onPress={stopAssistant} /> : <Button title={t("send")} disabled={!owner || left === 0} onPress={() => ask(draft)} />}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16 }}>
            {left !== null && (
              <T size="sm" tone="muted">
                {t("left", { count: left })}
              </T>
            )}
            {left !== null && left < 3 && !pro && (
              <T size="sm" tone="primary" accessibilityRole="link" onPress={() => router.push("/pro")} style={{ paddingVertical: 6 }}>
                {th("proCta")}
              </T>
            )}
            {(!empty || about) && (
              <T
                size="sm"
                tone="primary"
                accessibilityRole="button"
                onPress={() => {
                  clearChat();
                  router.setParams({ about: "" });
                }}
                style={{ marginStart: "auto", paddingVertical: 6 }}
              >
                {empty ? t("anywhere") : t("clear")}
              </T>
            )}
          </View>
          <T size="xs" tone="muted">
            {t("warning")}
          </T>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
