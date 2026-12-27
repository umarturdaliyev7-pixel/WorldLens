import type { ErrorBoundaryProps } from "expo-router";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Texts, useTranslations } from "@/lib/i18n";
import { Theme, useColors } from "@/lib/theme";
import { Button, H, T } from "./ui";

function Message({ retry }: Pick<ErrorBoundaryProps, "retry">) {
  const t = useTranslations("error");
  const c = useColors();
  return (
    <SafeAreaView style={{ flex: 1, justifyContent: "center", gap: 14, padding: 28, backgroundColor: c.base }}>
      <H size="title">{t("title")}</H>
      <T tone="muted">{t("body")}</T>
      <Button title={t("retry")} onPress={retry} style={{ alignSelf: "flex-start" }} />
    </SafeAreaView>
  );
}

/** Shown when a page broke. It stands outside of the normal layout, so it brings its own texts and colours. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  console.error(error);
  return (
    <SafeAreaProvider>
      <Theme>
        <Texts>
          <Message retry={retry} />
        </Texts>
      </Theme>
    </SafeAreaProvider>
  );
}
