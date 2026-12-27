import Constants from "expo-constants";

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
/** The publishable key. It may be read by anyone: the rules in the database decide what it opens. */
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "";
export const hasSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** Builds for the app stores may not sell PRO outside of the store, and may not point to it. */
export const IS_STORE = process.env.EXPO_PUBLIC_STORE === "1";

/** Free access token of Mapillary, optional: one more source of street panoramas */
export const MAPILLARY = process.env.EXPO_PUBLIC_MAPILLARY_TOKEN;

const computer = Constants.expoConfig?.hostUri?.split(":")[0];
/** The website: it answers what needs a secret key (assistant, roads, PRO layers). While developing it runs on the same computer as Expo. */
export const SITE = process.env.EXPO_PUBLIC_SITE_URL?.replace(/\/$/, "") || (computer ? `http://${computer}:3100` : "http://localhost:3100");
