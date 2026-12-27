"use client";
import { useLocale, useTranslations } from "next-intl";
import { useRouter as useNextRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { getPathname, Link, useRouter } from "@/i18n/navigation";
import { LOCALE_NAMES, LOCALES } from "@/i18n/routing";
import { connectAccount, isStaff, refreshAccount, currentAccount } from "@/lib/account";
import { authError, isEmail, loginEmail, PASSWORD_MIN, safeNext } from "@/lib/auth";
import { supabase } from "@/lib/supabase/browser";
import { hasSupabase } from "@/lib/supabase/config";
import { GoogleButton } from "./GoogleButton";
import { Field, FieldFrame, inputClass, Notice, PasswordField, SubmitButton, useFields } from "./fields";

const never = () => () => {};
/** The query of the address. Unlike useSearchParams it lets the form be part of the static page. */
function useQuery() {
  const search = useSyncExternalStore(never, () => location.search, () => "");
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** Runs a request once at a time and turns its error into a message key. */
function useRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run<R extends { data: unknown; error: unknown }>(request: () => Promise<R>): Promise<R["data"] | null> {
    if (busy) return null;
    setBusy(true);
    setError(null);
    try {
      if (!hasSupabase) throw { code: "signup_disabled" };
      const { data, error } = await request();
      if (error) throw error;
      return data;
    } catch (e) {
      setError(authError(e as Error));
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

const callback = (next: string) => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
const textLink = "link text-primary underline-offset-4";

/** Shown after a message was sent, with a way to send it again. */
function Sent({ email, resend, children }: { email: string; resend(): Promise<boolean>; children?: React.ReactNode }) {
  const t = useTranslations("account");
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  return (
    <div className="space-y-5" role="status">
      <h2 className="text-xl font-medium">{t("sentTitle")}</h2>
      <p className="leading-relaxed">{t("sentBody", { email })}</p>
      <button className="btn border-base-300 bg-transparent font-normal" disabled={wait > 0} onClick={async () => (await resend()) && setWait(60)}>
        {wait > 0 ? t("resendIn", { seconds: wait }) : t("resend")}
      </button>
      {children}
    </div>
  );
}

export function LoginForm() {
  const t = useTranslations("account");
  const locale = useLocale();
  const params = useQuery();
  const next = safeNext(params.get("next"));
  const link = params.get("link");
  const router = useNextRouter();
  const local = useRouter();
  const { busy, error, run } = useRequest();
  const [leaving, setLeaving] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const form = useFields({ login: "", password: "" }, { login: (v) => (v.trim() ? null : t("errors.loginRequired")), password: (v) => (v ? null : t("errors.passwordRequired")) });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.valid()) return;
    const email = loginEmail(form.values.login);
    const data = await run(async () => (await supabase()).auth.signInWithPassword({ email, password: form.values.password }));
    if (!data) return;
    setLeaving(true);
    void connectAccount();
    await refreshAccount().catch(() => {}); // without rights the account page still opens
    if (next) router.replace(next);
    else local.replace(isStaff(currentAccount() ?? { roles: [] }) ? "/super-admin" : "/account");
    router.refresh();
  }

  const email = loginEmail(form.values.login);
  if (unconfirmed)
    return <Sent email={email} resend={async () => (await run(async () => (await supabase()).auth.resend({ type: "signup", email }))) !== null} />;
  return (
    <form noValidate className="space-y-5" onSubmit={submit}>
      {link === "confirmed" && !error && <Notice tone="ok">{t("confirmed")}</Notice>}
      {link === "expired" && !error && <Notice tone="error">{t("linkExpired")}</Notice>}
      {error && (
        <Notice tone="error">
          {t(`errors.${error}`)}
          {error === "notConfirmed" && isEmail(email) && (
            <button
              type="button"
              className="link mt-1 block"
              onClick={async () => {
                if (await run(async () => (await supabase()).auth.resend({ type: "signup", email, options: { emailRedirectTo: callback("/account") } }))) setUnconfirmed(true);
              }}
            >
              {t("resend")}
            </button>
          )}
        </Notice>
      )}
      <Field label={t("login")} autoComplete="username" autoCapitalize="none" spellCheck={false} {...form.bind("login")} />
      <PasswordField label={t("password")} autoComplete="current-password" {...form.bind("password")} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-1">
        <SubmitButton busy={busy || leaving}>{t("logIn")}</SubmitButton>
        <Link href="/forgot-password" className={`${textLink} py-2 text-sm`}>
          {t("forgot")}
        </Link>
      </div>
      <GoogleButton next={next ?? getPathname({ href: "/account", locale })} />
      <p className="border-t border-base-300 pt-5 text-sm text-muted">
        {t("noAccount")}{" "}
        <Link href={{ pathname: "/register", query: next ? { next } : {} }} className={textLink}>
          {t("create")}
        </Link>
      </p>
    </form>
  );
}

export function RegisterForm({ countries }: { countries: { id: string; name: string }[] }) {
  const t = useTranslations("account");
  const tn = useTranslations("nav");
  const locale = useLocale();
  const params = useQuery();
  const next = safeNext(params.get("next")) ?? getPathname({ href: "/account", locale });
  const router = useNextRouter();
  const { busy, error, run } = useRequest();
  const [sent, setSent] = useState(false);
  const form = useFields(
    { name: "", email: "", password: "", country: "", locale },
    {
      name: (v) => (v.trim() ? null : t("errors.nameRequired")),
      email: (v) => (isEmail(v) ? null : t("errors.emailInvalid")),
      password: (v) => (v.length >= PASSWORD_MIN ? null : t("errors.passwordShort", { count: PASSWORD_MIN })),
    },
  );
  const email = form.values.email.trim();
  const emailRedirectTo = () => callback(next);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.valid()) return;
    const { name, password, country } = form.values;
    const data = await run(async () =>
      (await supabase()).auth.signUp({
        email,
        password,
        options: { emailRedirectTo: emailRedirectTo(), data: { display_name: name.trim(), country_id: country || null, locale: form.values.locale } },
      }),
    );
    if (!data) return;
    if (!data.session) return setSent(true);
    // The project does not ask for confirmation, so the account is open already.
    void connectAccount();
    router.replace(next);
    router.refresh();
  }

  if (sent)
    return (
      <Sent email={email} resend={async () => (await run(async () => (await supabase()).auth.resend({ type: "signup", email, options: { emailRedirectTo: emailRedirectTo() } }))) !== null}>
        {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
        <p className="border-t border-base-300 pt-5 text-sm text-muted">
          {t("sentKnown")}{" "}
          <Link href="/login" className={textLink}>
            {t("logIn")}
          </Link>
        </p>
      </Sent>
    );
  return (
    <form noValidate className="space-y-5" onSubmit={submit}>
      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      <GoogleButton next={next} />
      <Field label={t("name")} autoComplete="name" maxLength={80} {...form.bind("name")} />
      <Field label={t("email")} type="email" autoComplete="email" dir="ltr" className="rtl:text-end" {...form.bind("email")} />
      <PasswordField label={t("password")} autoComplete="new-password" hint={t("passwordHint", { count: PASSWORD_MIN })} {...form.bind("password")} />
      <div className="grid gap-5 sm:grid-cols-2">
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
      </div>
      <p className="text-sm text-muted">
        {t.rich("agree", {
          terms: (words) => (
            <Link href="/terms" target="_blank" className={textLink}>
              {words}
            </Link>
          ),
          privacy: (words) => (
            <Link href="/privacy" target="_blank" className={textLink}>
              {words}
            </Link>
          ),
        })}
      </p>
      <SubmitButton busy={busy}>{t("create")}</SubmitButton>
      <p className="border-t border-base-300 pt-5 text-sm text-muted">
        {t("haveAccount")}{" "}
        <Link href="/login" className={textLink}>
          {t("logIn")}
        </Link>
      </p>
    </form>
  );
}

export function CountrySelect({ countries, error, ...select }: { countries: { id: string; name: string }[]; error?: string | null } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const t = useTranslations("account");
  return (
    <FieldFrame id="country" label={t("country")} error={error}>
      <select autoComplete="country" className={`select ${inputClass}`} {...select} id="country">
        <option value="">{t("countryNone")}</option>
        {countries.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}

export function ForgotForm() {
  const t = useTranslations("account");
  const locale = useLocale();
  const expired = useQuery().get("link") === "expired";
  const { busy, error, run } = useRequest();
  const [sent, setSent] = useState(false);
  const form = useFields({ email: "" }, { email: (v) => (isEmail(v) ? null : t("errors.emailInvalid")) });
  const email = form.values.email.trim();
  const send = async () =>
    (await run(async () => (await supabase()).auth.resetPasswordForEmail(email, { redirectTo: callback(getPathname({ href: "/reset-password", locale })) }))) !== null;

  if (sent) return <Sent email={email} resend={send}>{error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}</Sent>;
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (form.valid() && (await send())) setSent(true);
      }}
    >
      {expired && !error && <Notice tone="error">{t("linkExpired")}</Notice>}
      {error && <Notice tone="error">{t(`errors.${error}`)}</Notice>}
      <Field label={t("email")} type="email" autoComplete="email" dir="ltr" className="rtl:text-end" {...form.bind("email")} />
      <SubmitButton busy={busy}>{t("sendLink")}</SubmitButton>
      <p className="border-t border-base-300 pt-5 text-sm">
        <Link href="/login" className={textLink}>
          {t("logIn")}
        </Link>
      </p>
    </form>
  );
}

