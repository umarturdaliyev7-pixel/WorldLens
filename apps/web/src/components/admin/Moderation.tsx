"use client";
import { useTranslations } from "next-intl";
import { closeReport, hideReview } from "@/lib/admin-actions";
import { ActionNotice, useAction } from "./ui";

const plain = "btn h-11 border-base-300 bg-transparent font-normal";

export function HideReview({ id, hidden }: { id: string; hidden: boolean }) {
  const t = useTranslations("admin");
  const { busy, error, run } = useAction();
  return (
    <>
      <button className={hidden ? plain : "btn h-11 border-error/60 bg-transparent font-normal text-error"} disabled={busy} onClick={() => run(() => hideReview(id, !hidden))}>
        {hidden ? t("reviews.restore") : t("reviews.hide")}
      </button>
      <ActionNotice error={error} />
    </>
  );
}

export function CloseReport({ type, target }: { type: "review" | "destination" | "list"; target: string }) {
  const t = useTranslations("admin");
  const { busy, error, run } = useAction();
  const act = (action: "remove" | "fixed" | "keep", className: string) => (
    <button className={className} disabled={busy} onClick={() => run(() => closeReport(type, target, action))}>
      {t(action === "remove" ? `reports.remove.${type as "review"}` : `reports.${action}`)}
    </button>
  );
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      {type === "destination" ? act("fixed", "btn btn-primary h-11 font-medium") : act("remove", "btn h-11 border-error/60 bg-transparent font-normal text-error")}
      {act("keep", plain)}
      <ActionNotice error={error} />
    </div>
  );
}
