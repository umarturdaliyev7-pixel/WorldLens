import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { formatCoordinates, parseCoordinates, type LatLng } from "@worldlens/shared/coordinates";
import { bearing } from "@worldlens/shared/panorama/geo";
import type { Panorama } from "@worldlens/shared/panorama/types";
import type { Place, Selection } from "@worldlens/shared/types";
import { Page } from "@/components/Page";
import { PanoramaView, type PanoramaHandle } from "@/components/PanoramaView";
import { PlaceCard } from "@/components/PlaceCard";
import { SatelliteStill } from "@/components/SatelliteStill";
import { Search } from "@/components/Search";
import { Button, H, IconButton, PlacePhoto, T } from "@/components/ui";
import { useGeo } from "@/lib/catalogue";
import { useFormat } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { openLink } from "@/lib/links";
import { findPanoramas, googleStreetView, panoramaKey, provider, type Found } from "@/lib/panorama";
import { showOnGlobe } from "@/lib/selection";
import { NightSky, useColors } from "@/lib/theme";

type Target = LatLng & { key: string; place: Place | null };
const INK = "rgba(5,11,28,.72)";

/** Metres rounded the way a person would say them */
function useNear() {
  const format = useFormat();
  return (metres: number) => format.distance(metres < 995 ? Math.max(5, Math.round(metres / 5) * 5) / 1000 : metres / 1000);
}

