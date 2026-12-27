import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { addItem, MAX_DAYS, removeItem, type List, type ListItem } from "@worldlens/shared/lists";
import type { Place } from "@worldlens/shared/types";
import { changeList, createList, useAccount, useLists } from "@/lib/account";
import { useGeo } from "@/lib/catalogue";
import { useForm } from "@/lib/form";
import { useDates } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { DateField } from "./DateField";
import { Icon } from "./icons";
import { SelectField, SelectSheet } from "./SelectField";
import { Sheet } from "./Sheet";
import { Button, Field, H, Notice, PlacePhoto, Skeleton, T } from "./ui";

/** What went wrong with a plan or collection, and the way on */
export function ListError({ error }: { error: string }) {
  const t = useTranslations();
  const { limits } = useLists();
  const count = error === "collection_limit" ? limits.collections : error === "trip_limit" ? limits.trips : limits.days;
  return (
    <View style={{ gap: 6 }}>
      <Notice tone="error">{t(`lists.errors.${error}` as "lists.errors.trip_limit", { count })}</Notice>
      {error.endsWith("_limit") && <Button kind="plain" title={t("home.proCta")} onPress={() => router.push("/pro")} style={{ alignSelf: "flex-start" }} />}
    </View>
  );
}

export function LoadFailed({ words, onRetry }: { words?: string; onRetry(): void }) {
  const t = useTranslations();
  return (
    <View accessibilityRole="alert" style={{ gap: 12, alignItems: "flex-start" }}>
      <T>{words ?? t("lists.loadFailed")}</T>
      <Button kind="outline" title={t("panorama.retry")} onPress={onRetry} />
    </View>
  );
}

export function LoginLinks({ before }: { before?(): void }) {
  const t = useTranslations("account");
  const go = (to: "/login" | "/register") => () => {
    before?.();
    router.push(to);
  };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      <Button title={t("logIn")} onPress={go("/login")} />
      <Button kind="outline" title={t("create")} onPress={go("/register")} />
    </View>
  );
}

interface ListValues {
  name: string;
  start_date: string | null;
  days: number;
}

/** Name, and for a plan its dates. Used for making a list and for changing one. */
export function ListForm({ kind, initial, submit, error, busy, onSubmit }: { kind: List["kind"]; initial?: ListValues; submit: string; error?: string | null; busy?: boolean; onSubmit(values: ListValues): void }) {
  const t = useTranslations("lists");
  const { limits } = useLists();
  const pro = useAccount()?.pro;
  const form = useForm({ name: initial?.name ?? "", start: initial?.start_date ?? "", days: String(initial?.days ?? Math.min(3, limits.days)) }, { name: (v) => (v.trim() ? null : t("errors.name_required")) });
  const most = pro ? MAX_DAYS : Math.max(limits.days, initial?.days ?? 1);
  const days = Math.min(Number(form.values.days), most);
  return (
    <>
      {error && <ListError error={error} />}
      <Field label={t("name")} hint={initial ? undefined : t(kind === "trip" ? "planHint" : "collectionHint")} maxLength={80} {...form.bind("name")} />
      {kind === "trip" && (
        <>
          <DateField label={t("start")} value={form.values.start} optional onChange={(v) => form.set("start", v)} />
          <SelectField label={t("length")} hint={pro ? undefined : t("daysPro", { count: MAX_DAYS })} value={String(days)} options={Array.from({ length: most }, (_, i) => ({ value: String(i + 1), title: t("days", { count: i + 1 }) }))} onChange={(v) => form.set("days", v)} />
        </>
      )}
      <Button title={submit} busy={busy} onPress={() => form.valid() && onSubmit({ name: form.values.name.trim(), start_date: form.values.start || null, days })} />
    </>
  );
}

/** Makes a plan or collection, with places in it when some were chosen */
export function NewList({ kind, items = [], onCreated }: { kind: List["kind"]; items?: ListItem[]; onCreated(list: List): void }) {
  const t = useTranslations("lists");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ListForm
      kind={kind}
      submit={t(kind === "trip" ? "createPlan" : "createCollection")}
      busy={busy}
      error={error}
      onSubmit={async (values) => {
        setBusy(true);
        setError(null);
        const answer = await createList({ kind, items, ...values });
        setBusy(false);
        if ("error" in answer) setError(answer.error);
        else onCreated(answer.list);
      }}
    />
  );
}

