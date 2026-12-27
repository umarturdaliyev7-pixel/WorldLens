import { setStringAsync } from "expo-clipboard";
import { useState } from "react";
import { Share, Switch, View } from "react-native";
import type { List } from "@worldlens/shared/lists";
import { changeList } from "@/lib/account";
import { SITE } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { Sheet } from "./Sheet";
import { Button, T } from "./ui";

/** Turns the link of a list on and off, and hands it to other apps */
export function ShareSheet({ list, saving, onClose }: { list: List; saving: boolean; onClose(): void }) {
  const t = useTranslations("lists");
  const c = useColors();
  const [copied, setCopied] = useState(false);
  // Without a language in the address, everyone sees it in their own.
  const url = `${SITE}/shared/${list.slug}`;
  return (
    <Sheet title={t("share")} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <T style={{ flex: 1 }}>{t("shareOn")}</T>
        <Switch
          accessibilityLabel={t("shareOn")}
          value={list.is_public}
          trackColor={{ true: c.primary, false: c.line }}
          thumbColor={list.is_public ? c.onPrimary : c.muted}
          onValueChange={(on) => {
            setCopied(false);
            changeList(list.id, (l) => ({ ...l, is_public: on }));
          }}
        />
      </View>
      <T size="sm" tone="muted">
        {t("shareBody")}
      </T>
      {list.is_public && (
        <>
          <T size="sm" selectable accessibilityLabel={`${t("link")}: ${url}`} style={{ borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 14, writingDirection: "ltr" }}>
            {url}
          </T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Button icon="share" title={t("share")} disabled={saving} onPress={() => Share.share({ message: `${list.name}\n${url}` }).catch(() => {})} />
            <Button kind="outline" title={t(copied ? "copied" : "copy")} disabled={saving} onPress={() => setStringAsync(url).then((done) => setCopied(done !== false), () => {})} />
          </View>
        </>
      )}
    </Sheet>
  );
}
