"use client";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { refreshAccount, useAccount, type Account } from "@/lib/account";
import { SUPABASE_URL } from "@/lib/supabase/config";
import { supabase } from "@/lib/supabase/browser";
import { squarePhoto } from "@/lib/upload";
import { useReady } from "@/lib/use-ready";

/** The member's photo, or the first letter of their name. */
export function Avatar({ account, className = "size-7 text-xs" }: { account: Pick<Account, "name" | "avatar">; className?: string }) {
  if (account.avatar)
    // eslint-disable-next-line @next/next/no-img-element -- already 256 pixels wide and on a CDN
    return <img src={`${SUPABASE_URL}/storage/v1/object/public/avatars/${account.avatar}`} alt="" className={`shrink-0 rounded-full bg-base-300 object-cover ${className}`} />;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-secondary font-medium text-secondary-content uppercase ${className}`}>
      {[...account.name][0]}
    </span>
  );
}

/** Lets a member choose, change and remove their photo. */
export function AvatarForm() {
  const t = useTranslations("account");
  const account = useAccount();
  const ready = useReady();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!account) return <div className="skeleton mt-6 size-20 rounded-full" aria-hidden />;

  async function change(work: (path: string) => Promise<string | null>) {
    setBusy(true);
    setError(null);
    try {
      const avatar_path = await work(`${account!.id}/avatar`);
      const { error } = await (await supabase()).from("profiles").update({ avatar_path, updated_at: new Date().toISOString() }).eq("id", account!.id);
      if (error) throw error;
      await refreshAccount();
    } catch (e) {
      setError((e as Error).message === "photoType" ? "photoType" : "photoUpload");
    }
    setBusy(false);
  }

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar account={account} className="size-20 text-3xl" />
        <button className="btn h-11 border-base-300 bg-transparent font-normal" disabled={busy || !ready} onClick={() => input.current?.click()}>
          {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
          {account.avatar ? t("changePhoto") : t("choosePhoto")}
        </button>
        {account.avatar && (
          <button
            className="btn btn-ghost h-11 font-normal"
            disabled={busy}
            onClick={() =>
              change(async (path) => {
                const { error } = await (await supabase()).storage.from("avatars").remove([path]);
                if (error) throw error;
                return null;
              })
            }
          >
            {t("removePhoto")}
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        aria-label={t("choosePhoto")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            void change(async (path) => {
              const photo = await squarePhoto(file);
              const { error } = await (await supabase()).storage.from("avatars").upload(path, photo, { contentType: photo.type, upsert: true, cacheControl: "31536000" });
              if (error) throw error;
              return `${path}?v=${Date.now()}`; // a new address, so nobody keeps seeing the old photo
            });
        }}
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-error">
          {t(`errors.${error}`)}
        </p>
      )}
    </div>
  );
}
