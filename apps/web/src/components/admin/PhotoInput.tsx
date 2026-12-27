"use client";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { uploadPhoto, type Uploaded } from "@/lib/upload";
import { useReady } from "@/lib/use-ready";

/** A preview with a button that uploads another photo. */
export function PhotoInput({ id, label, value, error, onBusy, onUpload, onError }: { id: string; label: string; value: string | null; error?: string | null; onBusy(busy: boolean): void; onUpload(photo: Uploaded): void; onError(key: string | null): void }) {
  const t = useTranslations("admin");
  const ready = useReady();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <p className="mb-1.5 text-sm">{label}</p>
      <div className="flex flex-wrap items-center gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- a preview of the file on its CDN */}
        {value && <img src={value} alt="" className="aspect-4/3 w-56 rounded-box bg-base-300 object-cover" />}
        <button type="button" id={id} className="btn h-12 border-base-300 bg-transparent font-normal" aria-describedby={`${id}-note`} disabled={busy || !ready} onClick={() => input.current?.click()}>
          {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
          {busy ? t("places.uploading") : value ? t("places.changePhoto") : t("places.choosePhoto")}
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        aria-label={label}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          onBusy(true);
          onError(null);
          try {
            onUpload(await uploadPhoto(file));
          } catch (e) {
            onError((e as Error).message);
          }
          setBusy(false);
          onBusy(false);
        }}
      />
      <p id={`${id}-note`} className={`mt-2 text-sm ${error ? "text-error" : "text-muted"}`} role={error ? "alert" : undefined}>
        {error ? t(`errors.${error}`) : t("places.photoHint")}
      </p>
    </div>
  );
}
