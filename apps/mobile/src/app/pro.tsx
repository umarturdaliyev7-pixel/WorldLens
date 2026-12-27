import { View } from "react-native";
import { Page } from "@/components/Page";
import { Button, H, T } from "@/components/ui";
import { useAccount } from "@/lib/account";
import { IS_STORE } from "@/lib/config";
import { useLocale, useTranslations } from "@/lib/i18n";
import { openPage } from "@/lib/links";
import { supabase } from "@/lib/supabase";
import { useColors } from "@/lib/theme";
import { useLoaded } from "@/lib/use-loaded";
import { useSite } from "@/lib/use-site";

/** What PRO adds. The numbers come from the settings in the admin panel. */
export default function ProScreen() {
  const t = useTranslations("pro");
  const ta = useTranslations("app");
  const c = useColors();
  const locale = useLocale();
  const account = useAccount();
  const site = useSite();
  const { data: questions } = useLoaded("questions", async () => {
    const { data, error } = await (await supabase()).from("platform_settings").select("key,value").in("key", ["free_questions", "pro_questions"]);
    if (error) throw error;
    const of = (key: string, otherwise: number) => Number(data.find((r) => r.key === key)?.value ?? otherwise);
    return { free: of("free_questions", 5), pro: of("pro_questions", 50) };
  });
  const asks = (count: number | undefined, otherwise: string) => (count && site?.assistant !== false ? t("questions", { count }) : otherwise);
  const rows: { name: string; free: string; pro: string; soon?: boolean }[] = [
    { name: t("globe"), free: t("included"), pro: t("included") },
    { name: t("panorama"), free: t("included"), pro: t("included") },
    { name: t("layers"), free: t("notIncluded"), pro: t("included") },
    { name: t("collections"), free: t("limited"), pro: t("unlimited") },
    { name: t("planner"), free: t("basic"), pro: t("advanced") },
    { name: t("ai"), free: asks(questions?.free, t("limited")), pro: asks(questions?.pro, t("included")), soon: site?.assistant === false },
    { name: t("routes"), free: t("notIncluded"), pro: t("included"), soon: site?.roads === false },
  ];
  return (
    <Page gap={24}>
      <T size="lg" tone="muted">
        {/* The app has no advertisements, so its text does not promise to take them away. */}
        {ta("proBody")}
      </T>
      {account?.pro ? (
        <T size="lg" tone="good">
          {t("active")}
        </T>
      ) : IS_STORE ? (
        <T>{ta("proStore")}</T>
      ) : (
        <Button title={ta("proWeb")} onPress={() => openPage("pro", locale)} style={{ alignSelf: "flex-start" }} />
      )}
      <View>
        {rows.map((r) => (
          <View key={r.name} style={{ gap: 6, borderTopWidth: 1, borderColor: c.line, paddingVertical: 14 }}>
            <H size="md">{r.name}</H>
            {r.soon ? (
              <T size="sm" tone="muted">
                {t("soon")}
              </T>
            ) : (
              <View style={{ flexDirection: "row", gap: 16 }}>
                <T size="sm" tone="muted" style={{ flex: 1 }}>
                  {t("free")}: {r.free}
                </T>
                <T size="sm" tone="primary" style={{ flex: 1 }}>
                  {t("proName")}: {r.pro}
                </T>
              </View>
            )}
          </View>
        ))}
      </View>
    </Page>
  );
}
