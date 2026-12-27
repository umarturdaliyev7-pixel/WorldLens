import { router } from "expo-router";
import { Page } from "@/components/Page";
import { Button, H, T } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

export default function NotFoundScreen() {
  const t = useTranslations("notFound");
  return (
    <Page gap={16}>
      <H size="title">{t("title")}</H>
      <T tone="muted">{t("body")}</T>
      <Button title={t("home")} onPress={() => router.replace("/")} style={{ alignSelf: "flex-start" }} />
    </Page>
  );
}
