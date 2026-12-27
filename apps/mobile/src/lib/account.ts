import { createAccount } from "@worldlens/shared/account";
import { createLists, NO_LISTS, type ListState } from "@worldlens/shared/lists";
import { createCommunity } from "@worldlens/shared/community";
import { createSync } from "@worldlens/shared/sync";
import { createVisits, NO_VISITS, type VisitState } from "@worldlens/shared/visits";
import { router } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import { hasSupabase } from "./config";
import { keep, places } from "./keep";
import { supabase } from "./supabase";

export { isStaff, type Account } from "@worldlens/shared/account";

const account = createAccount(supabase);
export const refreshAccount = account.refresh;
export const clearUnread = account.clearUnread;
export const onAccount = account.watch;
export const currentAccount = account.get;

const sync = createSync({ client: supabase, keep, places, signedIn: () => Boolean(account.get()), onAccount: account.watch });

/** Called once when the app starts */
export function startAccount() {
  if (!hasSupabase) return account.publish(null);
  sync.start();
  void account.connect();
}

/** undefined = not known yet, null = signed out */
export const useAccount = () => useSyncExternalStore(account.subscribe, account.get, account.get);

/** For buttons that need an account: a visitor logs in first and then sees this page again. */
export function useMember() {
  const now = useAccount();
  return { known: now !== undefined, member: Boolean(now), ask: (then: () => void) => (now ? then() : router.push("/login")) };
}

/** Logs out on this phone, or everywhere. The places of the account do not stay behind. */
export async function signOut(everywhere = false) {
  const { error } = await (await supabase()).auth.signOut({ scope: everywhere ? "global" : "local" });
  if (error) throw error;
  sync.forget();
  account.publish(null);
}
/** After the account was deleted there is no session left to end on the server. */
export async function forgetAccount() {
  await (await supabase()).auth.signOut({ scope: "local" }).catch(() => {});
  sync.forget();
  account.publish(null);
}

const lists = createLists(supabase);
export const { change: changeList, retry: retrySave, create: createList, remove: deleteList } = lists;

/** Plans and collections of the signed-in person. lists is null until they have loaded. */
export function useLists(): ListState & { reload(): void } {
  const owner = useAccount()?.id;
  const now = useSyncExternalStore(lists.subscribe, lists.get, lists.get);
  useEffect(() => {
    if (owner && lists.get().owner !== owner) void lists.load(owner);
  }, [owner]);
  return { ...(now.owner === owner ? now : NO_LISTS), reload: () => owner && void lists.load(owner) };
}

const visits = createVisits(supabase);
export const { save: saveVisit, remove: removeVisit, open: openVisit, renew: renewLinks } = visits;

/** The travel journal of the signed-in person. visits is null until it has loaded. */
export function useVisits(): VisitState & { reload(): void } {
  const owner = useAccount()?.id;
  const now = useSyncExternalStore(visits.subscribe, visits.get, visits.get);
  useEffect(() => {
    if (owner && visits.get().owner !== owner) void visits.load(owner);
  }, [owner]);
  return { ...(now.owner === owner ? now : NO_VISITS), reload: () => owner && void visits.load(owner) };
}

export const { loadReviews, saveReview, deleteReview, sendReport } = createCommunity(supabase);
