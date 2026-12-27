import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { authError, PASSWORD_MIN } from "@worldlens/shared/auth";
import { removeAllPhotos } from "@worldlens/shared/visits";
import { LoginLinks } from "@/components/lists";
import { Page } from "@/components/Page";
import { PasswordField } from "@/components/PasswordField";
import { Sheet } from "@/components/Sheet";
import { Button, H, Notice, Skeleton, T } from "@/components/ui";
import { forgetAccount, signOut, useAccount, type Account } from "@/lib/account";
import { useForm } from "@/lib/form";
import { useTranslations } from "@/lib/i18n";
import { turnOffPush } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { useRequest } from "@/lib/use-request";

function NewPassword() {
  const t = useTranslations("account");
  const { busy, error, run } = useRequest();
  const [saved, setSaved] = useState(false);
  const form = useForm({ password: "" }, { password: (v) => (v.length >= PASSWORD_MIN ? null : t("errors.passwordShort", { count: PASSWORD_MIN })) });
  const save = async () => {
    setSaved(false);
    if (!form.valid() || !(await run(async () => (await supabase()).auth.updateUser({ password: form.values.password })))) return;
    form.set("password", "");
    setSaved(true);
  };
  return (
    <View style={{ gap: 14 }}>
      {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown")}</Notice>}
      {saved && <Notice tone="good">{t("passwordSaved")}</Notice>}
      <PasswordField label={t("newPassword")} hint={t("passwordHint", { count: PASSWORD_MIN })} autoComplete="new-password" textContentType="newPassword" {...form.bind("password")} />
      <Button title={t("savePassword")} busy={busy} onPress={save} style={{ alignSelf: "flex-start" }} />
    </View>
  );
}

/** Deletes the account with everything in it. The password is asked again, so an open phone is not enough. */
function DeleteAccount({ account }: { account: Account }) {
  const t = useTranslations("account");
  const tl = useTranslations("lists");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm({ password: "" }, { password: (v) => (v ? null : t("errors.passwordRequired")) });

  async function remove() {
    if (!form.valid()) return;
    setBusy(true);
    setError(null);
    try {
      const client = await supabase();
      const signedIn = await client.auth.signInWithPassword({ email: account.email, password: form.values.password });
      if (signedIn.error) throw signedIn.error;
      const { error } = await client.rpc("delete_my_account");
      if (error) {
        const known = (["staff_account", "active_subscription"] as const).find((k) => error.message.includes(k));
        throw known ? { known } : error;
      }
      // Photos are files of their own. The session still works for the few seconds this takes.
      if (account.avatar) await client.storage.from("avatars").remove([`${account.id}/avatar`]).catch(() => {});
      await removeAllPhotos(client, account.id).catch(() => {});
      await turnOffPush().catch(() => {});
      await forgetAccount();
      router.replace("/account");
    } catch (e) {
      setError((e as { known?: string }).known ?? authError(e as Error));
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <H>{t("deleteTitle")}</H>
      <T tone="muted">{t("deleteBody")}</T>
      <Button kind="danger" title={t("deleteAccount")} onPress={() => setOpen(true)} style={{ alignSelf: "flex-start" }} />
      {open && (
        <Sheet title={t("deleteTitle")} onClose={() => setOpen(false)}>
          <T tone="muted">{t("deleteBody")}</T>
          {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown")}</Notice>}
          <PasswordField label={t("deletePassword")} autoComplete="current-password" textContentType="password" {...form.bind("password")} />
          <Button kind="danger" title={t("deleteAccount")} busy={busy} onPress={remove} />
          <Button kind="outline" title={tl("cancel")} onPress={() => setOpen(false)} />
        </Sheet>
      )}
    </View>
  );
}

export default function SecurityScreen() {
  const t = useTranslations("account");
  const account = useAccount();
  const [error, setError] = useState<string | null>(null);
  const leaveAll = async () => {
    setError(null);
    try {
      await turnOffPush().catch(() => {});
      await signOut(true);
      router.replace("/account");
    } catch (e) {
      setError(authError(e as Error));
    }
  };
  return (
    <Page gap={36}>
      {account === null ? (
        <View style={{ gap: 14 }}>
          <T>{t("loginIntro")}</T>
          <LoginLinks />
        </View>
      ) : !account ? (
        <Skeleton style={{ height: 200, borderRadius: 16 }} />
      ) : (
        <>
          <NewPassword />
          <View style={{ gap: 12 }}>
            {error && <Notice tone="error">{t(`errors.${error}` as "errors.unknown")}</Notice>}
            <Button kind="outline" title={t("signOutAll")} onPress={leaveAll} style={{ alignSelf: "flex-start" }} />
          </View>
          <DeleteAccount account={account} />
        </>
      )}
    </Page>
  );
}
