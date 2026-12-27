export const MODES = ["drive", "bicycle", "walk"] as const;
export type Mode = (typeof MODES)[number];
/** The way between two places. line: [longitude, latitude] */
export interface Leg {
  km: number;
  minutes: number;
  line: [number, number][];
}
