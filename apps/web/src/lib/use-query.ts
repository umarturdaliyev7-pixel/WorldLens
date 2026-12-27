"use client";
import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * The part of the address after "?", for pages that are the same for everybody on the server. Empty at first.
 * While a page opens through a link, the address changes only after the first drawing; React then reads it again.
 */
export const useQuery = () => useSyncExternalStore(never, () => location.search, () => "");
