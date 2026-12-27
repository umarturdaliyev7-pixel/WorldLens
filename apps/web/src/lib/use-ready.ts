"use client";
import { useSyncExternalStore } from "react";

const never = () => () => {};
/** False in the HTML from the server, true as soon as the page reacts to clicks. */
export const useReady = () => useSyncExternalStore(never, () => true, () => false);
