"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Field, FieldFrame, Notice, SubmitButton, useFields } from "@/components/account/fields";
import { SearchBox } from "@/components/search/SearchBox";
import { Icon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";
import { useAccount } from "@/lib/account";
import { journalPhoto } from "@/lib/upload";
import { MAX_PHOTOS, saveVisit, spotOf, useVisits, type NewPhoto, type Spot, type Visit, type VisitPhoto } from "@/lib/visits";

/** A photo in the form: already stored, or chosen just now and shown from memory */
type Shot = { key: string; photo: VisitPhoto | NewPhoto; url?: string };

const today = () => new Date().toLocaleDateString("sv"); // YYYY-MM-DD where the person is

/** A place somebody has been to: which one, when, what they remember, and their photos. Nothing is stored before "Save". */
export function VisitForm({ visit, spot: given, onChange, onSaved, onCancel }: { visit?: Visit; spot?: Spot | null; onChange(): void; onSaved(visit: Visit): void; onCancel(): void }) {
  const t = useTranslations("visits");
  const tl = useTranslations("lists");
  const pro = useAccount()?.pro;
  const { links, room } = useVisits();
  const [last] = useState(today);
  const [spot, setSpot] = useState<Spot | null>(visit ?? given ?? null);
  const [shots, setShots] = useState<Shot[]>(() => visit?.photos.map((photo) => ({ key: photo.path, photo })) ?? []);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  const form = useFields(
    { "visit-name": spot?.name ?? "", "visit-date": visit?.visited_on ?? "", "visit-note": visit?.note ?? "" },
    { "visit-name": (v) => (v.trim() ? null : tl("errors.name_required")), "visit-date": (v) => (!v || (v >= "1900-01-01" && v <= last) ? null : t("errors.date")) },
  );

  async function addPhotos(files: File[]) {
    if (!files.length) return;
    onChange();
    setError(null);
    setReading(true);
    const free = MAX_PHOTOS - shots.length;
    if (files.length > free) setError("too_many");
    for (const file of files.slice(0, free))
      try {
        const photo = await journalPhoto(file); // one after the other: large photos need much memory
        const url = URL.createObjectURL(photo.body as Blob);
        urls.current.push(url);
        setShots((all) => [...all, { key: url, photo, url }]);
      } catch {
        setError("photoType");
      }
    setReading(false);
  }

  async function save() {
    if (!spot) {
      setError("place_required");
      return;
    }
    setBusy(true);
    setError(null);
    const answer = await saveVisit({
      id: visit?.id,
      place: spot.place,
      latitude: spot.latitude,
      longitude: spot.longitude,
      name: form.values["visit-name"].trim(),
      visited_on: form.values["visit-date"] || null,
      note: form.values["visit-note"].trim(),
      photos: shots.map((s) => s.photo),
    });
    setBusy(false);
    if ("error" in answer) setError(answer.error);
    else onSaved(answer.visit);
  }

  return (
    <form
      noValidate
      className="mt-5 space-y-5"
      onChange={onChange}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !reading && (spot ? form.valid() : true)) void save();
      }}
    >
      {spot ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-secondary">
            <Icon name="pin" className="size-5 shrink-0" />
            <span className="break-words">{spot.name}</span>
          </p>
          <button type="button" className="btn btn-ghost h-11 font-normal text-primary" onClick={() => setSpot(null)}>
            {t("change")}
          </button>
        </div>
      ) : (
        <SearchBox
          label={t("find")}
          onSelect={(s) => {
            const next = spotOf(s);
            onChange();
            setError(null);
            setSpot(next);
            form.set("visit-name", next.name);
          }}
        />
      )}
      <Field label={tl("name")} maxLength={120} autoComplete="off" dir="auto" {...form.bind("visit-name")} />
      <Field type="date" label={t("date")} max={last} min="1900-01-01" {...form.bind("visit-date")} />
      <FieldFrame id="visit-note" label={t("note")}>
        <textarea id="visit-note" rows={5} maxLength={4000} dir="auto" className="textarea w-full rounded-box border-base-300 bg-base-100 text-base focus:outline-primary" value={form.values["visit-note"]} onChange={(e) => form.set("visit-note", e.target.value)} />
      </FieldFrame>
      <div>
        <h3 className="text-sm">{t("photos")}</h3>
        {shots.length > 0 && (
          <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {shots.map((s, i) => (
              <li key={s.key} className="relative aspect-square overflow-hidden rounded-lg bg-base-300">
                {/* eslint-disable-next-line @next/next/no-img-element -- private photos and photos from memory cannot go through next/image */}
                <img src={s.url ?? ("path" in s.photo ? links[s.photo.path] : undefined)} alt={t("photo", { number: i + 1 })} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={t("removePhoto", { number: i + 1 })}
                  className="btn btn-circle absolute end-1 top-1 size-9 min-h-0 border-0 bg-[#050b1c]/75 text-white"
                  onClick={() => {
                    onChange();
                    setShots((all) => all.filter((x) => x.key !== s.key));
                  }}
                >
                  <Icon name="close" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <input ref={picker} type="file" accept="image/*" multiple hidden data-testid="visit-photos" onChange={(e) => (void addPhotos([...(e.target.files ?? [])]), (e.target.value = ""))} />
        <button type="button" className="btn mt-3 h-11 border-base-300 bg-transparent font-normal" disabled={reading || shots.length >= MAX_PHOTOS} onClick={() => picker.current?.click()}>
          {reading ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Icon name="plus" className="size-4" />}
          {t("addPhotos")}
        </button>
        <p className="mt-2 text-sm text-muted">{t("photosHint", { count: MAX_PHOTOS })}</p>
      </div>
      {error && (
        <Notice tone="error">
          {t(`errors.${error}`, { count: error === "photo_limit" ? room : MAX_PHOTOS })}
          {error === "photo_limit" && !pro && (
            <Link href="/pro" className="link ms-2 font-medium">
              {t("getPro")}
            </Link>
          )}
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        <SubmitButton busy={busy}>{busy ? tl("saving") : t("save")}</SubmitButton>
        <button type="button" className="btn h-12 border-base-300 bg-transparent px-6 text-base font-normal" onClick={onCancel}>
          {tl("cancel")}
        </button>
      </div>
    </form>
  );
}
