import { useState } from "react";
import { authError } from "@worldlens/shared/auth";

/** One request to Supabase Auth at a time, with the key of its error (account.errors.*) */
export function useRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    busy,
    error,
    /** The answer, or null when it failed */
    async run<A extends { data: unknown; error: Error | null }>(work: () => Promise<A>): Promise<Extract<A, { error: null }>["data"] | null> {
      setBusy(true);
      setError(null);
      try {
        const { data, error } = await work();
        if (error) throw error;
        return data as Extract<A, { error: null }>["data"];
      } catch (e) {
        setError(authError(e as Error));
        return null;
      } finally {
        setBusy(false);
      }
    },
  };
}
