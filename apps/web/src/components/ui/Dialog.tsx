"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

/**
 * A window over the page. Escape, the cross and a click outside close it.
 * wide: for photos. keep: there is unsaved work in it, so only the cross and its own buttons close it.
 */
export function Dialog({ title, onClose, wide, keep, children }: { title: string; onClose(): void; wide?: boolean; keep?: boolean; children: ReactNode }) {
  const t = useTranslations("lists");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="modal" aria-label={title} onClose={onClose} onCancel={(e) => keep && e.target === e.currentTarget && e.preventDefault()}>
      <div className={`modal-box ${wide ? "max-w-3xl" : "max-w-lg"} border border-base-300 bg-base-200 p-6 text-start`}>
        <div className="flex items-start gap-4">
          <h2 className="flex-1 text-xl font-medium break-words">{title}</h2>
          <button className="btn btn-ghost btn-circle -me-2 -mt-2 size-11" aria-label={t("close")} onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button aria-label={t("close")} tabIndex={-1} disabled={keep} />
      </form>
    </dialog>
  );
}
