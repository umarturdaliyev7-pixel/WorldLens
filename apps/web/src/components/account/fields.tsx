"use client";
import { useTranslations } from "next-intl";
import { inputClass } from "@/components/ui/input-class";
import { useReady } from "@/lib/use-ready";
import { useLayoutEffect, useState, type ChangeEvent, type InputHTMLAttributes, type ReactNode } from "react";

type Errors<K extends string> = Partial<Record<K, string | null>>;

/** Values and errors of a form: a field is checked when you leave it, and its error goes away as soon as you type. */
export function useFields<K extends string>(initial: Record<K, string>, rules: Partial<Record<K, (value: string) => string | null>> = {}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors<K>>({});
  // Typed before the page came alive: React would put its own, older value back at the next change.
  useLayoutEffect(() => {
    const typed = Object.keys(initial).flatMap((name) => {
      const field = document.getElementById(name) as HTMLInputElement | null;
      return field && field.value !== initial[name as K] ? [[name, field.value]] : [];
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the fields of the page are the outside system: people type before React has started
    if (typed.length) setValues((v) => ({ ...v, ...Object.fromEntries(typed) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, before the first change
  }, []);
  const check = (name: K) => rules[name]?.(values[name]) ?? null;
  return {
    values,
    set: (name: K, value: string) => setValues((v) => ({ ...v, [name]: value })),
    // No "name": if the browser ever sends the form by itself, nothing (a password!) ends up in the address
    bind: (name: K) => ({
      id: name,
      value: values[name],
      error: errors[name],
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { value } = e.target;
        setValues((v) => ({ ...v, [name]: value }));
        setErrors((x) => ({ ...x, [name]: null }));
      },
      onBlur: () => values[name] && setErrors((x) => ({ ...x, [name]: check(name) })),
    }),
    /** Checks everything and moves to the first field that needs attention. */
    valid(): boolean {
      const names = Object.keys(values) as K[];
      const found = Object.fromEntries(names.map((n) => [n, check(n)])) as Errors<K>;
      setErrors(found);
      const first = names.find((n) => found[n]);
      if (first) document.getElementById(first)?.focus();
      return !first;
    },
  };
}

export { inputClass };

export function FieldFrame({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm">
        {label}
      </label>
      {children}
      {(error || hint) && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "text-error" : "text-muted"}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & { id: string; label: string; hint?: string; error?: string | null };

export function Field({ label, hint, error, className = "", ...input }: FieldProps) {
  return (
    <FieldFrame id={input.id} label={label} hint={hint} error={error}>
      <input className={`input ${inputClass} ${className}`} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${input.id}-note` : undefined} {...input} />
    </FieldFrame>
  );
}

export function PasswordField({ label, hint, error, ...input }: FieldProps) {
  const t = useTranslations("account");
  const [shown, setShown] = useState(false);
  return (
    <FieldFrame id={input.id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input type={shown ? "text" : "password"} dir="ltr" className={`input ${inputClass} pe-24 rtl:text-end`} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${input.id}-note` : undefined} {...input} />
        <button type="button" className="absolute inset-y-0 end-0 cursor-pointer rounded-full px-4 text-sm text-muted hover:text-base-content" aria-pressed={shown} onClick={() => setShown(!shown)}>
          {shown ? t("hide") : t("show")}
        </button>
      </div>
    </FieldFrame>
  );
}

export function SubmitButton({ busy, children, className = "" }: { busy: boolean; children: ReactNode; className?: string }) {
  const ready = useReady();
  return (
    <button className={`btn btn-primary h-12 px-6 text-base font-medium disabled:bg-primary! disabled:text-primary-content! ${className}`} disabled={!ready} aria-disabled={busy} onClick={(e) => busy && e.preventDefault()}>
      {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
      {children}
    </button>
  );
}

export function Notice({ tone, children }: { tone: "error" | "ok"; children: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-box border px-4 py-3 text-sm leading-relaxed ${tone === "error" ? "border-error/60 text-error" : "border-secondary/60 text-secondary"}`}>
      {children}
    </div>
  );
}
