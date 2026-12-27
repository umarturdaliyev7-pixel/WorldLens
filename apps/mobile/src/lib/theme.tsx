import { createContext, useContext, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { look, useStore } from "./keep";

/** The same two skies as on the website */
export const NIGHT = {
  dark: true,
  base: "#071126",
  card: "#0d1c3a",
  line: "#1c3159",
  text: "#e8effc",
  muted: "#a5b6d6",
  primary: "#ffcb7d",
  onPrimary: "#231500",
  good: "#7ee0c3",
  chip: "#13254a",
  error: "#ff9d92",
  shade: "rgba(3, 8, 20, .62)",
};
export type Colors = typeof NIGHT;
export const DAY: Colors = {
  dark: false,
  base: "#f4f7fd",
  card: "#ffffff",
  line: "#d3ddee",
  text: "#0c1c3c",
  muted: "#4b5d80",
  primary: "#a24a06",
  onPrimary: "#ffffff",
  good: "#0a7259",
  chip: "#e4ebf8",
  error: "#b3261e",
  shade: "rgba(12, 28, 60, .45)",
};

const Sky = createContext(NIGHT);
export const useColors = () => useContext(Sky);

export function Theme({ children }: { children: ReactNode }) {
  const phone = useColorScheme();
  const chosen = useStore(look);
  const dark = chosen === "system" ? phone !== "light" : chosen === "dark";
  return <Sky.Provider value={dark ? NIGHT : DAY}>{children}</Sky.Provider>;
}

/** The globe and the panoramas are always seen against the night. */
export const NightSky = ({ children }: { children: ReactNode }) => <Sky.Provider value={NIGHT}>{children}</Sky.Provider>;
