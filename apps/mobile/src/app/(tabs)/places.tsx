import { useDeferredValue, useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Switch, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { normalize, placesLike } from "@worldlens/shared/search";
import { CATEGORIES, REGIONS, type Place } from "@worldlens/shared/types";
import { PlaceCard } from "@/components/PlaceCard";
import { SelectSheet } from "@/components/SelectField";
import { Button, Field, flagOf, H, T } from "@/components/ui";
import { Icon } from "@/components/icons";
import { readershipPeriod, useCities, useGeo } from "@/lib/catalogue";
import { useFormat } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { showOnGlobe } from "@/lib/selection";
import { useColors } from "@/lib/theme";

const GAP = 14;
/** Fewer readers than this say nothing about a trend. */
const MIN_READERS = 8000;

function Shelf({ title, body, places }: { title: string; body: string; places: Place[] }) {
  if (!places.length) return null;
  return (
    <View style={{ marginTop: 26 }}>
      <H>{title}</H>
      <T size="sm" tone="muted" style={{ marginTop: 2 }}>
        {body}
      </T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginTop: 12 }} contentContainerStyle={{ paddingHorizontal: 18, gap: GAP }}>
        {places.map((p) => (
          <PlaceCard key={p.id} place={p} width={210} style={{ width: 210 }} />
        ))}
      </ScrollView>
    </View>
  );
}

export default function PlacesScreen() {
  const t = useTranslations();
  const c = useColors();
  const format = useFormat();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const columns = width >= 1000 ? 5 : width >= 700 ? 4 : width >= 520 ? 3 : 2;
  const geo = useGeo();
  const cities = useCities();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [region, setRegion] = useState("all");
  const [pano, setPano] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const query = normalize(useDeferredValue(name));
  const filtered = query !== "" || category !== "all" || region !== "all" || pano;

  const found = useMemo(
    () => {
      const like = placesLike(query, geo, cities);
      return geo.places.filter(
        (p) =>
          (category === "all" || p.category === category) &&
          (region === "all" || geo.country(p.country)?.region === region) &&
          (!pano || p.pano) &&
          (!like || like.has(p.id)),
      );
    },
    [geo, cities, category, region, pano, query],
  );
  const shelves = useMemo(
    () => ({
      trending: geo.places
        .filter((p) => p.views >= MIN_READERS && p.trend > 0)
        .sort((a, b) => b.trend - a.trend)
        .slice(0, 10),
      picks: geo.places.filter((p) => p.featured).slice(0, 10),
      countries: [...geo.countries].sort((a, b) => b.views - a.views).slice(0, 12),
    }),
    [geo],
  );
  const month = format.date(readershipPeriod()[1], { month: "long", year: "numeric", timeZone: "UTC" });
  const clear = () => {
    setName("");
    setCategory("all");
    setRegion("all");
    setPano(false);
  };

  const header = (
    <View style={{ paddingBottom: 14 }}>
      <H size="title">{t("list.title")}</H>
      <View style={{ marginTop: 14 }}>
        <Field label={t("list.name")} value={name} onChangeText={setName} autoCorrect={false} returnKeyType="search" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -18, marginTop: 14 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
        {(["all", ...CATEGORIES] as const).map((value) => {
          const on = value === category;
          return (
            <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setCategory(value)} style={{ minHeight: 42, justifyContent: "center", paddingHorizontal: 16, borderRadius: 21, borderWidth: 1, borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.card }}>
              <T size="sm" tone={on ? "onPrimary" : "text"}>
                {t(`categories.${value}`)}
              </T>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel={t("list.region")} accessibilityValue={{ text: t(`regions.${region}` as "regions.all") }} onPress={() => setChoosing(true)} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, marginTop: 6 }}>
        <Icon name="globe" size={18} color={c.muted} />
        <T style={{ flex: 1 }}>{t(`regions.${region}` as "regions.all")}</T>
        <Icon name="chevron" size={18} color={c.muted} />
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 }}>
        <Icon name="panorama" size={18} color={c.muted} />
        <T style={{ flex: 1 }}>{t("list.panorama")}</T>
        <Switch accessibilityLabel={t("list.panorama")} value={pano} onValueChange={setPano} trackColor={{ true: c.primary, false: c.line }} thumbColor={pano ? c.onPrimary : c.muted} />
      </View>
      {!filtered && (
        <>
          <Shelf title={t("home.picksTitle")} body={t("home.picksBody")} places={shelves.picks} />
          <Shelf title={t("home.trendingTitle")} body={t("home.trendingBody", { month })} places={shelves.trending} />
          <View style={{ marginTop: 26 }}>
            <H>{t("home.countriesTitle")}</H>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {shelves.countries.map((country) => (
                <Button key={country.id} kind="outline" title={`${flagOf(country.id)}  ${country.name}`} onPress={() => showOnGlobe({ kind: "country", country })} style={{ minHeight: 42 }} />
              ))}
            </View>
          </View>
          <H style={{ marginTop: 28 }}>{t("categories.all")}</H>
        </>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8, minHeight: 44 }}>
        <T tone="muted" accessibilityLiveRegion="polite">
          {found.length ? t("list.results", { count: found.length }) : t("list.none")}
        </T>
        {filtered && <Button kind="plain" title={t("list.clear")} onPress={clear} />}
      </View>
    </View>
  );
  return (
    <>
      <FlatList
        key={columns}
        data={found}
        numColumns={columns}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PlaceCard place={item} width={width / columns} style={{ width: (width - 36 - GAP * (columns - 1)) / columns, marginBottom: 20 }} />}
        columnWrapperStyle={{ gap: GAP }}
        ListHeaderComponent={header}
        initialNumToRender={6}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: insets.top + 18, paddingBottom: 24 }}
      />
      {choosing && <SelectSheet label={t("list.region")} value={region} options={(["all", ...REGIONS] as const).map((value) => ({ value, title: t(`regions.${value}`) }))} onChange={setRegion} onClose={() => setChoosing(false)} />}
    </>
  );
}
