import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { MAX_DAYS, type List } from "@worldlens/shared/lists";
import { MODES } from "@worldlens/shared/roads";
import { pathLength } from "@worldlens/shared/route";
import type { Place } from "@worldlens/shared/types";
import { changeList, useAccount } from "@/lib/account";
import { shareFile } from "@/lib/files";
import { useFormat } from "@/lib/format";
import { useLocale, useTranslations } from "@/lib/i18n";
import { askSite } from "@/lib/supabase";
import { useColors } from "@/lib/theme";
import type { Roads } from "@/lib/use-roads";
import { Button, Choices, H, T } from "./ui";

/** The real way between the places, by the chosen means */
function RoadTools({ roads }: { roads: Roads }) {
  const t = useTranslations("lists");
  const format = useFormat();
  const found = roads.legs.filter((l) => l !== null && l !== undefined);
  const none = roads.legs.filter((l) => l === null).length;
  return (
    <View style={{ gap: 10 }}>
      <H size="md">{t("roads")}</H>
      <Choices label={t("roads")} value={roads.mode ?? "straight"} options={(["straight", ...MODES] as const).map((value) => ({ value, title: t(`modes.${value}`) }))} onChange={(v) => roads.choose(v === "straight" ? null : v)} />
      {roads.failed ? (
        <T size="sm" tone="error" accessibilityLiveRegion="polite">
          {t("roadsFailed")}
        </T>
      ) : roads.loading ? (
        <T size="sm">{t("roadsLoading")}</T>
      ) : (
        roads.mode && (
          <>
            {found.length > 0 && <T size="sm">{t("roadsTotal", { distance: format.distance(found.reduce((sum, l) => sum + l.km, 0)), duration: format.duration(found.reduce((sum, l) => sum + l.minutes, 0)) })}</T>}
            {none > 0 && (
              <T size="sm" tone="muted">
                {t("roadsMissing", { count: none })}
              </T>
            )}
          </>
        )
      )}
    </View>
  );
}

/** The PRO part of a plan: roads, a shorter order and a calendar file. The server works them out, and only for PRO. */
export function PlanTools({ list, roads, placeOf, onEdit }: { list: List; roads: Roads | null; placeOf(id: string): Place | undefined; onEdit(): void }) {
  const t = useTranslations();
  const c = useColors();
  const locale = useLocale();
  const format = useFormat();
  const pro = useAccount()?.pro;
  const [busy, setBusy] = useState<"arrange" | "calendar" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [before, setBefore] = useState<List["items"] | null>(null);
  const [noFile, setNoFile] = useState(false);
  const lengthOf = (items: List["items"]) => pathLength(items.flatMap((i) => placeOf(i.place) ?? []));

  async function arrange(spread: boolean) {
    setBusy("arrange");
    setMessage(null);
    setBefore(null);
    const old = list.items;
    try {
      const res = await askSite("/api/pro/arrange", { method: "POST", body: { stops: old.map(({ place, day }) => ({ place, day })), days: list.days, spread } });
      if (!res.ok) throw new Error(String(res.status));
      const { order } = (await res.json()) as { order: { index: number; day: number }[] };
      const items = order.map(({ index, day }) => ({ ...old[index], day }));
      if (JSON.stringify(items) === JSON.stringify(old)) setMessage(t("lists.already"));
      else {
        changeList(list.id, (l) => ({ ...l, items }));
        setBefore(old);
        setMessage(t("lists.arranged", { after: format.distance(lengthOf(items)), before: format.distance(lengthOf(old)) }));
      }
    } catch {
      setMessage(t("app.noSite"));
    }
    setBusy(null);
  }
  async function calendar() {
    setBusy("calendar");
    setNoFile(false);
    try {
      const res = await askSite(`/api/pro/calendar?id=${encodeURIComponent(list.id)}&locale=${locale}`);
      if (!res.ok) throw new Error(String(res.status));
      await shareFile("worldlens.ics", await res.text(), "text/calendar", "com.apple.ical.ics");
    } catch {
      setNoFile(true);
    }
    setBusy(null);
  }

  const box = { borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 18, gap: 10 } as const;
  if (!pro)
    return (
      <View style={box}>
        <T tone="muted">{t(roads ? "lists.lockedRoads" : "lists.locked", { count: MAX_DAYS })}</T>
        <Button kind="plain" title={t("home.proCta")} onPress={() => router.push("/pro")} style={{ alignSelf: "flex-start" }} />
      </View>
    );
  return (
    <View style={[box, { gap: 22 }]}>
      {roads && list.items.length > 1 && <RoadTools roads={roads} />}
      <View style={{ gap: 10 }}>
        <H size="md">{t("lists.arrange")}</H>
        <T size="sm" tone="muted">
          {t("lists.arrangeBody")}
        </T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[false, true].map((spread) => (
            <Button key={String(spread)} kind="outline" title={t(spread ? "lists.allDays" : "lists.sameDays")} disabled={busy !== null || list.items.length < 3} onPress={() => arrange(spread)} />
          ))}
        </View>
        {message && (
          <T size="sm" accessibilityLiveRegion="polite">
            {message}
          </T>
        )}
        {before && (
          <Button
            kind="plain"
            title={t("lists.undo")}
            onPress={() => {
              changeList(list.id, (l) => ({ ...l, items: before }));
              setBefore(null);
              setMessage(null);
            }}
            style={{ alignSelf: "flex-start" }}
          />
        )}
      </View>
      <View style={{ gap: 10 }}>
        <H size="md">{t("lists.calendar")}</H>
        {!list.start_date && (
          <T size="sm" tone="muted">
            {t("lists.calendarDate")}
          </T>
        )}
        <Button kind="outline" icon="calendar" title={t(list.start_date ? "lists.calendarGet" : "lists.chooseDate")} busy={busy === "calendar"} onPress={list.start_date ? calendar : onEdit} style={{ alignSelf: "flex-start" }} />
        {noFile && (
          <T size="sm" tone="error">
            {t("app.noSite")}
          </T>
        )}
      </View>
    </View>
  );
}
