import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { dayDate } from "@worldlens/shared/calendar";
import { addItem, moveItem, removeItem, setDay, setDays, type List, type ListItem } from "@worldlens/shared/lists";
import { pathLength } from "@worldlens/shared/route";
import type { Place } from "@worldlens/shared/types";
import { Icon } from "@/components/icons";
import { ListError, ListForm, LoadFailed, LoginLinks } from "@/components/lists";
import { Page } from "@/components/Page";
import { PlanTools } from "@/components/PlanTools";
import { RouteMap } from "@/components/RouteMap";
import { Search } from "@/components/Search";
import { SelectSheet } from "@/components/SelectField";
import { ShareSheet } from "@/components/ShareSheet";
import { Sheet } from "@/components/Sheet";
import { Button, Field, H, IconButton, PlacePhoto, Skeleton, T } from "@/components/ui";
import { changeList, deleteList, retrySave, useAccount, useLists } from "@/lib/account";
import { useGeo } from "@/lib/catalogue";
import { useDates, useFormat } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { savedPlaces, useStore } from "@/lib/keep";
import { showOnGlobe } from "@/lib/selection";
import { useColors } from "@/lib/theme";
import { useRoads } from "@/lib/use-roads";
import { useSite } from "@/lib/use-site";

function Note({ item, onSave }: { item: ListItem; onSave(note: string): void }) {
  const t = useTranslations("lists");
  const [text, setText] = useState<string | null>(null);
  if (text === null)
    return (
      <T size="sm" tone={item.note ? "text" : "primary"} accessibilityRole="button" accessibilityLabel={item.note ? `${t("editNote")}: ${item.note}` : undefined} onPress={() => setText(item.note)} style={{ paddingVertical: 8 }}>
        {item.note || t("addNote")}
      </T>
    );
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <Field label={t("note")} hideLabel autoFocus multiline maxLength={500} value={text} onChangeText={setText} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button
          title={t("saveNote")}
          onPress={() => {
            if (text.trim() !== item.note) onSave(text.trim());
            setText(null);
          }}
        />
        <Button kind="plain" title={t("cancel")} onPress={() => setText(null)} style={{ paddingHorizontal: 12 }} />
      </View>
    </View>
  );
}

function Stop({ list, index, number, place, away }: { list: List; index: number; number: number; place: Place; away?: string }) {
  const t = useTranslations();
  const c = useColors();
  const [choosing, setChoosing] = useState(false);
  const change = (f: (l: List) => List) => changeList(list.id, f);
  const item = list.items[index];
  const trip = list.kind === "trip";
  const days = list.days ?? 1;
  const first = index === 0 && (!trip || item.day === 1);
  const last = index === list.items.length - 1 && (!trip || item.day === days);
  return (
    <View style={{ flexDirection: "row", gap: 14, borderTopWidth: 1, borderColor: c.line, paddingVertical: 14 }}>
      <View importantForAccessibility="no-hide-descendants" style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.primary, alignItems: "center", justifyContent: "center" }}>
        <T size="sm" weight={500} tone="onPrimary">
          {number}
        </T>
      </View>
      <View style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" onPress={() => showOnGlobe({ kind: "place", place })} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T weight={500}>{place.name}</T>
            <T size="sm" tone="muted">
              {place.countryName}
            </T>
            {away && (
              <T size="sm" tone="muted">
                {away}
              </T>
            )}
          </View>
          <PlacePhoto photo={place.img} alt="" width={330} style={{ width: 96, alignSelf: "flex-start" }} />
        </Pressable>
        <Note key={item.note} item={item} onSave={(note) => change((l) => ({ ...l, items: l.items.with(index, { ...l.items[index], note }) }))} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginStart: -12 }}>
          <IconButton icon="up" size={42} solid={false} disabled={first} label={t("lists.earlier", { name: place.name })} onPress={() => change((l) => moveItem(l, index, -1))} />
          <IconButton icon="chevron" size={42} solid={false} disabled={last} label={t("lists.later", { name: place.name })} onPress={() => change((l) => moveItem(l, index, 1))} />
          {trip && days > 1 && (
            <Pressable accessibilityRole="button" accessibilityLabel={t("lists.dayOf", { name: place.name })} accessibilityValue={{ text: t("lists.day", { number: item.day ?? 1 }) }} onPress={() => setChoosing(true)} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 42, borderRadius: 21, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, marginHorizontal: 6 }}>
              <T size="sm">{t("lists.day", { number: item.day ?? 1 })}</T>
              <Icon name="chevron" size={14} color={c.muted} />
            </Pressable>
          )}
          <T size="sm" tone="muted" accessibilityRole="button" accessibilityLabel={t("trips.remove", { name: place.name })} onPress={() => change((l) => removeItem(l, index))} style={{ padding: 12 }}>
            {t("lists.remove")}
          </T>
        </View>
      </View>
      {choosing && <SelectSheet label={t("lists.dayOf", { name: place.name })} value={String(item.day ?? 1)} options={Array.from({ length: days }, (_, i) => ({ value: String(i + 1), title: t("lists.day", { number: i + 1 }) }))} onChange={(v) => change((l) => setDay(l, index, Number(v)))} onClose={() => setChoosing(false)} />}
    </View>
  );
}

