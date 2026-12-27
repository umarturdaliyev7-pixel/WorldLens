"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field, FieldFrame, SubmitButton, useFields } from "@/components/account/fields";
import { inputClass } from "@/components/ui/input-class";
import { Link, useRouter } from "@/i18n/navigation";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/i18n/routing";
import { deletePlace, savePlace } from "@/lib/admin-actions";
import { parseCoordinates } from "@/lib/coordinates";
import { CATEGORIES, OWN_PHOTO } from "@/lib/types";
import type { Uploaded } from "@/lib/upload";
import { PhotoInput } from "./PhotoInput";
import { ActionNotice, DeleteButton, useAction } from "./ui";

export interface EditedPlace {
  id: string;
  slug: string;
  wikidata_id: string | null;
  names: Partial<Record<Locale, string>>;
  descriptions: Partial<Record<Locale, string>>;
  category_id: string;
  country_id: string;
  latitude: number;
  longitude: number;
  is_unesco: boolean;
  is_featured: boolean;
  status: "PUBLISHED" | "DRAFT" | "ARCHIVED";
  destination_images: (Uploaded & { author: string; license: string; source_url: string })[];
}

const MAIN: Locale[] = ["en", "uz"];
const OTHERS = LOCALES.filter((l) => !MAIN.includes(l));
const LICENSES = [OWN_PHOTO, "CC BY 4.0", "CC BY-SA 4.0", "CC0 1.0", "Public domain"];
const isWeb = (v: string) => /^https?:\/\/[^\s.]+\.\S+$/.test(v.trim());

