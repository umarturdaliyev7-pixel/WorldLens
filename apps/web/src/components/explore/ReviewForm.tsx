"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Notice } from "@/components/account/fields";
import { Dialog } from "@/components/ui/Dialog";
import { Star } from "@/components/ui/Stars";
import { deleteReview, saveReview, type PlaceReviews } from "@/lib/community";

export function ReviewForm({ place, name, mine, onClose, onSaved }: { place: string; name: string; mine: PlaceReviews["mine"]; onClose(): void; onSaved(): void }) {
  const t = useTranslations("reviews");
  const tr = useTranslations("report");
  const tl = useTranslations("lists");
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [body, setBody] = useState(mine?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<string | null>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const failed = await work();
    setBusy(false);
    if (failed) setError(tr(`errors.${failed}`));
    else onSaved();
  }

  return (
    <Dialog title={name} onClose={onClose}>
      <form
        noValidate
        className="mt-4 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!rating) return setError(t("chooseStars"));
          void run(() => saveReview(place, rating, body));
        }}
      >
        {error && <Notice tone="error">{error}</Notice>}
        <fieldset>
          <legend className="text-sm">{t("rate")}</legend>
          <div className="mt-1 -ms-2 flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={`cursor-pointer rounded-full p-2 has-focus-visible:outline-2 has-focus-visible:outline-primary ${n <= rating ? "text-primary" : "text-muted/40 hover:text-muted"}`}>
                <input type="radio" name="rating" className="sr-only" checked={rating === n} onChange={() => (setRating(n), setError(null))} />
                <span className="sr-only">{t("star", { count: n })}</span>
                <Star className="size-8" />
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="review-text" className="mb-1.5 block text-sm">
            {t("text")}
          </label>
          <textarea id="review-text" rows={5} maxLength={2000} className="textarea w-full rounded-box border-base-300 bg-base-100 text-base focus:outline-primary" value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-primary h-11 font-medium" aria-disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            {t("publish")}
          </button>
          <button type="button" className="btn h-11 border-base-300 bg-transparent font-normal" onClick={onClose}>
            {tl("cancel")}
          </button>
          {mine && (
            <button type="button" className="btn btn-ghost h-11 font-normal text-error" aria-disabled={busy} onClick={() => run(() => deleteReview(mine.id))}>
              {t("delete")}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
