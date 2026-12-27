import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { launchImageLibraryAsync } from "expo-image-picker";
import { useState } from "react";
import { View } from "react-native";
import { authError } from "@worldlens/shared/auth";
import { Avatar } from "@/components/Avatar";
import { LoadFailed, LoginLinks } from "@/components/lists";
import { Page } from "@/components/Page";
import { SelectField } from "@/components/SelectField";
import { Button, Field, Notice, Skeleton, T } from "@/components/ui";
import { refreshAccount, useAccount, type Account } from "@/lib/account";
import { useCountryOptions } from "@/lib/catalogue";
import { readBytes } from "@/lib/files";
import { useForm } from "@/lib/form";
import { useTranslations } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useLoaded } from "@/lib/use-loaded";

const SIDE = 256;

function Photo({ account }: { account: Account }) {
  const t = useTranslations("account");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"photoType" | "photoUpload" | null>(null);

  async function change(work: (path: string) => Promise<string | null>) {
    setBusy(true);
    setError(null);
    try {
      const avatar_path = await work(`${account.id}/avatar`);
      const { error } = await (await supabase()).from("profiles").update({ avatar_path, updated_at: new Date().toISOString() }).eq("id", account.id);
      if (error) throw error;
      await refreshAccount();
    } catch (e) {
      setError((e as Error).message === "photoType" ? "photoType" : "photoUpload");
    }
    setBusy(false);
  }
  async function choose() {
    const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1 }).catch(() => null);
    const photo = picked?.assets?.[0];
    if (!photo) return;
    await change(async (path) => {
      // Drawn again as a small square, which also removes hidden data such as the position where it was taken.
      const side = Math.min(photo.width, photo.height);
      const small = await ImageManipulator.manipulate(photo.uri)
        .crop({ originX: (photo.width - side) / 2, originY: (photo.height - side) / 2, width: side, height: side })
        .resize({ width: SIDE, height: SIDE })
        .renderAsync()
        .then((image) => image.saveAsync({ format: SaveFormat.PNG }))
        .catch(() => {
          throw new Error("photoType");
        });
      const { error } = await (await supabase()).storage.from("avatars").upload(path, await readBytes(small.uri), { contentType: "image/png", upsert: true, cacheControl: "31536000" });
      if (error) throw error;
      // The address stays the same, so a new number makes every device load the new photo.
      return `${path}?v=${Date.now()}`;
    });
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
        <Avatar account={account} size={84} />
        <Button kind="outline" title={t(account.avatar ? "changePhoto" : "choosePhoto")} busy={busy} onPress={choose} />
        {account.avatar && (
          <Button
            kind="plain"
            title={t("removePhoto")}
            disabled={busy}
            onPress={() =>
              change(async (path) => {
                const { error } = await (await supabase()).storage.from("avatars").remove([path]);
                if (error) throw error;
                return null;
              })
            }
          />
        )}
      </View>
      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
    </View>
  );
}

function Form({ id, initial }: { id: string; initial: { name: string; country: string } }) {
  const t = useTranslations("account");
  const countries = useCountryOptions();
  const [state, setState] = useState<"idle" | "busy" | "saved" | { error: string }>("idle");
  const form = useForm(initial, { name: (v) => (v.trim() ? null : t("errors.nameRequired")) });
  const save = async () => {
    if (!form.valid()) return;
    setState("busy");
    const { name, country } = form.values;
    try {
      const { error } = await (await supabase()).from("profiles").update({ display_name: name.trim(), country_id: country || null, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      setState("saved");
      void refreshAccount();
    } catch (e) {
      setState({ error: authError(e as Error) });
    }
  };
  return (
    <>
      <Field label={t("name")} autoComplete="name" maxLength={80} {...form.bind("name")} />
      <SelectField label={t("country")} value={form.values.country} options={countries} onChange={(v) => form.set("country", v)} />
      {state === "saved" && <Notice tone="good">{t("saved")}</Notice>}
      {typeof state === "object" && <Notice tone="error">{t(`errors.${state.error}` as "errors.unknown")}</Notice>}
      <Button title={t("saveChanges")} busy={state === "busy"} onPress={save} />
    </>
  );
}

export default function ProfileScreen() {
  const t = useTranslations();
  const account = useAccount();
  const id = account?.id;
  const [attempt, setAttempt] = useState(0);
  const { data, failed } = useLoaded(id ? `${id}#${attempt}` : null, async () => {
    const { data, error } = await (await supabase()).from("profiles").select("display_name,country_id").eq("id", id!).single();
    if (error) throw error;
    return { name: (data.display_name as string | null) ?? "", country: (data.country_id as string | null) ?? "" };
  });
  return (
    <Page gap={22}>
      {account === null ? (
        <>
          <T>{t("account.loginIntro")}</T>
          <LoginLinks />
        </>
      ) : failed ? (
        <LoadFailed words={t("app.failed")} onRetry={() => setAttempt(attempt + 1)} />
      ) : account && data ? (
        <>
          <Photo account={account} />
          <Form key={account.id} id={account.id} initial={data} />
        </>
      ) : (
        <Skeleton style={{ height: 240, borderRadius: 16 }} />
      )}
    </Page>
  );
}
