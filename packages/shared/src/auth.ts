import { LOCALES } from "./locales";

export const PASSWORD_MIN = 8;

const PREFIX = new RegExp(`^/(?:${LOCALES.join("|")})(?=/|$)`);

/** Where to go after signing in. Anything but a path on this site is refused, so a link cannot send people elsewhere. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !/^\/(?![/\\])/.test(next) || /[\\\u0000-\u001f]/.test(next)) return null;
  return next;
}

/** "/uz" for "/uz/account", "" for "/account" */
export const localePrefix = (path: string) => PREFIX.exec(path)?.[0] ?? "";

export const isEmail = (value: string) => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value.trim());

const CODES: Record<string, string> = {
  invalid_credentials: "credentials",
  email_not_confirmed: "notConfirmed",
  user_already_exists: "exists",
  email_exists: "exists",
  weak_password: "weak",
  same_password: "samePassword",
  over_email_send_rate_limit: "tooManyEmails",
  over_request_rate_limit: "tooMany",
  email_address_invalid: "emailInvalid",
  validation_failed: "emailInvalid",
  email_address_not_authorized: "mailer",
  signup_disabled: "closed",
  user_banned: "banned",
  session_not_found: "session",
  session_expired: "session",
  reauthentication_needed: "session",
};

/** Message key (account.errors.*) for an error of Supabase Auth. */
export function authError(error: { code?: string; status?: number; name?: string; message?: string }): string {
  if (error.code && CODES[error.code]) return CODES[error.code];
  if (error.name === "AuthSessionMissingError") return "session";
  if (error.name === "AuthRetryableFetchError" && !error.status) return "network";
  if (error.status === 429) return "tooMany";
  if (error.name === "TypeError" || /fetch/i.test(error.message ?? "")) return "network";
  // The confirmation email could not be sent
  if (error.status === 500 && /email/i.test(error.message ?? "")) return "mailer";
  return "unknown";
}

/** Staff accounts made in the database have a name instead of a mailbox. private.create_admin() in the database uses the same address. */
export const loginEmail = (login: string) => {
  const value = login.trim().toLowerCase();
  return value.includes("@") ? value : `${value}@users.worldlens.invalid`;
};
export const isUsernameEmail = (email: string) => email.endsWith("@users.worldlens.invalid");