export function PlaceEditor({ place, countries, justAdded }: { place: EditedPlace | null; countries: { id: string; name: string }[]; justAdded: boolean }) {
  const t = useTranslations("admin");
  const tc = useTranslations("categories");
  const router = useRouter();
  const { busy, error, done, run } = useAction();
  const photo = place?.destination_images[0] ?? null;
  const [image, setImage] = useState<Uploaded | null>(photo);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [status, setStatus] = useState(place?.status ?? "PUBLISHED");
  const [unesco, setUnesco] = useState(place?.is_unesco ?? false);
  const [featured, setFeatured] = useState(place?.is_featured ?? !place);

  const texts = Object.fromEntries(LOCALES.flatMap((l) => [[`name-${l}`, place?.names[l] ?? ""], [`about-${l}`, place?.descriptions[l] ?? ""]]));
  const form = useFields<string>(
    {
      ...texts,
      category: place?.category_id ?? "",
      country: place?.country_id.trim() ?? "",
      position: place ? `${place.latitude}, ${place.longitude}` : "",
      author: photo?.author ?? "",
      license: photo?.license ?? OWN_PHOTO,
      source: photo?.source_url ?? "",
    },
    {
      "name-en": (v) => (v.trim() ? null : t("errors.name_required")),
      category: (v) => (v ? null : t("errors.category")),
      country: (v) => (v ? null : t("errors.country")),
      position: (v) => (parseCoordinates(v) ? null : t("errors.position")),
      author: (v): string | null => (!image || v.trim() ? null : t("errors.author_required")),
      source: (v) => (!v.trim() || isWeb(v) ? null : t("errors.web")),
    },
  );
  const v = form.values;
  const at = parseCoordinates(v.position);
  const collect = (kind: "name" | "about") => Object.fromEntries(LOCALES.map((l) => [l, v[`${kind}-${l}`]]));

  function save() {
    if (!form.valid() || !at) return;
    if (status === "PUBLISHED" && !image) {
      setPhotoError("photo_required");
      return document.getElementById("photo")?.focus();
    }
    run(
      () =>
        savePlace({
          id: place?.id ?? null,
          names: collect("name"),
          descriptions: collect("about"),
          category_id: v.category,
          country_id: v.country,
          latitude: at.lat,
          longitude: at.lng,
          is_unesco: unesco,
          is_featured: featured,
          status,
          image: image && { url: image.url, width: image.width, height: image.height, author: v.author, license: v.license, source_url: v.source.trim() },
        }),
      (id) => {
        window.scrollTo({ top: 0 });
        if (!place) router.replace(`/super-admin/places/${id}?saved=1`);
      },
    );
  }

  const language = (l: Locale) => (
    <div key={l} className="space-y-5" lang={l} dir={l === "ar" ? "rtl" : undefined}>
      <Field label={`${t("places.names")}, ${LOCALE_NAMES[l]}`} maxLength={200} {...form.bind(`name-${l}`)} />
      <FieldFrame id={`about-${l}`} label={`${t("places.about")}, ${LOCALE_NAMES[l]}`}>
        <textarea id={`about-${l}`} className={`textarea min-h-28 rounded-box ${inputClass} h-auto!`} maxLength={5000} value={v[`about-${l}`]} onChange={(e) => form.set(`about-${l}`, e.target.value)} />
      </FieldFrame>
    </div>
  );
  const check = (label: string, checked: boolean, set: (v: boolean) => void) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" className="checkbox checkbox-primary checkbox-sm" checked={checked} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );

  return (
    <form
      noValidate
      className="mt-8 max-w-4xl space-y-10 [&>section]:border-t [&>section]:border-base-300 [&>section]:pt-8"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {(error || done || justAdded) && (
        <ActionNotice error={error} done>
          {t("saved")}{" "}
          {place && status === "PUBLISHED" && (
            <Link href={`/explore?place=${place.wikidata_id ?? place.slug}`} className="link">
              {t("places.view")}
            </Link>
          )}
        </ActionNotice>
      )}

      <section className="border-t-0! pt-0!">
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">{MAIN.map(language)}</div>
        <p className="mt-3 text-sm text-muted">{t("places.aboutHint")}</p>
        <details className="mt-6">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-primary">{t("places.otherLanguages")}</summary>
          <p className="mb-5 text-sm text-muted">{t("places.otherHint")}</p>
          <div className="grid gap-x-8 gap-y-8 md:grid-cols-2">{OTHERS.map(language)}</div>
        </details>
      </section>

      <section className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <FieldFrame id="category" label={t("places.category")} error={form.bind("category").error}>
          <Select options={CATEGORIES.map((c) => [c, tc(c)])} {...form.bind("category")} />
        </FieldFrame>
        <FieldFrame id="country" label={t("places.country")} error={form.bind("country").error}>
          <Select options={countries.map((c) => [c.id, c.name])} {...form.bind("country")} />
        </FieldFrame>
        <div>
          <Field label={t("places.coordinates")} hint={t("places.coordinatesHint")} dir="ltr" autoComplete="off" {...form.bind("position")} />
          {at && (
            <Link href={`/explore?at=${at.lat},${at.lng}`} target="_blank" className="link mt-1 inline-block py-2 text-sm text-primary">
              {t("places.check")}
            </Link>
          )}
        </div>
      </section>

      <section className="space-y-6">
        <PhotoInput id="photo" label={t("places.photo")} value={image?.url ?? null} error={photoError} onBusy={setUploading} onUpload={setImage} onError={setPhotoError} />
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          <Field label={t("places.author")} maxLength={200} {...form.bind("author")} />
          <FieldFrame id="license" label={t("places.license")}>
            <Select options={[...new Set([...LICENSES, v.license])].map((l) => [l, l === OWN_PHOTO ? t("places.ownPhoto") : l])} filled {...form.bind("license")} />
          </FieldFrame>
          <Field label={t("places.optional", { label: t("places.source") })} type="url" dir="ltr" placeholder="https://" {...form.bind("source")} />
        </div>
      </section>

      <section className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <fieldset>
          <legend className="mb-2 text-sm">{t("places.status")}</legend>
          {(
            [
              ["PUBLISHED", "publishNow"],
              ["DRAFT", "keepDraft"],
              ["ARCHIVED", "hide"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="radio" name="status" className="radio radio-primary radio-sm" checked={status === value} onChange={() => setStatus(value)} />
              {t(`places.${label}`)}
            </label>
          ))}
        </fieldset>
        <div>
          {check(t("places.featured"), featured, setFeatured)}
          {check(t("places.unesco"), unesco, setUnesco)}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-base-300 pt-8">
        <SubmitButton busy={busy || uploading}>{place ? t("save") : t("places.add")}</SubmitButton>
        {place && (
          <span className="ms-auto">
            <DeleteButton label={t("places.delete")} title={t("places.deleteTitle", { name: place.names.en ?? "" })} body={t("places.deleteBody")} onDelete={() => deletePlace(place.id)} onDone={() => router.replace("/super-admin/places")} />
          </span>
        )}
      </div>
    </form>
  );
}

function Select({ options, filled, error, ...select }: { options: [string, string][]; filled?: boolean; error?: string | null } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`select ${inputClass}`} aria-invalid={Boolean(error)} {...select}>
      {!filled && <option value="" />}
      {options.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}
