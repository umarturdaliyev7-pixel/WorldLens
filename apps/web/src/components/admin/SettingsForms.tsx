"use client";
import { useTranslations } from "next-intl";
import { Field, FieldFrame, SubmitButton, useFields } from "@/components/account/fields";
import { inputClass } from "@/components/ui/input-class";
import { saveLimits, savePrices } from "@/lib/admin-actions";
import { toMajor, toMinor } from "@/lib/money";
import type { Prices } from "@/lib/settings";
import { CURRENCIES } from "@/lib/store";
import { ActionNotice, useAction } from "./ui";

export function PricesForm({ initial }: { initial: Prices | null }) {
  const t = useTranslations("admin");
  const { busy, error, done, run } = useAction();
  const currency = initial?.currency ?? "USD";
  const shown = (minor?: number) => (minor ? String(toMajor(minor, currency)) : "");
  const price = (v: string): string | null => (toMinor(v, form.values.currency) ? null : t("errors.price"));
  const form = useFields({ month: shown(initial?.month), year: shown(initial?.year), currency }, { month: price, year: price });
  return (
    <form
      noValidate
      className="mt-6 max-w-md space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const { currency, month, year } = form.values;
        if (form.valid()) run(() => savePrices({ currency, month: toMinor(month, currency)!, year: toMinor(year, currency)! }));
      }}
    >
      <ActionNotice error={error} done={done} />
      <FieldFrame id="currency" label={t("pro.currency")}>
        <select id="currency" className={`select ${inputClass}`} value={form.values.currency} onChange={(e) => form.set("currency", e.target.value)}>
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </FieldFrame>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("pro.month")} inputMode="decimal" {...form.bind("month")} />
        <Field label={t("pro.year")} inputMode="decimal" {...form.bind("year")} />
      </div>
      <SubmitButton busy={busy}>{t("save")}</SubmitButton>
    </form>
  );
}

export type Limits = Record<"free_collections" | "free_trips" | "free_trip_days" | "free_questions" | "pro_questions", number>;

export function LimitsForm({ initial }: { initial: Limits }) {
  const t = useTranslations("admin");
  const { busy, error, done, run } = useAction();
  const upTo = (most: number, message: string) => (v: string) => (/^[1-9]\d{0,2}$/.test(v.trim()) && Number(v) <= most ? null : message);
  const form = useFields(
    { free_collections: String(initial.free_collections), free_trips: String(initial.free_trips), free_trip_days: String(initial.free_trip_days), free_questions: String(initial.free_questions), pro_questions: String(initial.pro_questions) },
    { free_collections: upTo(99, t("errors.limit")), free_trips: upTo(99, t("errors.limit")), free_trip_days: upTo(60, t("errors.limitDays")), free_questions: upTo(999, t("errors.limitQuestions")), pro_questions: upTo(999, t("errors.limitQuestions")) },
  );
  return (
    <form
      noValidate
      className="mt-6 max-w-md space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.valid()) return;
        const changed = Object.entries(form.values).flatMap(([key, v]) => (Number(v) === initial[key as keyof Limits] ? [] : [[key, Number(v)]]));
        run(() => saveLimits(Object.fromEntries(changed)));
      }}
    >
      <ActionNotice error={error} done={done} />
      <Field label={t("pro.limitCollections")} inputMode="numeric" className="sm:w-32" {...form.bind("free_collections")} />
      <Field label={t("pro.limitTrips")} inputMode="numeric" className="sm:w-32" {...form.bind("free_trips")} />
      <Field label={t("pro.limitDays")} inputMode="numeric" className="sm:w-32" {...form.bind("free_trip_days")} />
      <Field label={t("pro.limitQuestions")} inputMode="numeric" className="sm:w-32" {...form.bind("free_questions")} />
      <Field label={t("pro.limitProQuestions")} inputMode="numeric" className="sm:w-32" {...form.bind("pro_questions")} />
      <SubmitButton busy={busy}>{t("save")}</SubmitButton>
    </form>
  );
}
