import { Image, type ImageProps } from "expo-image";
import { useEffect, useRef, type ComponentRef, type ReactNode, type Ref } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View, type PressableProps, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import type { Photo } from "@worldlens/shared/types";
import { useTranslations } from "@/lib/i18n";
export { flagOf } from "@/lib/flag";
import { useColors, type Colors } from "@/lib/theme";
import { Icon, type IconName } from "./icons";

export const FONT = { 400: "Geologica_400Regular", 500: "Geologica_500Medium", 600: "Geologica_600SemiBold" } as const;
const SIZES = { xs: [12, 17], sm: [14, 20], md: [16, 24], lg: [18, 25], xl: [22, 29], title: [28, 35] } as const;
type Tone = "text" | "muted" | "primary" | "onPrimary" | "error" | "good";

interface TProps extends TextProps {
  size?: keyof typeof SIZES;
  weight?: keyof typeof FONT;
  tone?: Tone;
  style?: StyleProp<TextStyle>;
}
export function T({ size = "md", weight = 400, tone = "text", style, ...rest }: TProps) {
  const c = useColors();
  const [fontSize, lineHeight] = SIZES[size];
  return <Text {...rest} style={[{ fontFamily: FONT[weight], fontSize, lineHeight, color: c[tone], textAlign: "auto" }, style]} />;
}
/** Headings are found by screen readers. */
export const H = (p: TProps) => <T accessibilityRole="header" size="lg" weight={500} {...p} />;

const press = (c: Colors, base: StyleProp<ViewStyle>, disabled?: boolean | null) => ({ pressed }: { pressed: boolean }) => [base, { opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }];

interface ButtonProps extends Omit<PressableProps, "children" | "style"> {
  title: string;
  kind?: "primary" | "outline" | "plain" | "danger";
  icon?: IconName;
  filled?: boolean;
  busy?: boolean;
  grow?: boolean;
  style?: StyleProp<ViewStyle>;
}
export function Button({ title, kind = "primary", icon, filled, busy, grow, disabled, onPress, style, ...rest }: ButtonProps) {
  const c = useColors();
  const ink = kind === "primary" ? c.onPrimary : kind === "danger" ? c.error : kind === "plain" ? c.primary : c.text;
  const box: ViewStyle = { minHeight: 48, borderRadius: 24, paddingHorizontal: kind === "plain" ? 4 : 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: kind === "primary" ? c.primary : "transparent", borderWidth: kind === "outline" || kind === "danger" ? 1 : 0, borderColor: kind === "danger" ? c.error : c.line, ...(grow && { flex: 1 }) };
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(busy) }} disabled={disabled || busy} onPress={onPress} {...rest} style={press(c, [box, style], disabled)}>
      {busy ? <ActivityIndicator size="small" color={ink} /> : icon && <Icon name={icon} size={18} color={ink} filled={filled} />}
      <T weight={500} size="sm" style={{ color: ink, flexShrink: 1, textAlign: "center" }}>
        {title}
      </T>
    </Pressable>
  );
}

/** A round button with a picture. label is read aloud. */
export function IconButton({ icon, label, onPress, on, color, style, size = 46, solid = true, ...rest }: { icon: IconName; label: string; on?: boolean; color?: string; size?: number; solid?: boolean; style?: StyleProp<ViewStyle> } & Omit<PressableProps, "style" | "children">) {
  const c = useColors();
  const box: ViewStyle = { width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", ...(solid && { backgroundColor: on ? c.primary : c.card, borderWidth: 1, borderColor: on ? c.primary : c.line }) };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on, disabled: Boolean(rest.disabled) }} hitSlop={6} onPress={onPress} {...rest} style={press(c, [box, style], rest.disabled)}>
      <Icon name={icon} size={20} color={color ?? (on && solid ? c.onPrimary : c.text)} />
    </Pressable>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  /** The label is only read aloud, because the heading already says it */
  hideLabel?: boolean;
  hint?: string;
  error?: string | null;
  /** Something at the end of the field */
  end?: ReactNode;
}
export function Field({ label, hideLabel, hint, error, end, style, multiline, ref, ...input }: FieldProps & { ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {!hideLabel && <T size="sm">{label}</T>}
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 50, borderRadius: multiline ? 16 : 25, borderWidth: 1, borderColor: error ? c.error : c.line, backgroundColor: c.card, paddingHorizontal: 18 }}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error || hint}
          placeholderTextColor={c.muted}
          selectionColor={c.primary}
          multiline={multiline}
          {...input}
          style={[{ flex: 1, fontFamily: FONT[400], fontSize: 16, color: c.text, paddingVertical: 12, minWidth: 0, ...(multiline && { minHeight: 96, textAlignVertical: "top" }) }, style]}
        />
        {end}
      </View>
      {(error || hint) && (
        <T size="sm" tone={error ? "error" : "muted"} accessibilityLiveRegion={error ? "polite" : "none"}>
          {error || hint}
        </T>
      )}
    </View>
  );
}

