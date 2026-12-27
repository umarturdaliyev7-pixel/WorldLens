import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { loginEmail } from "@worldlens/shared/auth";
import { Page } from "@/components/Page";
import { PasswordField } from "@/components/PasswordField";
import { Button, Field, Notice, T } from "@/components/ui";
import { useAccount } from "@/lib/account";
import { useForm } from "@/lib/form";
import { useLocale, useTranslations } from "@/lib/i18n";
import { openPage } from "@/lib/links";
import { supabase } from "@/lib/supabase";
import { useRequest } from "@/lib/use-request";

export default function LoginScreen() {
  const t = useTranslations("account");
  const locale = useLocale();
  const account = useAccount();
  const { busy, error, run } = useRequest();
  const [sent, setSent] = useState(false);
  const form = useForm({ login: "", password: "" }, { login: (v) => (v.trim() ? null : t("errors.loginRequired")), password: (v) => (v ? null : t("errors.passwordRequired")) });

  // Goes back to where the button was pressed as soon as the account is there.
  useEffect(() => {
    if (!account) return;
    if (router.canGoBack()) router.back();
    else router.replace("/account");
  }, [account]);

  const send = () => form.valid() && run(async () => (await supabase()).auth.signInWithPassword({ email: loginEmail(form.values.login), password: form.values.password }));
  return (
    <Page gap={20}>
      <T tone="muted">{t("loginIntro")}</T>
      {sent && <Notice tone="good">{t("confirmed")}</Notice>}
      {error && (
        <View style={{ gap: 6 }}>
          <Notice tone="error">{t(`errors.${error}` as "errors.unknown")}</Notice>
          {error === "notConfirmed" && !sent && <Button kind="plain" title={t("resend")} onPress={async () => setSent((await run(async () => (await supabase()).auth.resend({ type: "signup", email: form.values.login.trim() }))) !== null)} style={{ alignSelf: "flex-start" }} />}
        </View>
      )}
      <Field label={t("login")} autoComplete="username" textContentType="username" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" returnKeyType="next" {...form.bind("login")} />
      <PasswordField label={t("password")} autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={send} {...form.bind("password")} />
      <Button title={t("logIn")} busy={busy || Boolean(account)} onPress={send} />
      {/* The link in that email ends on the website, so the whole way goes through it. */}
      <Button kind="plain" title={t("forgot")} onPress={() => openPage("forgot-password", locale)} style={{ alignSelf: "flex-start" }} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <T tone="muted">{t("noAccount")}</T>
        <Button kind="plain" title={t("create")} onPress={() => router.replace("/register")} />
      </View>
    </Page>
  );
}
