import { Pressable, View } from "react-native";
import { useColors } from "@/lib/theme";
import { T } from "./ui";

/** One of several, each on its own line with a visible heading */
export function Radios<V extends string>({ label, hideLabel, value, options, onChange }: { label: string; hideLabel?: boolean; value: V; options: readonly { value: V; title: string }[]; onChange(value: V): void }) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      {!hideLabel && (
        <T size="sm" style={{ marginBottom: 4 }}>
          {label}
        </T>
      )}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.value)} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? c.primary : c.muted, alignItems: "center", justifyContent: "center" }}>{on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} />}</View>
            <T style={{ flex: 1 }}>{o.title}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
