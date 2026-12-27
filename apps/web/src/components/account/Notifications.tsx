"use client";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { clearUnread } from "@/lib/account";
import { newsLink, newsText, type News } from "@/lib/news";
import { supabase } from "@/lib/supabase/browser";

interface Row extends News {
  id: string;
  created_at: string;
  read_at: string | null;
}

export function Notifications() {
  const t = useTranslations("news");
  const locale = useLocale();
  const format = useFormatter();
  const [rows, setRows] = useState<Row[] | "failed">();

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const client = await supabase();
        const { data, error } = await client.from("notifications").select("id,type,payload,created_at,read_at").order("created_at", { ascending: false }).limit(50);
        if (error) throw error;
        if (!live) return;
        setRows(data as Row[]);
        // Opening the page counts as reading; the new ones stay marked until it is left.
        if (data.some((n) => !n.read_at)) {
          const { error } = await client.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
          if (!error) clearUnread();
        }
      } catch {
        if (live) setRows("failed");
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  if (!rows)
    return (
      <div className="mt-8 space-y-4" aria-hidden>
        <div className="skeleton h-14" />
        <div className="skeleton h-14" />
      </div>
    );
  if (rows === "failed") return <p className="mt-8 text-error">{t("failed")}</p>;
  const shown = rows.flatMap((n) => {
    const text = newsText(t, n, locale);
    return text ? [{ ...n, text, link: newsLink(n) }] : [];
  });
  if (!shown.length) return <p className="mt-8 max-w-prose text-muted">{t("empty")}</p>;
  return (
    <ul className="mt-8">
      {shown.map((n) => (
        <li key={n.id} className="flex gap-4 border-t border-base-300 py-4">
          <span className={`mt-2 size-2.5 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-primary"}`} />
          <div className="min-w-0">
            <p className="leading-relaxed break-words">
              {!n.read_at && <span className="sr-only">{t("new")} </span>}
              {n.text}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-5 text-sm text-muted">
              <time dateTime={n.created_at}>{format.dateTime(new Date(n.created_at), { dateStyle: "medium", timeStyle: "short", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })}</time>
              {n.link && (
                <Link href={n.link.href} className="link inline-flex min-h-11 items-center text-primary underline-offset-4">
                  {t(`links.${n.link.label}`)}
                </Link>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
