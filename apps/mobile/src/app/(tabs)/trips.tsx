import { router } from "expo-router";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import type { List } from "@worldlens/shared/lists";
import { ListCard, LoadFailed, LoginLinks, NewList } from "@/components/lists";
import { Page } from "@/components/Page";
import { PlaceCard } from "@/components/PlaceCard";
import { Sheet } from "@/components/Sheet";
import { Button, flagOf, H, Skeleton, T } from "@/components/ui";
import { Journal } from "@/components/Visits";
import { useAccount, useLists } from "@/lib/account";
import { useGeo } from "@/lib/catalogue";
import { useTranslations } from "@/lib/i18n";
import { recent, savedPlaces, toggleSaved, useStore } from "@/lib/keep";
import { showOnGlobe } from "@/lib/selection";

function Section({ kind, lists }: { kind: List["kind"]; lists: List[] | null }) {
  const t = useTranslations("lists");
  const [adding, setAdding] = useState(false);
  const own = lists?.filter((l) => l.kind === kind);
  const add = t(kind === "trip" ? "newPlan" : "newCollection");
  return (
    <View style={{ gap: 14 }}>
      <View>
        <H size="xl">{t(kind === "trip" ? "plans" : "collections")}</H>
        <T tone="muted">{t(kind === "trip" ? "plansBody" : "collectionsBody")}</T>
      </View>
      {!own && <Skeleton style={{ height: 128, borderRadius: 16 }} />}
      {own?.map((l) => (
        <ListCard key={l.id} list={l} />
      ))}
      <Button kind={kind === "trip" ? "primary" : "outline"} icon="plus" title={add} disabled={!own} onPress={() => setAdding(true)} style={{ alignSelf: "flex-start" }} />
      {adding && (
        <Sheet title={add} onClose={() => setAdding(false)}>
          <NewList
            kind={kind}
            onCreated={(l) => {
              setAdding(false);
              router.push(`/list/${l.id}`);
            }}
          />
        </Sheet>
      )}
    </View>
  );
}

function Lists() {
  const t = useTranslations("lists");
  const account = useAccount();
  const { lists, failed, reload } = useLists();
  if (account === null)
    return (
      <View style={{ gap: 14 }}>
        <H size="xl">{t("both")}</H>
        <T tone="muted">{t("loginBody")}</T>
        <LoginLinks />
      </View>
    );
  if (failed) return <LoadFailed onRetry={reload} />;
  return (
    <>
      <Section kind="trip" lists={lists} />
      <Section kind="collection" lists={lists} />
    </>
  );
}

function Saved() {
  const t = useTranslations();
  const { width } = useWindowDimensions();
  const geo = useGeo();
  const places = useStore(savedPlaces).flatMap((id) => geo.place(id) ?? []);
  const columns = width >= 700 ? 4 : 2;
  return (
    <View>
      <H size="xl">{t("trips.savedTitle")}</H>
      {places.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -7, marginTop: 14 }}>
          {places.map((place) => (
            <PlaceCard key={place.id} place={place} width={width / columns} onRemove={() => toggleSaved(place.id)} style={{ width: `${100 / columns}%`, paddingHorizontal: 7, marginBottom: 18 }} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 14, marginTop: 4, alignItems: "flex-start" }}>
          <T tone="muted">{t("trips.savedEmpty")}</T>
          <Button title={t("hero.start")} onPress={() => router.navigate("/")} />
        </View>
      )}
    </View>
  );
}

function Recent() {
  const t = useTranslations();
  const geo = useGeo();
  const keys = useStore(recent);
  const items = keys.slice(0, 12).flatMap((key) => {
    const id = key.slice(2);
    if (key.startsWith("c:")) {
      const country = geo.country(id);
      return country ? [{ key, flag: id, name: country.name, open: () => showOnGlobe({ kind: "country", country }) }] : [];
    }
    const place = geo.place(id);
    return place ? [{ key, flag: place.country, name: place.name, open: () => showOnGlobe({ kind: "place", place }) }] : [];
  });
  return (
    <View style={{ gap: 12 }}>
      <H size="xl">{t("home.recentTitle")}</H>
      {items.length ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {items.map((i) => (
              <Button key={i.key} kind="outline" title={`${flagOf(i.flag)}  ${i.name}`} onPress={i.open} style={{ minHeight: 42 }} />
            ))}
          </View>
          <Button kind="plain" title={t("trips.clear")} onPress={() => recent.set(() => [])} style={{ alignSelf: "flex-start" }} />
        </>
      ) : (
        <T tone="muted">{t("home.recentEmpty")}</T>
      )}
    </View>
  );
}

export default function TripsScreen() {
  const t = useTranslations("trips");
  return (
    <Page tab>
      <H size="title">{t("title")}</H>
      <Journal />
      <Lists />
      <Saved />
      <Recent />
    </Page>
  );
}
