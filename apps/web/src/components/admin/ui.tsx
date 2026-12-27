"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";
import { Notice } from "@/components/account/fields";
import { Dialog } from "@/components/ui/Dialog";
import { Link } from "@/i18n/navigation";
import { importPlaces, type Result } from "@/lib/admin-actions";
import { useReady } from "@/lib/use-ready";

/** Runs one action at a time and keeps its outcome for the message next to the button. */
export function useAction() {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const run = <T,>(action: () => Promise<Result<T>>, then?: (data: T) => void) => {
    if (busy) return;
    setError(null);
    setDone(false);
    start(async () => {
      const result = await action().catch((): Result<T> => ({ ok: false, error: "unknown" }));
      if (!result.ok) return setError(result.error);
      setDone(true);
      then?.(result.data);
    });
  };
  return { busy, error, setError, done, run };
}

export function ActionNotice({ error, done, children }: { error: string | null; done?: boolean; children?: ReactNode }) {
  const t = useTranslations("admin");
  if (error) return <Notice tone="error">{t(`errors.${error}`)}</Notice>;
  return done ? <Notice tone="ok">{children ?? t("saved")}</Notice> : null;
}

/** Asks before something is deleted. The button repeats what will happen. */
export function DeleteButton({ label, title, body, onDelete, onDone }: { label: string; title: string; body?: string; onDelete(): Promise<Result>; onDone?(): void }) {
  const t = useTranslations("admin");
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <>
      <button type="button" className="btn h-11 border-error/60 bg-transparent font-normal text-error" onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          {body && <p className="mt-3 leading-relaxed text-muted">{body}</p>}
          <div className="mt-4">
            <ActionNotice error={error} />
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className="btn btn-error h-11 font-medium" disabled={busy} onClick={() => run(onDelete, () => (setOpen(false), onDone?.()))}>
              {label}
            </button>
            <button type="button" className="btn h-11 border-base-300 bg-transparent font-normal" onClick={() => setOpen(false)}>
              {t("cancel")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function ImportPlaces({ count }: { count: number }) {
  const t = useTranslations("admin");
  const { busy, error, run } = useAction();
  const ready = useReady();
  const [added, setAdded] = useState<number | null>(null);
  return (
    <section className="rounded-box border border-primary/40 p-6">
      <h2 className="text-xl font-medium">{t("import.title")}</h2>
      <p className="mt-2 max-w-prose leading-relaxed text-muted">{t("import.body", { count })}</p>
      <div className="mt-4 space-y-4">
        <ActionNotice error={error} done={added !== null}>
          {t("import.done", { count: added ?? 0 })}
        </ActionNotice>
        <button className="btn btn-primary h-11 font-medium" disabled={busy || !ready} onClick={() => run(importPlaces, setAdded)}>
          {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
          {t("import.button", { count })}
        </button>
      </div>
    </section>
  );
}

/** In the time zone of the person who reads it. */
export function LocalTime({ date }: { date: string }) {
  const locale = useLocale();
  return (
    <time dateTime={date} suppressHydrationWarning>
      {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(date))}
    </time>
  );
}

/** param: the name of the page number in the address, when a page has more than one list */
export function Pager({ offset, size, total, href, param = "page" }: { offset: number; size: number; total: number; param?: string; href: { pathname: string; query: Record<string, string> } }) {
  const t = useTranslations("admin");
  if (total <= size) return null;
  const page = offset / size + 1;
  const link = (to: number, label: string, enabled: boolean) =>
    enabled ? (
      <Link href={{ ...href, query: { ...href.query, [param]: String(to) } }} className="btn h-11 border-base-300 bg-transparent font-normal">
        {label}
      </Link>
    ) : null;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      {link(page - 1, t("previous"), page > 1)}
      {link(page + 1, t("next"), offset + size < total)}
      <p className="text-sm text-muted tabular-nums">{t("range", { from: offset + 1, to: Math.min(offset + size, total), total })}</p>
    </div>
  );
}
