"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { changeList, type List } from "@/lib/lists";

/** Turns the link of a list on and off. */
export function Share({ list, saving, onClose }: { list: List; saving: boolean; onClose(): void }) {
  const t = useTranslations("lists");
  const [copied, setCopied] = useState(false);
  // Without a language in the address, everyone sees it in their own.
  const url = `${location.origin}/shared/${list.slug}`;
  return (
    <Dialog title={t("share")} onClose={onClose}>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className="toggle toggle-primary" checked={list.is_public} onChange={(e) => (setCopied(false), changeList(list.id, (l) => ({ ...l, is_public: e.target.checked })))} />
        {t("shareOn")}
      </label>
      <p className="mt-2 text-sm leading-relaxed text-muted">{t("shareBody")}</p>
      {list.is_public && (
        <div className="mt-5 flex flex-wrap gap-3">
          <input readOnly dir="ltr" aria-label={t("link")} className="input h-11 flex-1 basis-56 border-base-300 bg-base-100" value={url} onFocus={(e) => e.target.select()} />
          <button
            className="btn btn-primary h-11 font-medium"
            disabled={saving}
            onClick={async () => {
              const written = await navigator.clipboard?.writeText(url).then(() => true, () => false);
              // Some browsers keep the clipboard closed; the address is selected instead, ready to be copied by hand.
              if (written) setCopied(true);
              else document.querySelector<HTMLInputElement>("dialog[open] input[readonly]")?.select();
            }}
          >
            {t("copy")}
          </button>
          <p role="status" className="w-full text-sm text-secondary">
            {copied && t("copied")}
          </p>
        </div>
      )}
    </Dialog>
  );
}
