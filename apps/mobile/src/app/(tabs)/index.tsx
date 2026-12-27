import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, LayoutAnimation, PanResponder, Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isRtl, type Locale } from "@worldlens/shared/locales";
import { selectionKey } from "@worldlens/shared/search";
import type { Country, Selection } from "@worldlens/shared/types";
import { Details, DetailsActions, DetailsTitle, pointOf } from "@/components/Details";
import { GlobeView, type GlobeHandle } from "@/components/GlobeView";
import { LayersSheet } from "@/components/LayersSheet";
import { Search } from "@/components/Search";
import { IconButton, T } from "@/components/ui";
import type { MapLayer } from "@/gl/globe";
import { useCities, useGeo } from "@/lib/catalogue";
import { useLocale, useTranslations } from "@/lib/i18n";
import { addRecent } from "@/lib/keep";
import { useProLayers } from "@/lib/pro-layers";
import { choose, useChosen } from "@/lib/selection";
import { NightSky, useColors } from "@/lib/theme";
import { useCalm } from "@/lib/use-calm";

const heightFor = (c: Country) => Math.min(9e6, Math.max(2.5e5, Math.sqrt(c.area) * 3300));

/** What is chosen, over the globe: half of the screen first, more of it on request */
function Panel({ selection, side, onHeight }: { selection: Selection; side: boolean; onHeight(points: number): void }) {
  const t = useTranslations();
  const c = useColors();
  const calm = useCalm();
  const { height } = useWindowDimensions();
  const [large, setLarge] = useState(false);
  const resize = (next: boolean) => {
    if (!calm) LayoutAnimation.configureNext(LayoutAnimation.create(220, "easeInEaseOut", "opacity"));
    setLarge(next);
  };
  const latest = useRef({ large, resize });
  useEffect(() => {
    latest.current = { large, resize };
  });
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dy < -24) latest.current.resize(true);
          else if (g.dy > 24) {
            if (latest.current.large) latest.current.resize(false);
            else choose(null);
          }
        },
      }),
    [],
  );
  return (
    <View
      onLayout={(e) => onHeight(side ? 0 : e.nativeEvent.layout.height)}
      style={[{ backgroundColor: c.base, borderColor: c.line, borderWidth: 1, overflow: "hidden" }, side ? { borderRadius: 22, flexShrink: 1 } : { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomWidth: 0, maxHeight: height * (large ? 0.78 : 0.44) }]}
    >
      <View {...(side ? {} : swipe.panHandlers)} style={{ paddingStart: 20, paddingEnd: 8, paddingBottom: 10 }}>
        {side ? (
          <View style={{ height: 14 }} />
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={t(large ? "app.smaller" : "app.larger")} onPress={() => resize(!large)} hitSlop={6} style={{ alignSelf: "center", padding: 8 }}>
            <View style={{ width: 44, height: 4, borderRadius: 2, backgroundColor: c.muted }} />
          </Pressable>
        )}
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
          <DetailsTitle selection={selection} onSelect={(s) => choose(s)} />
          <IconButton icon="close" label={t("panel.close")} solid={false} onPress={() => choose(null)} />
        </View>
      </View>
      <ScrollView key={selectionKey(selection)} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 18 }}>
        <Details selection={selection} onSelect={(s) => choose(s)} />
      </ScrollView>
      {selection.kind !== "country" && (
        <View style={{ borderTopWidth: 1, borderColor: c.line, padding: 12 }}>
          <DetailsActions selection={selection} />
        </View>
      )}
    </View>
  );
}

