import type { Selection } from "@worldlens/shared/types";
import { router } from "expo-router";
import { useSyncExternalStore } from "react";

interface Chosen {
  selection: Selection | null;
  /** The camera stays where it is, because the person touched this very spot. */
  still?: boolean;
}

/** What is open on the globe. Other screens can put something there. */
let chosen: Chosen = { selection: null };
const listeners = new Set<() => void>();

export function choose(selection: Selection | null, still = false) {
  chosen = { selection, still };
  listeners.forEach((l) => l());
}
export const useChosen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => chosen,
    () => chosen,
  );

export function showOnGlobe(selection: Selection) {
  choose(selection);
  router.navigate("/");
}
