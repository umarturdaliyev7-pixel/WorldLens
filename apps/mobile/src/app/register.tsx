import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { isEmail, PASSWORD_MIN } from "@worldlens/shared/auth";
import { Page } from "@/components/Page";
import { PasswordField } from "@/components/PasswordField";
import { SelectField } from "@/components/SelectField";
import { Button, Field, H, Notice, T } from "@/components/ui";
import { useAccount } from "@/lib/account";
import { useCountryOptions } from "@/lib/catalogue";
import { SITE } from "@/lib/config";
import { useForm } from "@/lib/form";
import { useLocale, useTranslations } from "@/lib/i18n";
import { openPage } from "@/lib/links";
import { supabase } from "@/lib/supabase";
import { useRequest } from "@/lib/use-request";

export default function RegisterScreen() {
  const t = useTranslations("account");
  const ta = useTranslations("app");
  const locale = useLocale();
  const account = useAccount();
  const countries = useCountryOptions();
  const { busy, error, run } = useRequest();
  const [sent, setSent] = useState(false);
  const form = useForm(
    { name: "", email: "", password: "", country: "" },
    {
      name: (v) => (v.trim() ? null : t("errors.nameRequired")),
      email: (v) => (isEmail(v) ? null : t("errors.emailInvalid")),
      password: (v) => (v.length >= PASSWORD_MIN ? null : t("errors.passwordShort", { count: PASSWORD_MIN })),
    },
  );
  const email = form.values.email.trim();
  // The link in the email opens the website, which confirms the address and says so.
  const emailRedirectTo = useMemo(() => `${SITE}/auth/callback?next=${encodeURIComponent(`${locale === "en" ? "" : `/${locale}`}/account`)}`, [locale]);

  useEffect(() => {
    if (account) router.replace("/account");
  }, [account]);

  const send = async () => {
    if (!form.valid()) return;
    const { name, password, country } = form.values;
    const data = await run(async () => (await supabase()).auth.signUp({ email, password, options: { emailRedirectTo, data: { display_name: name.trim(), country_id: country || null, locale } } }));
    if (data && !data.session) setSent(true);
  };
  if (sent)
    return (
      <Page gap={18}>
        <H size="xl">{t("sentTitle")}</H>
        <T>{ta("sent", { email })}</T>
        {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown")}</Notice>}
        <Button title={t("logIn")} onPress={() => router.replace("/login")} />
        <Button kind="outline" title={t("resend")} busy={busy} onPress={() => run(async () => (await supabase()).auth.resend({ type: "signup", email, options: { emailRedirectTo } }))} />
      </Page>
    );
  return (
    <Page gap={20}>
      <T tone="muted">{t("registerIntro")}</T>
      {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown")}</Notice>}
      <Field label={t("name")} autoComplete="name" textContentType="name" maxLength={80} returnKeyType="next" {...form.bind("name")} />
      <Field label={t("email")} autoComplete="email" textContentType="emailAddress" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} returnKeyType="next" {...form.bind("email")} />
      <PasswordField label={t("password")} hint={t("passwordHint", { count: PASSWORD_MIN })} autoComplete="new-password" textContentType="newPassword" {...form.bind("password")} />
      <SelectField label={t("country")} value={form.values.country} options={countries} onChange={(v) => form.set("country", v)} />
      <T size="sm" tone="muted">
        {t.rich("agree", {
          terms: (words) => (
            <T key="terms" size="sm" tone="primary" accessibilityRole="link" onPress={() => openPage("terms", locale)}>
              {words}
            </T>
          ),
          privacy: (words) => (
            <T key="privacy" size="sm" tone="primary" accessibilityRole="link" onPress={() => openPage("privacy", locale)}>
              {words}
            </T>
          ),
        })}
      </T>
      <Button title={t("create")} busy={busy} onPress={send} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <T tone="muted">{t("haveAccount")}</T>
        <Button kind="plain" title={t("logIn")} onPress={() => router.replace("/login")} />
      </View>
    </Page>
  );
}