function Nearby({ items, current, onOpen }: { items: Panorama[]; current: string | null; onOpen(p: Panorama): void }) {
  const t = useTranslations("panorama");
  const c = useColors();
  const near = useNear();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("nearby")} contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}>
      {items.map((p) => {
        const on = panoramaKey(p) === current;
        return (
          <Pressable key={panoramaKey(p)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={t("open", { distance: near(p.distance), source: provider(p.provider)?.name ?? "" })} onPress={() => onOpen(p)} style={{ width: 108, height: 64, borderRadius: 10, overflow: "hidden", borderWidth: 2, borderColor: on ? c.primary : c.line, backgroundColor: c.card }}>
            {p.thumb && <Image source={p.thumb} accessible={false} contentFit="cover" style={{ flex: 1 }} />}
            <T size="xs" style={{ position: "absolute", start: 0, end: 0, bottom: 0, color: "#fff", backgroundColor: INK, paddingHorizontal: 6 }}>
              {near(p.distance)}
            </T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Real 360° photos of one spot */
function Scene({ target, found, first }: { target: Target; found: Found; first: Panorama }) {
  const t = useTranslations();
  const c = useColors();
  const format = useFormat();
  const near = useNear();
  const insets = useSafeAreaInsets();
  const view = useRef<PanoramaHandle>(null);
  const [current, setCurrent] = useState(first);
  const [heading, setHeading] = useState(0);
  const [bare, setBare] = useState(false);
  const [motion, setMotion] = useState(false);
  const [stepFailed, setStepFailed] = useState(false);
  const moving = useRef<AbortController | null>(null);
  const source = provider(current.provider);

  const open = useCallback((p: Panorama) => {
    moving.current?.abort();
    setStepFailed(false);
    setCurrent(p);
  }, []);
  const go = async (id: string) => {
    moving.current?.abort();
    const job = (moving.current = new AbortController());
    try {
      const next = await source?.get(id, target, AbortSignal.any([job.signal, AbortSignal.timeout(15000)]));
      if (job.signal.aborted) return;
      if (next) open(next);
      else setStepFailed(true);
    } catch {
      if (!job.signal.aborted) setStepFailed(true);
    }
  };
  useEffect(() => () => moving.current?.abort(), []);

  // The neighbours of a search result are known to this source only after asking for the panorama itself.
  useEffect(() => {
    if (current.provider !== "mapillary" || current.prev || current.next) return;
    const job = new AbortController();
    source?.get(current.id, target, job.signal).then(
      (p) => p && (p.prev || p.next) && setCurrent((now) => (now.id === p.id ? p : now)),
      () => {},
    );
    return () => job.abort();
  }, [current, source, target]);

  const away = current.distance > 8 ? near(current.distance) : null;
  const date = current.date && format.date(current.date, { year: "numeric", month: "long", timeZone: "UTC" });
  const taken = away && date ? t("panorama.awayTaken", { distance: away, date }) : away ? t("panorama.away", { distance: away }) : date ? t("panorama.taken", { date }) : null;
  const name = target.place?.name ?? formatCoordinates(target.lat, target.lng);
  return (
    <View style={{ flex: 1, backgroundColor: "#040a1a" }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" hidden={bare} />
      <PanoramaView
        ref={view}
        pano={current}
        lookAt={current.heading !== null && current.distance > 8 ? bearing(current, target) : null}
        motion={motion}
        onHeading={(d) => setHeading((old) => (Math.abs(old - d) < 0.5 ? old : d))}
        onTap={() => setBare((b) => !b)}
      />
      {/* A touch hides everything but the photo, and brings it back. */}
      {!bare && (
        <>
          <View pointerEvents="box-none" style={{ position: "absolute", top: 0, start: 0, end: 0, paddingTop: insets.top + 8, paddingStart: 14, paddingEnd: 72, flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
            <IconButton icon="close" label={t("panel.close")} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
            <View pointerEvents="none" style={{ flexShrink: 1, borderRadius: 16, backgroundColor: INK, paddingHorizontal: 14, paddingVertical: 7 }}>
              <H numberOfLines={2}>{name}</H>
              {taken && <T size="sm">{taken}</T>}
            </View>
          </View>
          <View pointerEvents="box-none" style={{ position: "absolute", end: 14, top: insets.top + 8, gap: 10 }}>
            <IconButton icon="plus" label={t("globe.zoomIn")} onPress={() => view.current?.zoom(1)} />
            <IconButton icon="minus" label={t("globe.zoomOut")} onPress={() => view.current?.zoom(-1)} />
            {current.heading !== null && (
              <Pressable accessibilityRole="button" accessibilityLabel={t("panorama.north", { degrees: Math.round(heading) % 360 })} onPress={() => view.current?.faceNorth()} style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: "center", justifyContent: "center" }}>
                <Svg width={28} height={28} viewBox="0 0 24 24" style={{ transform: [{ rotate: `${-heading}deg` }] }}>
                  <Path d="M12 2.500 15.500 12h-7Z" fill={c.primary} />
                  <Path d="M12 21.500 8.500 12h7Z" fill={c.muted} />
                </Svg>
              </Pressable>
            )}
            <IconButton icon="phone" label={t("app.motion")} on={motion} onPress={() => setMotion(!motion)} />
            <IconButton
              icon="globe"
              label={t("panel.openGlobe")}
              onPress={() => showOnGlobe(target.place ? { kind: "place", place: target.place } : { kind: "point", lat: target.lat, lng: target.lng })}
            />
          </View>
          <View pointerEvents="box-none" style={{ position: "absolute", start: 0, end: 0, bottom: 0, paddingBottom: insets.bottom + 6, gap: 8 }}>
            {stepFailed && (
              <View accessibilityRole="alert" style={{ alignSelf: "center", borderRadius: 18, backgroundColor: c.card, paddingHorizontal: 16, paddingVertical: 8 }}>
                <T size="sm">{t("panorama.stepFailed")}</T>
              </View>
            )}
            {(current.prev || current.next) && (
              <View pointerEvents="box-none" style={{ flexDirection: "row", justifyContent: "center", gap: 10 }}>
                {current.prev && <Button kind="outline" title={t("panorama.previous")} onPress={() => go(current.prev!)} style={{ backgroundColor: c.card }} />}
                {current.next && <Button kind="outline" title={t("panorama.next")} onPress={() => go(current.next!)} style={{ backgroundColor: c.card }} />}
              </View>
            )}
            {found.nearby.length > 1 && <Nearby items={found.nearby} current={panoramaKey(current)} onOpen={open} />}
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 14, paddingHorizontal: 14, backgroundColor: INK }}>
              <T size="xs" accessibilityRole="link" onPress={() => openLink(current.page)} style={{ color: "#fff", paddingVertical: 6 }}>
                {[current.by, current.license, source?.name].filter(Boolean).join(", ")}
              </T>
              <T size="xs" accessibilityRole="link" onPress={() => openLink(googleStreetView(target))} style={{ color: "#fff", paddingVertical: 6 }}>
                {t("app.streetView")}
              </T>
            </View>
          </View>
        </>
      )}
    </View>
  );
}

/** Nothing close enough: say so, show the spot from above, and offer what there is. */
function Nothing({ target, found, onRetry, onOpen }: { target: Target; found: Found; onRetry(): void; onOpen(p: Panorama): void }) {
  const t = useTranslations();
  const name = target.place?.name ?? formatCoordinates(target.lat, target.lng);
  const silent = found.failed.map((id) => provider(id)?.name);
  return (
    <Page gap={18}>
      <H size="title">{name}</H>
      <T>{found.failed.length && !found.nearby.length ? t("panorama.searchFailed", { sources: silent.join(", ") }) : t("panorama.none")}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {found.failed.length > 0 && <Button title={t("panorama.retry")} onPress={onRetry} />}
        <Button kind="outline" title={t("app.streetView")} onPress={() => openLink(googleStreetView(target))} />
      </View>
      {found.nearby.length > 0 && (
        <View style={{ gap: 10 }}>
          <H size="md">{t("panorama.closest")}</H>
          <View style={{ marginHorizontal: -18 }}>
            <Nearby items={found.nearby} current={null} onOpen={onOpen} />
          </View>
        </View>
      )}
      <SatelliteStill lat={target.lat} lng={target.lng} alt={t("panorama.fromAbove", { name })} />
      {target.place && <PlacePhoto photo={target.place.img} alt={target.place.name} width={960} credit style={{ borderRadius: 16 }} />}
    </Page>
  );
}

function Picker() {
  const t = useTranslations("panorama");
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const columns = width >= 1000 ? 5 : width >= 700 ? 4 : width >= 520 ? 3 : 2;
  const places = useGeo().places.filter((p) => p.pano);
  const go = (s: Selection) => {
    if (s.kind === "place") return router.push({ pathname: "/panorama", params: { place: s.place.id } });
    const at = s.kind === "country" ? s.country : s.kind === "city" ? s.city : s;
    router.push({ pathname: "/panorama", params: { at: `${at.lat},${at.lng}` } });
  };
  return (
    <FlatList
      key={columns}
      data={places}
      numColumns={columns}
      keyExtractor={(p) => p.id}
      initialNumToRender={6}
      windowSize={7}
      keyboardShouldPersistTaps="handled"
      columnWrapperStyle={{ gap: 14 }}
      contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      ListHeaderComponent={
        <View style={{ gap: 16, paddingBottom: 16 }}>
          <T tone="muted">{t("intro")}</T>
          <Search onSelect={go} />
          {places.length > 0 && <H style={{ marginTop: 10 }}>{t("known")}</H>}
        </View>
      }
      renderItem={({ item }) => <PlaceCard place={item} width={width / columns} onPress={() => go({ kind: "place", place: item })} style={{ width: (width - 36 - 14 * (columns - 1)) / columns, marginBottom: 20 }} />}
    />
  );
}

type Result = { key: string; found: Found; first: Panorama | null };

/** place: id of a place, at: "lat,lng". With neither of them the person chooses where to stand. */
export default function PanoramaScreen() {
  const t = useTranslations("panorama");
  const c = useColors();
  const { place: placeId, at } = useLocalSearchParams<{ place?: string; at?: string }>();
  const geo = useGeo();
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const target = useMemo<Target | null>(() => {
    const place = placeId ? geo.place(placeId) : undefined;
    if (place) return { key: place.id, lat: place.lat, lng: place.lng, place };
    const point = parseCoordinates(at ?? "");
    return point && { key: at!, ...point, place: null };
  }, [placeId, at, geo]);
  const key = target && `${target.key}#${attempt}`;

  useEffect(() => {
    if (!target || !key) return;
    const job = new AbortController();
    findPanoramas(target, job.signal).then(
      (found) => setResult({ key, found, first: found.best }),
      () => {}, // only when the person has already moved on
    );
    return () => job.abort();
    // The key stands for the target: a newer catalogue must not start the search again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!target) return <Picker />;
  if (result?.key !== key)
    return (
      <View accessibilityLiveRegion="polite" style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, padding: 24 }}>
        <ActivityIndicator color={c.primary} />
        <T>{t("searching")}</T>
      </View>
    );
  const { found, first } = result;
  if (!first) return <Nothing target={target} found={found} onRetry={() => setAttempt((n) => n + 1)} onOpen={(p) => setResult({ ...result, first: p })} />;
  return (
    <NightSky>
      <Scene key={result.key} target={target} found={found} first={first} />
    </NightSky>
  );
}
