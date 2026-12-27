"use client";
import { createAccount } from "@worldlens/shared/account";
import { useSyncExternalStore } from "react";
import { supabase } from "./supabase/browser";
import { AUTH_COOKIE, hasSupabase } from "./supabase/config";

export { isStaff, type Account, type Role } from "@worldlens/shared/account";

const account = createAccount(supabase);

/** Starts following the session. Called when a session cookie exists, and right after signing in. */
export const connectAccount = account.connect;
/** Reads the name, roles and plan again after they changed. */
export const refreshAccount = account.refresh;
export const clearUnread = account.clearUnread;
export const onAccount = account.watch;
export const currentAccount = account.get;

function subscribe(l: () => void) {
  const stop = account.subscribe(l);
  if (account.get() === undefined) {
    if (hasSupabase && document.cookie.includes(AUTH_COOKIE)) void account.connect();
    else account.publish(null);
  }
  return stop;
}

/** undefined = not known yet, null = signed out */
export const useAccount = () => useSyncExternalStore(subscribe, account.get, () => undefined);
