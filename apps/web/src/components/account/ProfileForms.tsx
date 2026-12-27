"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/i18n/routing";
import { refreshAccount } from "@/lib/account";
import { authError } from "@/lib/auth";
import { forgetAccountData } from "@/lib/sync";
import { supabase } from "@/lib/supabase/browser";
import { CountrySelect, NewPasswordForm } from "./AuthForms";
import { Field, FieldFrame, inputClass, Notice, SubmitButton, useFields } from "./fields";

export function ProfileForm({ id, countries, initial }: { id: string; countries: { id: string; name: string }[]; initial: { name: string; country: string; locale: string } }) {
  const t = useTranslations("account");
  const tn = useTranslations("nav");
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<"idle" | "busy" | "saved" | string>("idle");
  const form = useFields(initial, { name: (v) => (v.trim() ? null : t("errors.nameRequired")) });

  return (
    <form
      noValidate
      className="mt-6 max-w-md space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (state === "busy" || !form.valid()) return;
        setState("busy");
        const { name, country, locale } = form.values;
        try {
          const { error } = await (await supabase()).from("profiles").update({ display_name: name.trim(), country_id: country || null, locale, updated_at: new Date().toISOString() }).eq("id", id);
          if (error) throw error;
          setState("saved");
          void refreshAccount();
          if (locale !== initial.locale) router.replace(pathname, { locale: locale as Locale });
        } catch (e) {
          setState(authError(e as Error));
        }
      }}
    >
      {state === "saved" && <Notice tone="ok">{t("saved")}</Notice>}
      {state !== "saved" && state !== "idle" && state !== "busy" && <Notice tone="error">{t(`errors.${state}`)}</Notice>}
      <Field label={t("name")} autoComplete="name" maxLength={80} {...form.bind("name")} />
      <CountrySelect countries={countries} {...form.bind("country")} />
      <FieldFrame id="locale" label={tn("language")}>
        <select id="locale" className={`select ${inputClass}`} value={form.values.locale} onChange={(e) => form.set("locale", e.target.value)}>
          {LOCALES.map((l) => (
            <option key={l} value={l} lang={l}>
              {LOCALE_NAMES[l]}
            </option>
          ))}
        </select>
      </FieldFrame>
      <SubmitButton busy={state === "busy"}>{t("saveChanges")}</SubmitButton>
    </form>
  );
}

export function Security() {
  const t = useTranslations("account");
  const [error, setError] = useState<string | null>(null);

  async function signOut(scope: "local" | "global") {
    setError(null);
    try {
      const { error } = await (await supabase()).auth.signOut({ scope });
      if (error) throw error;
      forgetAccountData();
      location.assign(location.pathname.replace(/\/account$/, "") || "/");
    } catch (e) {
      setError(authError(e as Error));
    }
  }

  return (
    <div className="mt-6 max-w-md space-y-8">
      <NewPasswordForm />
      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      <div className="flex flex-wrap gap-3">
        <button className="btn h-12 border-base-300 bg-transparent px-6 text-base font-normal" onClick={() => signOut("local")}>
          {t("signOut")}
        </button>
        <button className="btn h-12 border-base-300 bg-transparent px-6 text-base font-normal" onClick={() => signOut("global")}>
          {t("signOutAll")}
        </button>
      </div>
    </div>
  );
}