/** Finds places to add; before anything is typed it offers the saved ones that are not in the list yet. */
function AddPlace({ list, day }: { list: List; day?: number }) {
  const t = useTranslations("lists");
  const geo = useGeo();
  const saved = useStore(savedPlaces);
  const [open, setOpen] = useState(false);
  const picker = useMemo(() => ({ label: t("findPlace"), suggest: saved.flatMap((id) => (list.items.some((i) => i.place === id) ? [] : (geo.place(id) ?? []))).slice(0, 6) }), [t, saved, list.items, geo]);
  return (
    <>
      <Button kind="outline" icon="plus" title={t("addPlace")} accessibilityLabel={day ? `${t("addPlace")}, ${t("day", { number: day })}` : undefined} onPress={() => setOpen(true)} style={{ alignSelf: "flex-start", marginTop: 4 }} />
      {open && (
        <Sheet title={day ? `${t("addPlace")}, ${t("day", { number: day })}` : t("addPlace")} onClose={() => setOpen(false)}>
          <View style={{ minHeight: 320 }}>
            <Search
              autoFocus
              places={picker}
              onSelect={(s) => {
                if (s.kind !== "place") return;
                changeList(list.id, (l) => addItem(l, s.place.id, day));
                setOpen(false);
              }}
            />
          </View>
        </Sheet>
      )}
    </>
  );
}

