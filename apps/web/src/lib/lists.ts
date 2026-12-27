"use client";
import { createLists, NO_LISTS, type ListState } from "@worldlens/shared/lists";
import { useEffect, useSyncExternalStore } from "react";
import { useAccount } from "./account";
import { supabase } from "./supabase/browser";

export { addItem, MAX_DAYS, moveItem, removeItem, setDay, setDays, type Draft, type List, type ListItem } from "@worldlens/shared/lists";

const store = createLists(supabase);
export const changeList = store.change;
export const retrySave = store.retry;
export const createList = store.create;
export const deleteList = store.remove;

/** Plans and collections of the signed-in person. lists is null until they have loaded. */
export function useLists(): ListState & { reload(): void } {
  const owner = useAccount()?.id;
  const now = useSyncExternalStore(store.subscribe, store.get, () => NO_LISTS);
  useEffect(() => {
    if (owner && store.get().owner !== owner) void store.load(owner);
  }, [owner]);
  return { ...(now.owner === owner ? now : NO_LISTS), reload: () => owner && void store.load(owner) };
}

if (typeof window !== "undefined")
  addEventListener("beforeunload", (e) => {
    const { saving, errors } = store.get();
    if (Object.values(saving).some(Boolean) || Object.values(errors).includes("network")) e.preventDefault();
  });
