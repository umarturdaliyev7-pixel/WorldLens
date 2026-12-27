import { useState } from "react";
import { Linking, View } from "react-native";
import { isRtl, LOCALE_NAMES, LOCALES, type Locale } from "@worldlens/shared/locales";
import { CURRENCIES } from "@worldlens/shared/store";
import { Page } from "@/components/Page";
import { SelectField } from "@/components/SelectField";
import { Button, Choices, H, Notice, T } from "@/components/ui";
import { useAccount } from "@/lib/account";
import { useFormat } from "@/lib/format";
import { useLocale, useTranslations } from "@/lib/i18n";
import { chosenLocale, currency, look, useStore, type Look } from "@/lib/keep";
import { supabase } from "@/lib/supabase";
import { canPush, pushToken, turnOffPush, turnOnPush } from "@/lib/push";

const LOOKS: Look[] = ["system", "dark", "light"];

function Push() {
  const t = useTranslations();
  const token = useStore(pushToken);
  const [state, setState] = useState<"idle" | "busy" | "blocked" | "failed">("idle");
  const change = async () => {
    setState("busy");
    if (token) await turnOffPush().catch(() => {});
    const answer = token ? "on" : await turnOnPush(t("news.title"));
    setState(answer === "on" ? "idle" : answer);
  };
  return (
    <View style={{ gap: 10 }}>
      <H size="md">{t("app.push")}</H>
      <T size="sm" tone="muted">
        {t("app.pushBody")}
      </T>
      {(state === "blocked" || state === "failed") && <Notice tone="error">{t(state === "blocked" ? "app.pushBlocked" : "app.pushFailed")}</Notice>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {state === "blocked" ? <Button title={t("app.pushSettings")} onPress={() => Linking.openSettings()} /> : <Button kind="outline" icon="bell" title={t(token ? "app.pushOff" : "app.pushOn")} busy={state === "busy"} onPress={change} />}
      </View>
    </View>
  );
}

export default function SettingsScreen() {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormat();
  const account = useAccount();
  /** Notifications and emails are written in the language of the profile, so it follows. */
  const speak = async (next: Locale) => {
    const told = account && supabase().then((client) => client.from("profiles").update({ locale: next }).eq("id", account.id));
    // The app starts anew when the direction of reading changes, but waits a moment for the server first.
    if (told && isRtl(next) !== isRtl(locale)) await Promise.race([told.catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
    else told?.catch(() => {});
    chosenLocale.set(() => next);
  };
  return (
    <Page gap={26}>
      <SelectField label={t("nav.language")} value={locale} options={LOCALES.map((value) => ({ value, title: LOCALE_NAMES[value] }))} onChange={speak} />
      <SelectField label={t("nav.currency")} value={useStore(currency)} options={CURRENCIES.map((value) => ({ value, title: `${value}  ${format.currency(value)}` }))} onChange={(v) => currency.set(() => v)} />
      <View style={{ gap: 8 }}>
        <T size="sm">{t("app.look")}</T>
        <Choices label={t("app.look")} value={useStore(look)} options={LOOKS.map((value) => ({ value, title: t(`app.looks.${value}`) }))} onChange={(v) => look.set(() => v)} />
      </View>
      {canPush && account && <Push />}
    </Page>
  );
}
