import Constants from "expo-constants";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { authError, isUsernameEmail } from "@worldlens/shared/auth";
import { Avatar } from "@/components/Avatar";
import { Logo } from "@/components/icons";
import { LoginLinks } from "@/components/lists";
import { Page } from "@/components/Page";
import { Group, H, Line, Notice, Row, Skeleton, T } from "@/components/ui";
import { isStaff, signOut, useAccount } from "@/lib/account";
import { SITE } from "@/lib/config";
import { useLocale, useTranslations } from "@/lib/i18n";
import { openLink } from "@/lib/links";
import { turnOffPush } from "@/lib/push";

export default function AccountScreen() {
  const t = useTranslations();
  const locale = useLocale();
  const account = useAccount();
  const [error, setError] = useState<string | null>(null);
  const site = locale === "en" ? SITE : `${SITE}/${locale}`;

  const leave = async () => {
    setError(null);
    try {
      await turnOffPush().catch(() => {});
      await signOut();
    } catch (e) {
      setError(authError(e as Error));
    }
  };
  return (
    <Page tab gap={22}>
      {account ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Avatar account={account} size={68} />
          <View style={{ flex: 1 }}>
            <H size="xl">{account.name}</H>
            <T size="sm" tone="muted">
              {isUsernameEmail(account.email) ? account.email.split("@")[0] : account.email}
            </T>
            {account.pro && (
              <T size="sm" tone="good">
                {t("pro.active")}
              </T>
            )}
          </View>
        </View>
      ) : account === undefined ? (
        <Skeleton style={{ height: 68 }} />
      ) : (
        <View style={{ gap: 14 }}>
          <Logo size={44} />
          <H size="title">{t("account.title")}</H>
          <T tone="muted">{t("account.registerIntro")}</T>
          <LoginLinks />
        </View>
      )}
      {error && <Notice tone="error">{t(`account.errors.${error}` as "account.errors.unknown")}</Notice>}
      {account && (
        <Group>
          <Row icon="bell" title={t("news.title")} badge={account.unread} onPress={() => router.push("/notifications")} />
          <Line />
          <Row icon="person" title={t("app.editProfile")} onPress={() => router.push("/profile")} />
          <Line />
          <Row icon="lock" title={t("account.security")} onPress={() => router.push("/security")} />
        </Group>
      )}
      <Group>
        <Row icon="star" title={t("pro.title")} onPress={() => router.push("/pro")} />
        <Line />
        <Row icon="settings" title={t("app.settings")} onPress={() => router.push("/settings")} />
        <Line />
        <Row icon="panorama" title={t("panorama.title")} onPress={() => router.push("/panorama")} />
      </Group>
      <Group>
        {account && isStaff(account) && (
          <>
            <Row icon="layers" title={t("nav.admin")} detail={t("app.website")} onPress={() => openLink(`${site}/super-admin`)} />
            <Line />
          </>
        )}
        <Row icon="globe" title={t("app.website")} onPress={() => openLink(site)} />
        <Line />
        <Row icon="map" title={t("app.about")} detail={t("app.version", { number: Constants.expoConfig?.version ?? "" })} onPress={() => router.push("/about")} />
      </Group>
      {account && (
        <Group>
          <Row icon="close" danger title={t("account.signOut")} onPress={leave} />
        </Group>
      )}
    </Page>
  );
}