function Editor({ list }: { list: List }) {
  const t = useTranslations();
  const c = useColors();
  const format = useFormat();
  const dates = useDates();
  const geo = useGeo();
  const site = useSite();
  const { saving, errors } = useLists();
  const [sheet, setSheet] = useState<"edit" | "share" | "delete" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const trip = list.kind === "trip";
  const busy = Boolean(saving[list.id]);
  const error = errors[list.id];
  if (busy && !touched) setTouched(true);

  // Places that are not shown at the moment keep their position in the list but are not drawn.
  const shown = list.items.flatMap((item, index) => {
    const place = geo.place(item.place);
    return place ? [{ item, index, place }] : [];
  });
  const total = pathLength(shown.map((s) => s.place));
  const roads = useRoads(shown.map((s) => s.place.id));
  const stop = ({ index, place }: (typeof shown)[number]) => {
    const at = shown.findIndex((s) => s.index === index);
    const leg = roads.legs[at - 1];
    const away = trip && at > 0 ? (leg ? t("lists.roadsLeg", { distance: format.distance(leg.km), duration: format.duration(leg.minutes) }) : t("lists.away", { distance: format.distance(pathLength([shown[at - 1].place, place])) })) : undefined;
    return <Stop key={`${place.id}-${shown.slice(0, at).filter((s) => s.place.id === place.id).length}`} list={list} index={index} number={at + 1} place={place} away={away} />;
  };

  return (
    <Page gap={24}>
      <View style={{ gap: 6 }}>
        <H size="title">{list.name}</H>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>
          {trip && <T tone="muted">{dates(list)}</T>}
          <T tone="muted">{t("lists.places", { count: shown.length })}</T>
          {trip && total > 0 && <T tone="muted">{t("lists.distance", { distance: format.distance(total) })}</T>}
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <Button kind="outline" title={t(trip ? "lists.edit" : "lists.rename")} onPress={() => setSheet("edit")} />
        <Button kind="outline" icon="share" title={t("lists.share")} onPress={() => setSheet("share")} />
        <Button kind="danger" title={t("lists.delete")} onPress={() => setSheet("delete")} style={{ borderColor: c.line }} />
        <T size="sm" tone="muted" accessibilityLiveRegion="polite">
          {touched && !error && (busy ? t("lists.saving") : t("lists.allSaved"))}
        </T>
      </View>
      {error && (
        <View style={{ gap: 10, alignItems: "flex-start" }}>
          <ListError error={error} />
          {(error === "network" || error === "unknown") && <Button kind="outline" title={t("panorama.retry")} onPress={() => retrySave(list.id)} />}
        </View>
      )}

      {trip ? (
        <>
          <RouteMap stops={shown.map((s) => s.place)} roads={roads.legs} />
          {Array.from({ length: list.days ?? 1 }, (_, i) => i + 1).map((day) => (
            <View key={day}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 12, marginBottom: 12 }}>
                <H size="xl">{t("lists.day", { number: day })}</H>
                {list.start_date && <T tone="muted">{format.date(dayDate(list.start_date, day), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</T>}
              </View>
              {shown.filter((s) => s.item.day === day).map(stop)}
              <AddPlace list={list} day={day} />
            </View>
          ))}
          <PlanTools list={list} roads={site?.roads ? roads : null} placeOf={geo.place} onEdit={() => setSheet("edit")} />
        </>
      ) : (
        <View>
          {!shown.length && (
            <T tone="muted" style={{ marginBottom: 14 }}>
              {t("lists.emptyCollection")}
            </T>
          )}
          {shown.map(stop)}
          <AddPlace list={list} />
        </View>
      )}

      {sheet === "edit" && (
        <Sheet title={t(trip ? "lists.edit" : "lists.rename")} onClose={() => setSheet(null)}>
          <ListForm
            kind={list.kind}
            initial={{ name: list.name, start_date: list.start_date ?? null, days: list.days ?? 1 }}
            submit={t("account.saveChanges")}
            onSubmit={({ name, start_date, days }) => {
              changeList(list.id, (l) => (trip ? { ...setDays(l, days), name, start_date } : { ...l, name }));
              setSheet(null);
            }}
          />
        </Sheet>
      )}
      {sheet === "share" && <ShareSheet list={list} saving={busy} onClose={() => setSheet(null)} />}
      {sheet === "delete" && (
        <Sheet title={t(trip ? "lists.deletePlan" : "lists.deleteCollection")} onClose={() => setSheet(null)}>
          <T tone="muted">{t("lists.deleteBody", { name: list.name })}</T>
          {deleteError && <ListError error={deleteError} />}
          <Button
            kind="danger"
            title={t(trip ? "lists.confirmPlan" : "lists.confirmCollection")}
            busy={deleting}
            onPress={async () => {
              setDeleting(true);
              const failed = await deleteList(list.id);
              if (failed) {
                setDeleteError(failed);
                setDeleting(false);
              } else if (router.canGoBack()) router.back();
              else router.replace("/trips");
            }}
          />
          <Button kind="outline" title={t("lists.cancel")} onPress={() => setSheet(null)} />
        </Sheet>
      )}
    </Page>
  );
}

/** One plan or collection of the signed-in member */
export default function ListScreen() {
  const t = useTranslations("lists");
  const { id } = useLocalSearchParams<{ id: string }>();
  const account = useAccount();
  const { lists, failed, reload } = useLists();
  const list = lists?.find((l) => l.id === id);
  if (list) return <Editor list={list} />;
  return (
    <Page gap={14}>
      {account === null ? (
        <>
          <T>{t("loginBody")}</T>
          <LoginLinks />
        </>
      ) : failed ? (
        <LoadFailed onRetry={reload} />
      ) : !lists ? (
        <Skeleton style={{ height: 320, borderRadius: 16 }} />
      ) : (
        <>
          <H size="title">{t("missing")}</H>
          <T tone="muted">{t("missingBody")}</T>
        </>
      )}
    </Page>
  );
}
