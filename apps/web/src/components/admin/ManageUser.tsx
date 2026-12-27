"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import type { Role } from "@/lib/account";
import { grantPro, revokePro, setRole, setSuspended } from "@/lib/admin-actions";
import { inputClass } from "@/components/ui/input-class";
import { useReady } from "@/lib/use-ready";
import { Dialog } from "@/components/ui/Dialog";
import { ActionNotice, useAction } from "./ui";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  roles: Role[];
  pro: boolean;
  pro_until: string | null;
  suspended_at: string | null;
}

const ROLES = ["SUPPORT", "MODERATOR", "CONTENT_MANAGER", "ADMIN", "SUPER_ADMIN"] as const;
const MONTHS = [1, 3, 6, 12, 24];
const quiet = "btn h-11 border-base-300 bg-transparent font-normal";

/** Everything staff can do with one account. After each change the page sends the new state of the person. */
export function ManageUser({ user: u, own, can }: { user: AdminUser; own: boolean; can: { manage: boolean; roles: boolean } }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [months, setMonths] = useState(1);
  const { busy, error, done, run } = useAction();
  const ready = useReady();
  const staff = u.roles.some((r) => r !== "USER");
  if (!can.manage) return null;

  return (
    <>
      <button className={`${quiet} disabled:border-base-300! disabled:text-base-content!`} disabled={!ready} aria-label={t("users.manageName", { name: u.name })} onClick={() => setOpen(true)}>
        {t("users.manage")}
      </button>
      {open && (
        <Dialog title={u.name} onClose={() => setOpen(false)}>
          <div className="space-y-6 [&_section]:border-t [&_section]:border-base-300 [&_section]:pt-5">
            <p className="mt-1 text-sm break-all text-muted">{u.email}</p>
            <ActionNotice error={error} done={done} />
            <section>
              <h3 className="font-medium">PRO</h3>
              <p className="mt-1 text-sm text-muted">{u.pro_until ? t("users.until", { date: format.dateTime(new Date(u.pro_until), { dateStyle: "long" }) }) : t(staff ? "users.staffPro" : "users.free")}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <select aria-label={t("users.givingPro")} className={`select ${inputClass} h-11! w-auto!`} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {t("users.months", { count: m })}
                    </option>
                  ))}
                </select>
                <button className="btn btn-primary h-11 font-medium" disabled={busy} onClick={() => run(() => grantPro(u.id, months))}>
                  {t("users.givePro")}
                </button>
                {u.pro_until && (
                  <button className={quiet} disabled={busy} onClick={() => run(() => revokePro(u.id))}>
                    {t("users.removePro")}
                  </button>
                )}
              </div>
            </section>
            <section>
              <h3 className="font-medium">{t("users.roles")}</h3>
              {!can.roles && <p className="mt-1 text-sm text-muted">{t("users.rolesBody")}</p>}
              <ul className="mt-2">
                {ROLES.map((role) => (
                  <li key={role}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 has-disabled:cursor-default">
                      <input type="checkbox" className="checkbox checkbox-primary checkbox-sm" checked={u.roles.includes(role)} disabled={busy || !can.roles || (own && role === "SUPER_ADMIN")} onChange={(e) => run(() => setRole(u.id, role, e.target.checked))} />
                      <span>
                        {t(`roles.${role}`)}
                        <span className="block text-sm text-muted">{t(`roleHelp.${role}`)}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
            {!own && (!staff || can.roles) && (
              <section>
                {!u.suspended_at && <p className="mb-3 text-sm leading-relaxed text-muted">{t("users.suspendBody")}</p>}
                <button className={u.suspended_at ? quiet : "btn h-11 border-error/60 bg-transparent font-normal text-error"} disabled={busy} onClick={() => run(() => setSuspended(u.id, !u.suspended_at))}>
                  {t(u.suspended_at ? "users.restore" : "users.suspend")}
                </button>
              </section>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