/** One of several, as a row of round labels */
export function Choices<V extends string>({ label, options, value, onChange, style }: { label: string; options: readonly { value: V; title: string }[]; value: V; onChange(value: V): void; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[{ flexDirection: "row", flexWrap: "wrap", gap: 8 }, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.value)} style={press(c, { minHeight: 42, justifyContent: "center", paddingHorizontal: 16, borderRadius: 21, borderWidth: 1, borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.card })}>
            <T size="sm" tone={on ? "onPrimary" : "text"}>
              {o.title}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A line of a menu or a list of settings */
export function Row({ title, detail, icon, onPress, danger, chosen, badge }: { title: string; detail?: string; icon?: IconName; danger?: boolean; chosen?: boolean; badge?: number; onPress?(): void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} accessibilityState={chosen === undefined ? undefined : { selected: chosen }} onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: pressed ? c.chip : "transparent" })}>
      {icon && <Icon name={icon} size={20} color={danger ? c.error : c.muted} />}
      <View style={{ flex: 1 }}>
        <T tone={danger ? "error" : "text"}>{title}</T>
        {detail ? (
          <T size="sm" tone="muted">
            {detail}
          </T>
        ) : null}
      </View>
      {badge ? (
        <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: c.primary, alignItems: "center", justifyContent: "center" }}>
          <T size="xs" weight={600} tone="onPrimary">
            {badge}
          </T>
        </View>
      ) : null}
      {chosen && <Icon name="check" size={20} color={c.primary} />}
    </Pressable>
  );
}
/** Rows that belong together */
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[{ borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, overflow: "hidden" }, style]}>{children}</View>;
}
export const Line = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: useColors().line, marginHorizontal: 16 }} />;

export function Notice({ tone, children }: { tone: "error" | "good"; children: ReactNode }) {
  const c = useColors();
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ borderRadius: 14, borderWidth: 1, borderColor: c[tone], paddingHorizontal: 16, paddingVertical: 12 }}>
      <T size="sm" tone={tone}>
        {children}
      </T>
    </View>
  );
}

export function Chip({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={{ borderRadius: 14, backgroundColor: c.chip, paddingHorizontal: 12, paddingVertical: 4 }}>
      <T size="sm">{children}</T>
    </View>
  );
}

/** The place of something that is still loading */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const glow = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([0.9, 0.45].map((toValue) => Animated.timing(glow, { toValue, duration: 800, useNativeDriver: true }))));
    loop.start();
    return () => loop.stop();
  }, [glow]);
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ backgroundColor: c.line, borderRadius: 8, height: 16, opacity: glow }, style]} />;
}

/** Wikimedia makes smaller copies of its photos: a phone does not need the big one for a small card. */
export function photoOf(photo: Photo, width: number): string {
  if (!/wikimedia\.org\/.*\/\d+px-/.test(photo.src)) return photo.src;
  const size = [330, 500, 960, 1280].find((w) => w >= width) ?? 1280;
  return size >= photo.w ? photo.src : photo.src.replace(/\/(\d+)px-/, `/${size}px-`);
}

export function PlacePhoto({ photo, alt, width, credit, pano, style, ...rest }: { photo: Photo; alt: string; width: number; credit?: boolean; pano?: boolean; style?: StyleProp<ViewStyle> } & Omit<ImageProps, "source" | "style">) {
  const t = useTranslations("panel");
  const c = useColors();
  return (
    <View style={[{ aspectRatio: 4 / 3, borderRadius: 12, overflow: "hidden", backgroundColor: c.chip }, style]}>
      <Image source={photoOf(photo, width)} accessibilityLabel={alt} accessible={Boolean(alt)} contentFit="cover" transition={150} style={StyleSheet.absoluteFill} {...rest} />
      {pano && (
        <View style={{ position: "absolute", top: 6, start: 6, borderRadius: 11, backgroundColor: "rgba(5,11,28,.78)", paddingHorizontal: 9, paddingVertical: 2 }}>
          <T size="xs" style={{ color: "#fff" }}>
            360°
          </T>
        </View>
      )}
      {credit && (
        <View style={{ position: "absolute", bottom: 0, start: 0, end: 0, backgroundColor: "rgba(5,11,28,.68)", paddingHorizontal: 10, paddingVertical: 3 }}>
          <T size="xs" numberOfLines={1} style={{ color: "#fff" }}>
            {t("photoBy", { author: photo.by, license: photo.license })}
          </T>
        </View>
      )}
    </View>
  );
}
