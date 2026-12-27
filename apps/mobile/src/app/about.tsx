import Constants from "expo-constants";
import { View } from "react-native";
import { Logo } from "@/components/icons";
import { Page } from "@/components/Page";
import { Button, H, T } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { openLink, openPage } from "@/lib/links";
import { useColors } from "@/lib/theme";

const SOURCES = [
  ["NASA GIBS: Blue Marble, Earth at Night 2012", "https://earthdata.nasa.gov/gibs"],
  ["Sentinel-2 cloudless 2016 by EOX (CC BY 4.0, contains modified Copernicus Sentinel data 2016 & 2017)", "https://s2maps.eu"],
  ["Mapillary (CC BY-SA 4.0)", "https://www.mapillary.com"],
  ["Panoramax", "https://panoramax.fr"],
  ["Wikimedia Commons", "https://commons.wikimedia.org"],
  ["Wikipedia (CC BY-SA 4.0)", "https://www.wikipedia.org"],
  ["Wikidata (CC0)", "https://www.wikidata.org"],
  ["Natural Earth", "https://www.naturalearthdata.com"],
  ["mledoze/countries (ODbL)", "https://github.com/mledoze/countries"],
  ["Exchange Rate API", "https://www.exchangerate-api.com"],
] as const;

export default function AboutScreen() {
  const t = useTranslations();
  const locale = useLocale();
  const c = useColors();
  return (
    <Page gap={24}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Logo size={48} />
        <View>
          <H size="xl">WorldLens</H>
          <T size="sm" tone="muted">
            {t("app.version", { number: Constants.expoConfig?.version ?? "" })}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {(["privacy", "terms"] as const).map((page) => (
          <Button key={page} kind="outline" title={t(`footer.${page}`)} onPress={() => openPage(page, locale)} />
        ))}
      </View>
      <View>
        <H>{t("footer.sources")}</H>
        {SOURCES.map(([name, url]) => (
          <T key={url} accessibilityRole="link" onPress={() => openLink(url)} style={{ borderBottomWidth: 1, borderColor: c.line, paddingVertical: 14 }}>
            {name}
          </T>
        ))}
      </View>
      <T size="sm" tone="muted">
        {t("footer.borders")}
      </T>
    </Page>
  );
}
