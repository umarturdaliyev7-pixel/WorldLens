"use client";
import { createSync } from "@worldlens/shared/sync";
import { currentAccount, onAccount } from "./account";
import { places } from "./store";
import { supabase } from "./supabase/browser";

const sync = createSync({ client: supabase, keep: () => localStorage, places, signedIn: () => Boolean(currentAccount()), onAccount });

export const startSync = sync.start;
export const forgetAccountData = sync.forget;
