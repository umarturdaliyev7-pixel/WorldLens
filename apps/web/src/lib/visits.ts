"use client";
import { createVisits, NO_VISITS, type VisitState } from "@worldlens/shared/visits";
import { useEffect, useSyncExternalStore } from "react";
import { useAccount } from "./account";
import { supabase } from "./supabase/browser";

export { MAX_PHOTOS, removeAllPhotos, spotIn, spotOf, visitHref, type NewPhoto, type Spot, type Visit, type VisitDraft, type VisitPhoto } from "@worldlens/shared/visits";

const store = createVisits(supabase);
export const saveVisit = store.save;
export const removeVisit = store.remove;
export const openVisit = store.open;
export const renewLinks = store.renew;

/** The travel journal of the signed-in person. visits is null until it has loaded. */
export function useVisits(): VisitState & { reload(): void } {
  const owner = useAccount()?.id;
  const now = useSyncExternalStore(store.subscribe, store.get, () => NO_VISITS);
  useEffect(() => {
    if (owner && store.get().owner !== owner) void store.load(owner);
  }, [owner]);
  return { ...(now.owner === owner ? now : NO_VISITS), reload: () => owner && void store.load(owner) };
}
