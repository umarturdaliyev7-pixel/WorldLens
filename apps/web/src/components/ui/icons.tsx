import type { SVGProps } from "react";

const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4.5 4.5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  menu: "M4 7h16M4 12h16M4 17h16",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.500 5.600 12 3Z",
  map: "M9 4 3 6.500v13L9 17l6 3 6-2.500v-13L15 7 9 4Zm0 0v13m6-10v13",
  home: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z",
  panorama: "M3 7c6 2.400 12 2.400 18 0v10c-6-2.400-12-2.400-18 0V7Zm0 7.500 5-3 4 2.500 3.500-2 5.500 3.500",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  collapse: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
  layers: "m12 4 9 5-9 5-9-5 9-5Zm-9 9.500 9 5 9-5",
  bookmark: "M7 4h10v16l-5-4-5 4V4Z",
  chevron: "m6 9 6 6 6-6",
  flag: "M6 21V4m0 0c4-2 7 2 12 0v10c-5 2-8-2-12 0",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.500 2h-15L6 16Zm4 4.500a2.200 2.200 0 0 0 4 0",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.600 5.600 7 7m10 10 1.400 1.400M5.600 18.400 7 17m10-10 1.400-1.400",
  moon: "M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500Z",
  chat: "M4 5h16v11.500h-8.500L7 20.500v-4H4V5Zm4.500 4.200h7M8.500 12.300h4.500",
  stop: "M7 7h10v10H7V7Z",
  tools: "M4 7h9m4 0h3M4 17h3m4 0h9M15 4.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4ZM9 14.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Z",
  pin: "M12 21s7-6.300 7-11.500a7 7 0 1 0-14 0C5 14.700 12 21 12 21Zm0-9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, filled, className = "size-5", ...rest }: { name: IconName; filled?: boolean } & SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The mark: a lens whose glass is the Earth's meridians. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-lg font-medium ${className}`} dir="ltr">
      <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <circle cx="16" cy="16" r="13.500" />
        <path d="M16 2.500c-7 7.500-7 19.500 0 27M16 2.500c7 7.500 7 19.500 0 27" />
        <circle cx="16" cy="16" r="4" className="fill-primary stroke-none" />
      </svg>
      WorldLens
    </span>
  );
}
