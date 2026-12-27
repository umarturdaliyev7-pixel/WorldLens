import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { totalMemory } from "expo-device";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { ActivityIndicator, AppState, PixelRatio, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import type { City, Place } from "@worldlens/shared/types";
import { Globe, type MapLayer, type Overlay } from "@/gl/globe";
import { pickLabels, type Label } from "@/gl/labels";
import { loadPicture } from "@/gl/picture";
import { borders, plainBorders } from "@/lib/catalogue";
import { useTranslations } from "@/lib/i18n";
import { globeLevel, globeStarts } from "@/lib/keep";
import { useCalm } from "@/lib/use-calm";
import { Fingers } from "./Fingers";
import { Button, FONT, T } from "./ui";

export interface GlobeHandle {
  flyTo(lat: number, lng: number, metres: number): void;
  zoom(factor: number): void;
  home(): void;
  /** Draws the border of a country */
  outline(n3: string | null): void;
  pin(at: { lat: number; lng: number } | null): void;
}

interface Props {
  ref?: Ref<GlobeHandle>;
  layer: MapLayer;
  overlay: Overlay | null;
  places: Place[];
  cities: City[];
  /** Points at the bottom that a panel covers */
  covered: number;
  /** The column of buttons at one side. No city name goes under it. */
  buttons: { top: number; bottom: number; width: number; left: boolean };
  onPickPlace(id: string): void;
  onPickCity(city: City): void;
  /** n3 is null over open water */
  onPickSurface(at: { n3: string | null; lat: number; lng: number }): void;
}

/** Pixels of the screen for one point of the layout. More than this many are not seen on a moving Earth. */
const PIXELS = PixelRatio.get();
const FINEST = 2.75;
/** The drawing has fewer pixels than the screen on a weak phone, and is stretched: 0 is the best picture. */
const LEVELS = [1, 0.8, 0.62];
const LAST = LEVELS.length - 1;
const densityOf = (level: number) => Math.min(PIXELS, FINEST) * LEVELS[level];
/** Milliseconds for one frame. Slower than this twice in a row, and the phone gets less to draw. */
const SLOW = 22;
/** So often may the app end while the globe starts. After that it opens without the globe. */
const TRIES = 3;

function firstLevel() {
  // The app ended the last time before the globe was there: as little as possible now.
  if (globeStarts.get() > 0) return LAST;
  const known = globeLevel.get();
  if (known >= 0) return Math.min(known, LAST);
  const memory = totalMemory ? totalMemory / 2 ** 30 : 8;
  if (memory < 2.2) return LAST;
  return memory < 3.3 || (Platform.OS === "android" && Number(Platform.Version) < 29) ? 1 : 0;
}

const ringsOf = (n3: string | null) => {
  const geometry = n3 ? borders().byCode(n3)?.geometry : undefined;
  if (!geometry) return [];
  return geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
};

export function GlobeView({ ref, layer, overlay, places, cities, covered, buttons, ...events }: Props) {
  const t = useTranslations("globe");
  const ta = useTranslations("app");
  const calm = useCalm();
  const globe = useRef<Globe | null>(null);
  const queue = useRef<((g: Globe) => void)[]>([]);
  const size = useRef({ width: 1, height: 1 });
  const [state, setState] = useState<"loading" | "ready" | "offline" | "failed">(() => (globeStarts.get() >= TRIES ? "failed" : "loading"));
  const [level, setLevel] = useState(firstLevel);
  const quality = useRef({ level, slow: 0 });
  const [labels, setLabels] = useState<Label[]>([]);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ layer, overlay, places, cities, covered, buttons, ...events });
  useEffect(() => {
    latest.current = { layer, overlay, places, cities, covered, buttons, ...events };
  });

  // Commands given before the globe exists run as soon as it does.
  const run = useCallback((fn: (g: Globe) => void) => {
    if (globe.current) fn(globe.current);
    else queue.current.push(fn);
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      flyTo: (lat, lng, metres) => run((g) => g.flyTo(lat, lng, metres)),
      zoom: (factor) => run((g) => g.zoom(factor)),
      home: () => run((g) => g.home()),
      outline: (n3) => run((g) => g.setOutline(ringsOf(n3))),
      pin: (at) => run((g) => g.setPin(at)),
    }),
    [run],
  );

  const write = useCallback(() => {
    const g = globe.current;
    if (!g) return;
    const { width, height } = size.current;
    const { cities, covered, buttons } = latest.current;
    const free = (x: number, y: number, half: number) => {
      if (x < 0 || x > width || y < buttons.top - 4 || y > height - covered - 28) return false;
      return y > buttons.bottom + 12 || (buttons.left ? x - half > buttons.width : x + half < width - buttons.width);
    };
    setLabels(pickLabels(cities, g.height, (lat, lng) => g.where(lat, lng), free));
  }, []);

  const show = useCallback((next: typeof state) => {
    if (next !== "loading") globeStarts.set(() => 0);
    setState(next);
  }, []);
  // Someone who leaves the app while the globe loads has not seen it fail.
  useEffect(() => {
    const listener = AppState.addEventListener("change", (now) => now === "background" && globeStarts.set(() => 0));
    return () => listener.remove();
  }, []);

  const pace = (milliseconds: number) => {
    const q = quality.current;
    q.slow = milliseconds > SLOW ? q.slow + 1 : 0;
    if (q.slow < 2 || q.level === LAST) return;
    quality.current = { level: q.level + 1, slow: 0 };
    globeLevel.set(() => q.level + 1);
    setLevel(q.level + 1);
  };
  useEffect(() => {
    const g = globe.current;
    if (!g) return;
    g.setQuality(densityOf(level), level);
    g.resize(size.current.width * densityOf(level), size.current.height * densityOf(level));
  }, [level]);

  /** The exact borders are read while nobody touches the globe. */
  const readFine = (g: Globe) => {
    if (globe.current !== g) return;
    if (!g.still) return void setTimeout(() => readFine(g), 500);
    const { coordinates } = borders().lines;
    setTimeout(() => globe.current === g && g.setFineBorders(coordinates), 50);
  };

  const begin = (gl: ExpoWebGLRenderingContext) => {
    globeStarts.set((n) => n + 1);
    // Android takes the drawing away from an app in the background and gives a new one afterwards.
    const old = globe.current;
    old?.close();
    try {
      const g = new Globe(gl, {
        layer: latest.current.layer,
        reducedMotion: Boolean(calm),
        density: densityOf(level),
        ease: level,
        load: loadPicture,
        onState: show,
        onMove: () => setLabels([]),
        onRest: write,
        onPace: pace,
      });
      globe.current = g;
      g.resize(gl.drawingBufferWidth, gl.drawingBufferHeight);
      if (old) g.takeOver(old);
      g.setMarks(latest.current.places);
      g.setOverlay(latest.current.overlay);
      g.setLift(latest.current.covered / 2);
      queue.current.splice(0).forEach((fn) => fn(g));
      // The first picture should not wait for the borders to be read.
      setTimeout(() => globe.current === g && g.setBorders(plainBorders().lines.coordinates), 60);
      setTimeout(() => readFine(g), 2500);
    } catch (e) {
      console.warn("The globe did not start.", (e as Error).message);
      show("failed");
    }
  };
  useEffect(
    () => () => {
      globe.current?.close();
      globe.current = null;
    },
    [attempt],
  );

  useEffect(() => globe.current?.setLayer(layer), [layer]);
  useEffect(() => globe.current?.setOverlay(overlay), [overlay]);
  useEffect(() => globe.current?.setMarks(places), [places]);
  useEffect(() => globe.current?.setLift(covered / 2), [covered]);
  useEffect(write, [cities, write]);

  const does = useMemo(
    () => ({
      hold: () => globe.current?.hold(),
      drag: (x: number, y: number, dx: number, dy: number) => globe.current?.drag(x, y, dx, dy),
      pinch: (scale: number, x: number, y: number) => globe.current?.pinch(scale, x, y),
      fling: (vx: number, vy: number) => globe.current?.fling(vx, vy),
      doubleTap: (x: number, y: number) => globe.current?.zoom(0.45, x, y),
      tap(x: number, y: number) {
        const g = globe.current;
        if (!g) return;
        const mark = g.markAt(x, y);
        if (mark) return latest.current.onPickPlace(mark.id);
        const at = g.groundAt(x, y);
        if (at) latest.current.onPickSurface({ n3: (borders().find(at.lat, at.lng)?.id as string | undefined) ?? null, ...at });
      },
    }),
    [],
  );

  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    Object.assign(size.current, { width: layout.width, height: layout.height });
    globe.current?.resize(layout.width * densityOf(level), layout.height * densityOf(level));
  };
  const share = densityOf(level) / PIXELS;

  if (state === "failed")
    return (
      <View style={[StyleSheet.absoluteFill, styles.middle]}>
        <T style={{ textAlign: "center", maxWidth: 320 }}>{ta("noGlobe")}</T>
        <Button kind="outline" title={t("retry")} onPress={() => (setState("loading"), setAttempt(attempt + 1))} style={{ marginTop: 16 }} />
      </View>
    );
  return (
    <View style={StyleSheet.absoluteFill} onLayout={measure}>
      {/* A smaller drawing that is stretched over the whole place */}
      {calm !== undefined && (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: `${share * 100}%`, height: `${share * 100}%`, transformOrigin: "0% 0%", transform: [{ scale: 1 / share }] }}>
          <GLView key={attempt} style={StyleSheet.absoluteFill} onContextCreate={begin} />
        </View>
      )}
      <Fingers does={does} accessible accessibilityRole="image" accessibilityLabel={t("label")} testID="globe" />
      {/* Positions come from the drawing, so they are counted from the left in every language. */}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { direction: "ltr" }]}>
        {labels.map((l) => (
          <Pressable key={`${l.city.lat},${l.city.lng}`} accessibilityRole="button" accessibilityLabel={l.city.name} hitSlop={8} onPress={() => events.onPickCity(l.city)} style={{ position: "absolute", left: l.x - l.half - 10, width: l.half * 2 + 20, top: l.y - 11, alignItems: "center" }}>
            <Text numberOfLines={1} allowFontScaling={false} style={[styles.name, l.city.capital && { fontFamily: FONT[600] }]}>
              {l.city.name}
            </Text>
          </Pressable>
        ))}
      </View>
      {state === "loading" && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle]}>
          <ActivityIndicator color="#ffcb7d" size="large" />
          <T style={{ marginTop: 14 }}>{t("loading")}</T>
        </View>
      )}
      {state === "offline" && (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.middle]}>
          <T style={{ textAlign: "center", maxWidth: 300 }}>{ta("mapOffline")}</T>
          <Button title={t("retry")} onPress={() => (setState("loading"), setAttempt(attempt + 1))} style={{ marginTop: 16 }} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { alignItems: "center", justifyContent: "center", padding: 32 },
  name: { color: "#fff", fontFamily: FONT[500], fontSize: 13, lineHeight: 22, textShadowColor: "rgba(5,11,28,.95)", textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
});
