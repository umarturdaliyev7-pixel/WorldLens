"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { hasSupabase, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";

interface Ad {
  title: string;
  image_url: string | null;
  target_url: string;
}

/** One running advertisement from the admin panel. PRO members and pages without advertisers show nothing. */
export function AdSlot({ className = "" }: { className?: string }) {
  const t = useTranslations("pro");
  const account = useAccount();
  // The plan is known once the roles have arrived; until then nothing is shown.
  const free = account === null || Boolean(account?.roles.length && !account.pro);
  const [ad, setAd] = useState<Ad | null>(null);
  useEffect(() => {
    if (!free || !hasSupabase) return;
    let live = true;
    fetch(`${SUPABASE_URL}/rest/v1/advertisements?select=title,image_url,target_url&order=created_at.desc&limit=10`, { headers: { apikey: SUPABASE_KEY } })
      .then((res) => (res.ok ? res.json() : []))
      .then((ads: Ad[]) => live && setAd(ads[Math.floor(Math.random() * ads.length)] ?? null))
      .catch(() => {}); // a page without its advertisement is still a whole page
    return () => {
      live = false;
    };
  }, [free]);
  if (!free || !ad) return null;
  return (
    <aside aria-label={t("ad")} className={className}>
      <a href={ad.target_url} target="_blank" rel="sponsored noopener noreferrer" className="flex flex-wrap items-center gap-5 rounded-box border border-base-300 p-4 hover:bg-base-200">
        {/* eslint-disable-next-line @next/next/no-img-element -- already sized for the web when it was uploaded */}
        {ad.image_url && <img src={ad.image_url} alt="" loading="lazy" className="h-20 w-32 rounded-lg object-cover" />}
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">{t("ad")}</span>
          <span className="block text-lg">{ad.title}</span>
        </span>
      </a>
    </aside>
  );
}
