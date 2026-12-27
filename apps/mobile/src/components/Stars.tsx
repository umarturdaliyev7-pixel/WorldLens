import { Pressable, View } from "react-native";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { Icon } from "./icons";

const FIVE = [1, 2, 3, 4, 5];

/** label: the same in words */
export function Stars({ value, label, size = 16 }: { value: number; label: string; size?: number }) {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: "row", gap: 1 }}>
      {FIVE.map((n) => (
        <Icon key={n} name="star" size={size} filled={n <= Math.round(value)} color={n <= Math.round(value) ? c.primary : c.line} />
      ))}
    </View>
  );
}

export function StarsField({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  const t = useTranslations("reviews");
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", marginStart: -8 }}>
      {FIVE.map((n) => (
        <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: n === value }} accessibilityLabel={t("star", { count: n })} onPress={() => onChange(n)} style={{ padding: 8 }}>
          <Icon name="star" size={34} filled={n <= value} color={n <= value ? c.primary : c.muted} />
        </Pressable>
      ))}
    </View>
  );
}
