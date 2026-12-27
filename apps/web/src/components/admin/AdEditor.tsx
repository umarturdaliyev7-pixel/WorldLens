"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field, SubmitButton, useFields } from "@/components/account/fields";
import { deleteAd, saveAd } from "@/lib/admin-actions";
import { PhotoInput } from "./PhotoInput";
import { ActionNotice, DeleteButton, useAction } from "./ui";

export interface Ad {
  id: string;
  title: string;
  image_url: string | null;
  target_url: string;
  is_active: boolean;
  ends_at: string | null;
}

export function AdEditor({ ad }: { ad: Ad | null }) {
  const t = useTranslations("admin");
  const { busy, error, done, run } = useAction();
  const id = ad?.id ?? "new";
  const [image, setImage] = useState(ad?.image_url ?? null);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [active, setActive] = useState(ad?.is_active ?? true);
  const title = `${id}-title`, link = `${id}-link`, ends = `${id}-ends`;
  const form = useFields<string>(
    { [title]: ad?.title ?? "", [link]: ad?.target_url ?? "", [ends]: ad?.ends_at?.slice(0, 10) ?? "" },
    { [title]: (v) => (v.trim() ? null : t("errors.nameRequired")), [link]: (v) => (/^https?:\/\/[^\s.]+\.\S+$/.test(v.trim()) ? null : t("errors.web")) },
  );
  const running = ad && ad.is_active && (!ad.ends_at || new Date(ad.ends_at) > new Date());
  return (
    <details className="rounded-box border border-base-300">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5">
        <span className={ad ? "truncate" : "text-primary"}>{ad ? ad.title : t("ads.add")}</span>
        {ad && <span className={`text-sm whitespace-nowrap ${running ? "text-secondary" : "text-muted"}`}>{running ? t("ads.running") : t("ads.stopped")}</span>}
      </summary>
      <form
        noValidate
        className="max-w-xl space-y-6 border-t border-base-300 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          // The advertisement runs to the end of its last day.
          if (form.valid()) run(() => saveAd({ id: ad?.id ?? null, title: form.values[title], target_url: form.values[link].trim(), image_url: image, is_active: active, ends_at: form.values[ends] ? `${form.values[ends]}T23:59:59Z` : null }));
        }}
      >
        <ActionNotice error={error} done={done} />
        <Field label={t("ads.name")} maxLength={120} {...form.bind(title)} />
        <Field label={t("ads.link")} type="url" dir="ltr" placeholder="https://" {...form.bind(link)} />
        <PhotoInput id={`${id}-image`} label={t("places.optional", { label: t("ads.image") })} value={image} error={imageError} onBusy={setUploading} onUpload={(p) => setImage(p.url)} onError={setImageError} />
        <Field label={t("places.optional", { label: t("ads.ends") })} type="date" className="sm:w-56" {...form.bind(ends)} />
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" className="checkbox checkbox-primary checkbox-sm" checked={active} onChange={(e) => setActive(e.target.checked)} />
          {t("ads.active")}
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton busy={busy || uploading}>{t("save")}</SubmitButton>
          {ad && <DeleteButton label={t("ads.delete")} title={t("ads.deleteTitle", { name: ad.title })} onDelete={() => deleteAd(ad.id)} />}
        </div>
      </form>
    </details>
  );
}
