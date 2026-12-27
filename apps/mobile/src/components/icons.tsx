import Svg, { Circle, Path } from "react-native-svg";
import { useColors } from "@/lib/theme";

const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4.500 4.500",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.500 2.600 3.800 5.600 3.800 9s-1.300 6.400-3.800 9c-2.500-2.600-3.800-5.600-3.800-9S9.500 5.600 12 3Z",
  map: "M9 4 3 6.500v13L9 17l6 3 6-2.500v-13L15 7 9 4Zm0 0v13m6-10v13",
  home: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z",
  panorama: "M3 7c6 2.400 12 2.400 18 0v10c-6-2.400-12-2.400-18 0V7Zm0 7.500 5-3 4 2.500 3.500-2 5.500 3.500",
  layers: "m12 4 9 5-9 5-9-5 9-5Zm-9 9.500 9 5 9-5",
  bookmark: "M7 4h10v16l-5-4-5 4V4Z",
  chevron: "m6 9 6 6 6-6",
  up: "m6 15 6-6 6 6",
  next: "m9 6 6 6-6 6",
  flag: "M6 21V4m0 0c4-2 7 2 12 0v10c-5 2-8-2-12 0",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.500 2h-15L6 16Zm4 4.500a2.200 2.200 0 0 0 4 0",
  chat: "M4 5h16v11.500h-8.500L7 20.500v-4H4V5Zm4.500 4.200h7M8.500 12.300h4.500",
  stop: "M7 7h10v10H7V7Z",
  pin: "M12 21s7-6.300 7-11.500a7 7 0 1 0-14 0C5 14.700 12 21 12 21Zm0-9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.500 8c.8-3.600 3.800-5.500 7.500-5.500s6.700 1.900 7.500 5.500",
  photos: "M4 5h7v6H4V5Zm9 0h7v6h-7V5ZM4 13h7v6H4v-6Zm9 0h7v6h-7v-6Z",
  check: "m5 12.500 4.500 4.500L19 7.500",
  share: "M12 15V4m0 0L8 8m4-4 4 4M5 12v8h14v-8",
  calendar: "M4 6h16v14H4V6Zm0 4.500h16M8 3.500V7m8-3.500V7",
  phone: "M7.500 3h9v18h-9V3Zm-4 5v8m17-8v8",
  settings: "M4 7h9m4 0h3M4 17h3m4 0h9M15 4.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400ZM9 14.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400Z",
  lock: "M6 11h12v9H6v-9Zm2.500 0V8a3.500 3.500 0 0 1 7 0v3",
  star: "m12 3.800 2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8L12 3.800Z",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, color, filled }: { name: IconName; size?: number; color?: string; filled?: boolean }) {
  const c = useColors();
  const stroke = color ?? c.text;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? stroke : "none"} stroke={stroke} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <Path d={PATHS[name]} />
    </Svg>
  );
}

/** The mark: a lens whose glass is the Earth's meridians. */
export function Logo({ size = 32 }: { size?: number }) {
  const c = useColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={c.text} strokeWidth={1.8}>
      <Circle cx={16} cy={16} r={13.5} />
      <Path d="M16 2.500c-7 7.500-7 19.500 0 27M16 2.500c7 7.500 7 19.500 0 27" />
      <Circle cx={16} cy={16} r={4} fill={c.primary} stroke="none" />
    </Svg>
  );
}
