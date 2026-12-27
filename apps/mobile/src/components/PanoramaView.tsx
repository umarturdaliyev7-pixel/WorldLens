import { totalMemory } from "expo-device";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { DeviceMotion } from "expo-sensors";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { ActivityIndicator, PixelRatio, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import type { Panorama } from "@worldlens/shared/panorama/types";
import { loadPano } from "@/gl/pano-picture";
import { phoneLook, Sphere } from "@/gl/sphere";
import { useTranslations } from "@/lib/i18n";
import { panoramaKey } from "@/lib/panorama";
import { useColors } from "@/lib/theme";
import { useCalm } from "@/lib/use-calm";
import { Fingers } from "./Fingers";
import { Button, T } from "./ui";

export interface PanoramaHandle {
  zoom(step: 1 | -1): void;
  faceNorth(): void;
}
/** Pixels for one point of the layout. Not measured: the drawing surface may be ready before the layout is known. */
const DENSITY = PixelRatio.get();
/** The full pictures are up to 60 million pixels. Phones with little memory keep the small ones. */
const ROOMY = totalMemory === null || totalMemory > 3e9;

/** motion: the view follows the phone. lookAt: compass direction to face when the panorama opens */
export function PanoramaView({ ref, pano, lookAt, motion, onHeading, onTap }: { ref?: Ref<PanoramaHandle>; pano: Panorama; lookAt: number | null; motion: boolean; onHeading(degrees: number): void; onTap(): void }) {
  const t = useTranslations("panorama");
  const ta = useTranslations("app");
  const c = useColors();
  const calm = useCalm();
  const [sphere, setSphere] = useState<Sphere | null>(null);
  const [state, setState] = useState<{ key: string; status: "ready" | "failed" } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${panoramaKey(pano)}:${attempt}`;
  const status = state?.key === key ? state.status : "loading";
  const latest = useRef({ onHeading, onTap });
  useEffect(() => {
    latest.current = { onHeading, onTap };
  });
  useImperativeHandle(ref, () => ({ zoom: (step) => sphere?.zoom(step), faceNorth: () => sphere?.faceNorth() }), [sphere]);

  const begin = useCallback(
    (gl: ExpoWebGLRenderingContext) => {
      try {
        const s = new Sphere(gl, { density: DENSITY, reducedMotion: Boolean(calm), onHeading: (d) => latest.current.onHeading(d) });
        s.resize(gl.drawingBufferWidth, gl.drawingBufferHeight);
        setSphere(s);
      } catch (e) {
        console.warn("The panorama viewer did not start.", (e as Error).message);
        setState({ key, status: "failed" });
      }
    },
    // The key only matters for a failure at the very start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calm],
  );
  useEffect(() => () => sphere?.close(), [sphere]);

  // The small picture appears at once, the full one replaces it when it has arrived.
  useEffect(() => {
    if (!sphere) return;
    let live = true;
    const small = pano.images[0];
    const full = pano.images.at(-1);
    void (async () => {
      const put = async (url: string) => {
        const picture = await loadPano(url, sphere.widest);
        if (live) sphere.put(picture);
      };
      try {
        let rest = full !== small && ROOMY ? full : undefined;
        try {
          await put(small);
        } catch (e) {
          if (!full || full === small) throw e;
          await put(full);
          rest = undefined;
        }
        if (!live) return;
        sphere.place(pano, lookAt);
        setState({ key, status: "ready" });
        if (rest) await put(rest).catch(() => {}); // the small picture simply stays
      } catch (e) {
        console.warn("The panorama did not load.", (e as Error).message);
        if (live) setState({ key, status: "failed" });
      }
    })();
    return () => {
      live = false;
    };
    // The key stands for the panorama and the attempt; lookAt belongs to that panorama.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sphere, key]);

  useEffect(() => {
    if (!motion || !sphere) return;
    DeviceMotion.setUpdateInterval(33);
    const listener = DeviceMotion.addListener(({ rotation }) => rotation && sphere.follow(phoneLook(rotation)));
    return () => {
      listener.remove();
      sphere.follow(null);
    };
  }, [motion, sphere]);

  const does = useMemo(
    () => ({
      hold: () => sphere?.hold(),
      drag: (_x: number, _y: number, dx: number, dy: number) => sphere?.drag(dx, dy),
      pinch: (scale: number) => sphere?.pinch(scale),
      fling: (vx: number, vy: number) => sphere?.fling(vx, vy),
      doubleTap: () => sphere?.zoom(1),
      tap: () => latest.current.onTap(),
    }),
    [sphere],
  );
  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => sphere?.resize(layout.width * DENSITY, layout.height * DENSITY);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: "#040a1a" }]} onLayout={measure}>
      {calm !== undefined && <GLView style={StyleSheet.absoluteFill} onContextCreate={begin} />}
      <Fingers does={does} accessible accessibilityRole="image" accessibilityLabel={ta("viewer")} testID="panorama" />
      {status === "loading" && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 22, backgroundColor: c.card, paddingHorizontal: 18, paddingVertical: 10 }}>
            <ActivityIndicator color={c.primary} />
            <T size="sm">{t("loading")}</T>
          </View>
        </View>
      )}
      {status === "failed" && (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", gap: 14, padding: 32 }]}>
          <T style={{ textAlign: "center" }}>{t("failed")}</T>
          <Button title={t("retry")} onPress={() => setAttempt((n) => n + 1)} />
        </View>
      )}
    </View>
  );
}
