"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field, FieldFrame, inputClass, Notice, SubmitButton, useFields } from "@/components/account/fields";
import { Link } from "@/i18n/navigation";
import { useAccount } from "@/lib/account";
import { createList, MAX_DAYS, useLists, type List, type ListItem } from "@/lib/lists";

/** What went wrong with a plan or collection, and the way on. */
export function ListError({ error }: { error: string }) {
  const t = useTranslations();
  const { limits } = useLists();
  const count = error === "collection_limit" ? limits.collections : error === "trip_limit" ? limits.trips : limits.days;
  return (
    <Notice tone="error">
      {t(`lists.errors.${error}`, { count })}
      {error.endsWith("_limit") && (
        <Link href="/pro" className="link ms-2 font-medium">
          {t("home.proCta")}
        </Link>
      )}
    </Notice>
  );
}

export interface ListValues {
  name: string;
  start_date: string | null;
  days: number;
}

/** Name, and for a plan its dates. Used for making a list and for changing one. */
export function ListForm({ kind, initial, submit, error, busy, onSubmit }: { kind: List["kind"]; initial?: ListValues; submit: string; error?: string | null; busy?: boolean; onSubmit(values: ListValues): void }) {
  const t = useTranslations("lists");
  const { limits } = useLists();
  const pro = useAccount()?.pro;
  const form = useFields({ "list-name": initial?.name ?? "", "list-start": initial?.start_date ?? "", "list-days": String(initial?.days ?? Math.min(3, limits.days)) }, { "list-name": (v) => (v.trim() ? null : t("errors.name_required")) });
  const most = pro ? MAX_DAYS : Math.max(limits.days, initial?.days ?? 1);
  const days = Math.min(Number(form.values["list-days"]), most);
  return (
    <form
      noValidate
      className="mt-5 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && form.valid()) onSubmit({ name: form.values["list-name"].trim(), start_date: form.values["list-start"] || null, days });
      }}
    >
      {error && <ListError error={error} />}
      <Field label={t("name")} hint={initial ? undefined : t(kind === "trip" ? "planHint" : "collectionHint")} maxLength={80} autoComplete="off" {...form.bind("list-name")} />
      {kind === "trip" && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field type="date" label={t("start")} {...form.bind("list-start")} />
          <FieldFrame id="list-days" label={t("length")} hint={pro ? undefined : t("daysPro", { count: MAX_DAYS })}>
            <select id="list-days" className={`select ${inputClass}`} value={days} onChange={(e) => form.set("list-days", e.target.value)}>
              {Array.from({ length: most }, (_, i) => (
                <option key={i} value={i + 1}>
                  {t("days", { count: i + 1 })}
                </option>
              ))}
            </select>
          </FieldFrame>
        </div>
      )}
      <SubmitButton busy={Boolean(busy)}>{submit}</SubmitButton>
    </form>
  );
}

/** Makes a plan or collection, with places in it when some were chosen. */
export function NewList({ kind, items = [], onCreated }: { kind: List["kind"]; items?: ListItem[]; onCreated(list: List): void }) {
  const t = useTranslations("lists");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ListForm
      kind={kind}
      submit={t(kind === "trip" ? "createPlan" : "createCollection")}
      busy={busy}
      error={error}
      onSubmit={async (values) => {
        setBusy(true);
        setError(null);
        const answer = await createList({ kind, items, ...values });
        setBusy(false);
        if ("error" in answer) setError(answer.error);
        else onCreated(answer.list);
      }}
    />
  );
}