/** Used after a reset link, and on the account page. */
export function NewPasswordForm({ onDone }: { onDone?(): void }) {
  const t = useTranslations("account");
  const { busy, error, run } = useRequest();
  const [saved, setSaved] = useState(false);
  const form = useFields({ newPassword: "" }, { newPassword: (v) => (v.length >= PASSWORD_MIN ? null : t("errors.passwordShort", { count: PASSWORD_MIN })) });
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(false);
        if (!form.valid() || !(await run(async () => (await supabase()).auth.updateUser({ password: form.values.newPassword })))) return;
        form.set("newPassword", "");
        setSaved(true);
        onDone?.();
      }}
    >
      {error && (
        <Notice tone="error">
          {t(`errors.${error}`)}
          {error === "session" && (
            <Link href="/forgot-password" className="link mt-1 block">
              {t("forgotTitle")}
            </Link>
          )}
        </Notice>
      )}
      {saved && <Notice tone="ok">{t("passwordSaved")}</Notice>}
      <PasswordField label={t("newPassword")} autoComplete="new-password" hint={t("passwordHint", { count: PASSWORD_MIN })} {...form.bind("newPassword")} />
      <SubmitButton busy={busy}>{t("savePassword")}</SubmitButton>
    </form>
  );
}

export function ResetForm() {
  const router = useRouter();
  return <NewPasswordForm onDone={() => router.replace("/account")} />;
}
