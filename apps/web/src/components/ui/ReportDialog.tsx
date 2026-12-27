"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Notice } from "@/components/account/fields";
import { CATEGORIES_OF, sendReport, type ReportType } from "@/lib/community";
import { Dialog } from "./Dialog";

/** Tells the moderators about a review, a place or a shared list. */
export function ReportDialog({ type, target, name = "", onClose }: { type: ReportType; target: string; name?: string; onClose(): void }) {
  const t = useTranslations("report");
  const tl = useTranslations("lists");
  const [category, setCategory] = useState<string>("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog title={t(`titles.${type}`, { name })} onClose={onClose}>
      {state === "sent" ? (
        <div className="mt-4">
          <Notice tone="ok">{t("sent")}</Notice>
        </div>
      ) : (
        <form
          noValidate
          className="mt-4 space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (state === "busy") return;
            if (!category) return setError("choose");
            setState("busy");
            setError(null);
            const failed = await sendReport(type, target, category, note);
            setError(failed);
            setState(failed ? "idle" : "sent");
          }}
        >
          {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
          <fieldset>
            <legend className="text-sm">{t("what")}</legend>
            <div className="mt-1">
              {CATEGORIES_OF[type].map((c) => (
                <label key={c} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="radio" name="category" className="radio radio-primary radio-sm" checked={category === c} onChange={() => (setCategory(c), setError(null))} />
                  {t(`categories.${c}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="report-note" className="mb-1.5 block text-sm">
              {t("note")}
            </label>
            <textarea id="report-note" rows={3} maxLength={1000} className="textarea w-full rounded-box border-base-300 bg-base-100 text-base focus:outline-primary" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-3">
            <button className="btn btn-primary h-11 font-medium" aria-disabled={state === "busy"}>
              {state === "busy" && <span className="loading loading-spinner loading-sm" aria-hidden />}
              {t("send")}
            </button>
            <button type="button" className="btn h-11 border-base-300 bg-transparent font-normal" onClick={onClose}>
              {tl("cancel")}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
