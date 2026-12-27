"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/browser";
import { hasSupabase, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { Notice } from "./fields";

/** Appears by itself as soon as Google is switched on in the Supabase project, so there is never a button that leads nowhere. */
export function GoogleButton({ next }: { next: string }) {
  const t = useTranslations("account");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!hasSupabase) return;
    const stop = new AbortController();
    fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY }, signal: stop.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => setOpen(s?.external?.google === true))
      .catch(() => {}); // without an answer people log in with their email
    return () => stop.abort();
  }, []);
  if (!open) return null;

  async function start() {
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await (await supabase()).auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
      if (error) throw error;
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {failed && <Notice tone="error">{t("errors.network")}</Notice>}
      <button type="button" className="btn h-12 w-full border-base-300 bg-transparent font-normal" disabled={busy} onClick={start}>
        {t("google")}
      </button>
    </div>
  );
}