function PlanRow({ list, place }: { list: List; place: Place }) {
  const t = useTranslations("lists");
  const c = useColors();
  const [day, setDay] = useState(() => Math.max(1, ...list.items.map((i) => i.day ?? 1)));
  const [choosing, setChoosing] = useState(false);
  const days = list.days ?? 1;
  const chosen = Math.min(day, days);
  const on = [...new Set(list.items.flatMap((i) => (i.place === place.id ? [i.day ?? 1] : [])))];
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, borderTopWidth: 1, borderColor: c.line, paddingVertical: 12 }}>
      <View style={{ flexGrow: 1, flexBasis: 130, flexShrink: 1 }}>
        <T>{list.name}</T>
        {on.length > 0 && (
          <T size="sm" tone="good">
            {on.map((d) => t("day", { number: d })).join(", ")}
          </T>
        )}
      </View>
      {days > 1 && (
        <Pressable accessibilityRole="button" accessibilityLabel={t("dayIn", { name: list.name })} accessibilityValue={{ text: t("day", { number: chosen }) }} onPress={() => setChoosing(true)} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14 }}>
          <T size="sm">{t("day", { number: chosen })}</T>
          <Icon name="chevron" size={14} color={c.muted} />
        </Pressable>
      )}
      <Button kind="outline" title={t("add")} accessibilityLabel={t("addToName", { name: list.name })} onPress={() => changeList(list.id, (l) => addItem(l, place.id, Math.min(chosen, l.days ?? 1)))} style={{ minHeight: 44 }} />
      {choosing && <SelectSheet label={t("dayIn", { name: list.name })} value={String(chosen)} options={Array.from({ length: days }, (_, i) => ({ value: String(i + 1), title: t("day", { number: i + 1 }) }))} onChange={(v) => setDay(Number(v))} onClose={() => setChoosing(false)} />}
    </View>
  );
}

/** Puts a place into plans and collections, old or new */
export function AddTo({ place, onClose }: { place: Place; onClose(): void }) {
  const t = useTranslations("lists");
  const c = useColors();
  const account = useAccount();
  const { lists, failed, errors, reload } = useLists();
  const [making, setMaking] = useState<List["kind"] | null>(null);
  const error = Object.values(errors).find(Boolean);
  const of = (kind: List["kind"]) => lists?.filter((l) => l.kind === kind) ?? [];
  const newButton = (kind: List["kind"]) => <Button kind="plain" icon="plus" title={t(kind === "trip" ? "newPlan" : "newCollection")} onPress={() => setMaking(kind)} style={{ alignSelf: "flex-start" }} />;

  return (
    <Sheet title={making ? t(making === "trip" ? "newPlan" : "newCollection") : place.name} onClose={onClose}>
      {account === null ? (
        <>
          <T tone="muted">{t("loginBody")}</T>
          <LoginLinks before={onClose} />
        </>
      ) : failed ? (
        <LoadFailed onRetry={reload} />
      ) : !lists ? (
        <Skeleton style={{ height: 160 }} />
      ) : making ? (
        <>
          <T tone="muted">{t("startsWith", { name: place.name })}</T>
          <NewList kind={making} items={[{ place: place.id, day: 1, note: "" }]} onCreated={() => setMaking(null)} />
        </>
      ) : (
        <>
          {error && <ListError error={error} />}
          <View>
            <H size="md">{t("plans")}</H>
            <View style={{ marginTop: 8 }}>
              {of("trip").map((l) => (
                <PlanRow key={l.id} list={l} place={place} />
              ))}
            </View>
            {newButton("trip")}
          </View>
          <View>
            <H size="md">{t("collections")}</H>
            {of("collection").map((l) => {
              const on = l.items.some((i) => i.place === place.id);
              return (
                <Pressable
                  key={l.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => changeList(l.id, (now) => (on ? removeItem(now, now.items.findIndex((i) => i.place === place.id)) : addItem(now, place.id)))}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
                >
                  <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: on ? c.primary : c.muted, backgroundColor: on ? c.primary : "transparent", alignItems: "center", justifyContent: "center" }}>{on && <Icon name="check" size={16} color={c.onPrimary} />}</View>
                  <T style={{ flex: 1 }}>{l.name}</T>
                </Pressable>
              );
            })}
            {newButton("collection")}
          </View>
        </>
      )}
    </Sheet>
  );
}

export function ListCard({ list }: { list: List }) {
  const t = useTranslations("lists");
  const c = useColors();
  const geo = useGeo();
  const dates = useDates();
  const photos = list.items.flatMap((i) => geo.place(i.place)?.img ?? []).slice(0, 3);
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/list/${list.id}`)} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
      <View style={{ flexDirection: "row", gap: 2, height: 128, borderRadius: 16, overflow: "hidden", backgroundColor: c.card }}>
        {photos.map((photo, i) => (
          <PlacePhoto key={`${i}${photo.src}`} photo={photo} alt="" width={i ? 330 : 500} style={{ flex: i ? 1 : 2, aspectRatio: undefined, borderRadius: 0 }} />
        ))}
      </View>
      <T size="lg" weight={500} style={{ marginTop: 10 }}>
        {list.name}
      </T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14 }}>
        {list.kind === "trip" && (
          <T size="sm" tone="muted">
            {dates(list)}
          </T>
        )}
        <T size="sm" tone="muted">
          {t("places", { count: list.items.length })}
        </T>
        {list.is_public && (
          <T size="sm" tone="good">
            {t("shared")}
          </T>
        )}
      </View>
    </Pressable>
  );
}
