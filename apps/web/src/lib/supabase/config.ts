/** Public values only. The publishable key gives no rights by itself: Row Level Security decides what each visitor may do. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const hasSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** Name (or start of the name, when split in parts) of the session cookie. */
export const AUTH_COOKIE = hasSupabase ? `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token` : "";

export const cookieOptions = { path: "/", sameSite: "lax", secure: (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://") } as const;
