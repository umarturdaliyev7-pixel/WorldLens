"use client";
import { useSyncExternalStore } from "react";

/** The site is dark until someone chooses the light look. The script in the page's head applies the choice before anything is painted. */
export type Theme = "night-sky" | "day-sky";
const listeners = new Set<() => void>();
const current = (): Theme => (document.documentElement.dataset.theme === "day-sky" ? "day-sky" : "night-sky");

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
  try {
    localStorage.setItem("wl:theme", theme);
  } catch {} // storage is blocked: the choice holds for this visit
  listeners.forEach((l) => l());
}
export const useTheme = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    current,
    () => "night-sky" as const,
  );

const THEME_COLOR: Record<Theme, string> = { "night-sky": "#071126", "day-sky": "#f4f7fd" };
