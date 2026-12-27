"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { useAccount } from "@/lib/account";
import { authError, localePrefix } from "@/lib/auth";
import { supabase } from "@/lib/supabase/browser";
import { forgetAccountData } from "@/lib/sync";
import { removeAllPhotos } from "@/lib/visits";
import { useReady } from "@/lib/use-ready";
import { Notice, PasswordField, SubmitButton, useFields } from "./fields";

/** Deletes the account with everything in it. The password is asked again, so an open computer is not enough. */
export function DeleteAccount() {
  const t = useTranslations("account");
  const tl = useTranslations("lists");
  const account = useAccount();
  const ready = useReady();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useFields({ "delete-password": "" }, { "delete-password": (v) => (v ? null : t("errors.passwordRequired")) });

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const client = await supabase();
      const signedIn = await client.auth.signInWithPassword({ email: account!.email, password: form.values["delete-password"] });
      if (signedIn.error) throw signedIn.error;
      const { error } = await client.rpc("delete_my_account");
      if (error) {
        const known = (["staff_account", "active_subscription"] as const).find((k) => error.message.includes(k));
        throw known ? { known } : error;
      }
      // Photos are files of their own. The session still works for the few seconds this takes.
      if (account!.avatar) await client.storage.from("avatars").remove([`${account!.id}/avatar`]).catch(() => {});
      await removeAllPhotos(client, account!.id).catch(() => {});
      forgetAccountData();
      await client.auth.signOut({ scope: "local" }).catch(() => {});
      location.assign(localePrefix(location.pathname) || "/");
    } catch (e) {
      setError((e as { known?: string }).known ?? authError(e as Error));
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 max-w-md">
      <p className="leading-relaxed text-muted">{t("deleteBody")}</p>
      <button className="btn mt-5 h-12 border-error/60 bg-transparent px-6 text-base font-normal text-error" disabled={!ready || !account} onClick={() => setOpen(true)}>
        {t("deleteAccount")}
      </button>
      {open && (
        <Dialog title={t("deleteTitle")} onClose={() => setOpen(false)}>
          <form
            noValidate
            className="mt-4 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && form.valid()) void remove();
            }}
          >
            <p className="leading-relaxed text-muted">{t("deleteBody")}</p>
            {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
            <PasswordField label={t("deletePassword")} autoComplete="current-password" {...form.bind("delete-password")} />
            <div className="flex flex-wrap gap-3">
              <SubmitButton busy={busy} className="border-error! bg-error! text-error-content!">
                {t("deleteAccount")}
              </SubmitButton>
              <button type="button" className="btn h-12 border-base-300 bg-transparent px-6 text-base font-normal" onClick={() => setOpen(false)}>
                {tl("cancel")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
