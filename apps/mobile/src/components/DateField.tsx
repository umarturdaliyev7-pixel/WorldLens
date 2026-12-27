import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { useFormat } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { Icon } from "./icons";
import { Button, T } from "./ui";

export interface DateFieldProps {
  label: string;
  /** "2027-04-02", or empty */
  value: string;
  min?: string;
  max?: string;
  /** Whether it can be emptied again */
  optional?: boolean;
  onChange(value: string): void;
}

/** Days are plain dates without a time zone. The picker works with local time, so noon keeps it on the right day. */
const toDate = (day: string) => new Date(`${day}T12:00:00`);
const toDay = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

export function DateField({ label, value, min, max, optional, onChange }: DateFieldProps) {
  const c = useColors();
  const t = useTranslations("lists");
  const ta = useTranslations("account");
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const limits = { minimumDate: min ? toDate(min) : undefined, maximumDate: max ? toDate(max) : undefined };
  const now = value ? toDate(value) : new Date();
  return (
    <View style={{ gap: 6 }}>
      <T size="sm">{label}</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: value ? format.date(toDate(value)) : ta("countryNone") }}
        onPress={() => (Platform.OS === "android" ? DateTimePickerAndroid.open({ value: now, mode: "date", ...limits, onChange: (e, d) => e.type === "set" && d && onChange(toDay(d)) }) : setOpen(!open))}
        style={{ minHeight: 50, borderRadius: 25, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 }}
      >
        <T style={{ flex: 1 }} tone={value ? "text" : "muted"}>
          {value ? format.date(toDate(value)) : ta("countryNone")}
        </T>
        <Icon name="calendar" size={20} color={c.muted} />
      </Pressable>
      {open && <DateTimePicker value={now} mode="date" display="inline" themeVariant={c.dark ? "dark" : "light"} accentColor={c.primary} {...limits} onChange={(_, d) => d && onChange(toDay(d))} />}
      {optional && value ? <Button kind="plain" title={t("remove")} onPress={() => onChange("")} style={{ alignSelf: "flex-start", minHeight: 40 }} /> : null}
    </View>
  );
}
