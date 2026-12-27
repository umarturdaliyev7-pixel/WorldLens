import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { newsLink, newsText, type News } from "@worldlens/shared/news";
import { LoadFailed, LoginLinks } from "@/components/lists";
import { Page } from "@/components/Page";
import { Button, Skeleton, T } from "@/components/ui";
import { clearUnread, useAccount } from "@/lib/account";
import { useGeo } from "@/lib/catalogue";
import { useFormat } from "@/lib/format";
import { useLocale, useTranslations } from "@/lib/i18n";
import { showOnGlobe } from "@/lib/selection";
import { supabase } from "@/lib/supabase";
import { useColors } from "@/lib/theme";

interface Item extends News {
  id: string;
  created_at: string;
  read_at: string | null;
}

export default function NotificationsScreen() {
  const t = useTranslations("news");
  const ta = useTranslations("app");
  const tl = useTranslations("account");
  const c = useColors();
  const locale = useLocale();
  const format = useFormat();
  const geo = useGeo();
  const account = useAccount();
  const owner = account?.id;
  const [rows, setRows] = useState<Item[] | "failed">();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!owner) return;
    let live = true;
    void (async () => {
      try {
        const client = await supabase();
        const { data, error } = await client.from("notifications").select("id,type,payload,created_at,read_at").order("created_at", { ascending: false }).limit(50);
        if (error) throw error;
        if (!live) return;
        setRows(data as Item[]);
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
  }, [owner, attempt]);

  const open = (n: News) => {
    const place = n.payload.place && geo.place(n.payload.place);
    switch (newsLink(n)?.label) {
      case "place":
        return place && showOnGlobe({ kind: "place", place });
      case "trips":
        return router.navigate("/trips");
      default:
        return router.push("/pro");
    }
  };
  const shown = Array.isArray(rows)
    ? rows.flatMap((n) => {
        const text = newsText(t, n, locale);
        const link = newsLink(n);
        // A place that is not shown at the moment cannot be opened.
        return text ? [{ ...n, text, link: link?.label === "place" && !geo.place(n.payload.place ?? "") ? null : link }] : [];
      })
    : [];
  return (
    <Page gap={0}>
      {account === null ? (
        <View style={{ gap: 14 }}>
          <T>{tl("loginIntro")}</T>
          <LoginLinks />
        </View>
      ) : rows === "failed" ? (
        <LoadFailed
          words={ta("failed")}
          onRetry={() => {
            setRows(undefined);
            setAttempt(attempt + 1);
          }}
        />
      ) : !rows ? (
        <View style={{ gap: 14 }}>
          <Skeleton style={{ height: 56 }} />
          <Skeleton style={{ height: 56 }} />
        </View>
      ) : !shown.length ? (
        <T tone="muted">{t("empty")}</T>
      ) : (
        shown.map((n) => (
          <View key={n.id} style={{ flexDirection: "row", gap: 14, borderBottomWidth: 1, borderColor: c.line, paddingVertical: 14 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, marginTop: 8, backgroundColor: n.read_at ? "transparent" : c.primary }} />
            <View style={{ flex: 1 }}>
              <T accessibilityLabel={n.read_at ? n.text : `${t("new")} ${n.text}`}>{n.text}</T>
              <T size="sm" tone="muted" style={{ marginTop: 2 }}>
                {format.date(n.created_at, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
              </T>
              {n.link && <Button kind="plain" title={t(`links.${n.link.label}`)} onPress={() => open(n)} style={{ alignSelf: "flex-start", minHeight: 42 }} />}
            </View>
          </View>
        ))
      )}
    </Page>
  );
}
