import { useEffect, useState } from "react";

/** Result of an async load, tagged with the key it belongs to so stale answers are never shown. */
export function useLoaded<T>(key: string | null, load: () => Promise<T>): { data?: T; failed?: boolean } {
  const [state, setState] = useState<{ key: string; data?: T; failed?: boolean } | null>(null);
  useEffect(() => {
    if (key === null) return;
    let live = true;
    load().then(
      (data) => live && setState({ key, data }),
      () => live && setState({ key, failed: true }),
    );
    return () => {
      live = false;
    };
    // load is derived from key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state : {};
}