function Explorer() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const side = width >= 720;
  const geo = useGeo();
  const cities = useCities();
  const globe = useRef<GlobeHandle>(null);
  const { selection, still } = useChosen();
  const [covered, setCovered] = useState(0);
  const [layer, setLayer] = useState<MapLayer>("satellite");
  const [layersOpen, setLayersOpen] = useState(false);
  const extra = useProLayers();
  const key = selection && selectionKey(selection);

  useEffect(() => {
    const g = globe.current;
    if (!g) return;
    if (!selection) {
      g.outline(null);
      g.pin(null);
      setCovered(0);
      return;
    }
    if (selection.kind === "country") {
      const { n3, lat, lng, id } = selection.country;
      g.outline(n3);
      g.pin(null);
      if (!still) g.flyTo(lat, lng, heightFor(selection.country));
      addRecent(`c:${id}`);
      return;
    }
    const at = pointOf(selection);
    g.outline(null);
    g.pin(at);
    if (!still) g.flyTo(at.lat, at.lng, selection.kind === "city" ? 30000 : selection.kind === "place" ? 9000 : 60000);
    if (selection.kind === "place") addRecent(`p:${selection.place.id}`);
    // The key stands for the selection. Another language changes its names, not the place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // The back button of the phone closes the panel first.
  useEffect(() => {
    if (!focused || !key || Platform.OS !== "android") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      choose(null);
      return true;
    });
    return () => back.remove();
  }, [focused, key]);

  // The names follow the language when it changes while something is open.
  const shown = useMemo<Selection | null>(() => {
    if (selection?.kind === "country") return { kind: "country", country: geo.country(selection.country.id) ?? selection.country };
    if (selection?.kind === "place") return { kind: "place", place: geo.place(selection.place.id) ?? selection.place };
    return selection;
  }, [selection, geo]);

  return (
    <View style={{ flex: 1, backgroundColor: "#030816" }}>
      {focused && <StatusBar style="light" />}
      <GlobeView
        ref={globe}
        layer={layer}
        overlay={extra.overlay}
        places={geo.places}
        cities={cities}
        covered={covered}
        buttons={{ top: insets.top + 74, bottom: insets.top + 74 + 4 * 46 + 3 * 10, width: 64, left: isRtl(locale) }}
        onPickPlace={(id) => {
          const place = geo.place(id);
          if (place) choose({ kind: "place", place });
        }}
        onPickCity={(city) => choose({ kind: "city", city })}
        onPickSurface={({ n3, lat, lng }) => {
          const country = n3 ? geo.countries.find((c) => c.n3 === n3) : undefined;
          // The first touch opens the country; a second one inside it picks the exact point.
          if (country && !(selection?.kind === "country" && selection.country.id === country.id)) choose({ kind: "country", country });
          else choose({ kind: "point", lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) }, true);
        }}
      />

      <View pointerEvents="box-none" style={{ position: "absolute", top: insets.top + 8, start: 14, end: 14, bottom: side ? 14 : undefined, maxWidth: side ? 390 : undefined, gap: 12, zIndex: 5 }}>
        <Search floating onSelect={(s) => choose(s)} />
        {side && shown && <Panel key={key} selection={shown} side onHeight={setCovered} />}
      </View>

      <View pointerEvents="box-none" style={{ position: "absolute", end: 14, top: insets.top + 74, gap: 10 }}>
        <IconButton icon="layers" label={t("globe.layers")} on={layer !== "satellite" || extra.overlay !== null} onPress={() => setLayersOpen(true)} />
        <IconButton icon="plus" label={t("globe.zoomIn")} onPress={() => globe.current?.zoom(0.45)} />
        <IconButton icon="minus" label={t("globe.zoomOut")} onPress={() => globe.current?.zoom(1 / 0.45)} />
        <IconButton icon="home" label={t("globe.reset")} onPress={() => globe.current?.home()} />
      </View>

      <View pointerEvents="box-none" style={{ position: "absolute", start: 0, end: 0, bottom: 0 }}>
        <T size="xs" pointerEvents="none" style={{ alignSelf: "flex-end", color: "rgba(255,255,255,.8)", backgroundColor: "rgba(5,11,28,.6)", fontSize: 10, lineHeight: 14, paddingHorizontal: 6 }}>
          NASA GIBS, Sentinel-2 cloudless by EOX, Natural Earth
        </T>
        {!side && shown && <Panel key={key} selection={shown} side={false} onHeight={setCovered} />}
      </View>
      {layersOpen && <LayersSheet layer={layer} extra={extra} onLayer={setLayer} onClose={() => setLayersOpen(false)} />}
    </View>
  );
}

export default function GlobeScreen() {
  return (
    <NightSky>
      <Explorer />
    </NightSky>
  );
}
