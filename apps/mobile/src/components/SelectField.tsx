import { useDeferredValue, useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { matchRank, normalize } from "@worldlens/shared/search";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { Icon } from "./icons";
import { Sheet } from "./Sheet";
import { Field, Row, T } from "./ui";

interface Option {
  value: string;
  title: string;
}
/** A field whose value is chosen from a list. Long lists can be searched. */
export function SelectField({ label, value, options, hint, onChange }: { label: string; value: string; options: Option[]; hint?: string; onChange(value: string): void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const title = options.find((o) => o.value === value)?.title ?? "";
  return (
    <View style={{ gap: 6 }}>
      <T size="sm">{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: title }} onPress={() => setOpen(true)} style={{ minHeight: 50, borderRadius: 25, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <T style={{ flex: 1 }} numberOfLines={1}>
          {title}
        </T>
        <Icon name="chevron" size={18} color={c.muted} />
      </Pressable>
      {hint && (
        <T size="sm" tone="muted">
          {hint}
        </T>
      )}
      {open && <SelectSheet label={label} value={value} options={options} onClose={() => setOpen(false)} onChange={onChange} />}
    </View>
  );
}

export function SelectSheet({ label, value, options, onChange, onClose }: { label: string; value: string; options: Option[]; onChange(value: string): void; onClose(): void }) {
  const t = useTranslations("search");
  const [query, setQuery] = useState("");
  const words = normalize(useDeferredValue(query));
  const shown = useMemo(() => (words ? options.filter((o) => matchRank(o.title, words) !== null) : options), [options, words]);
  const chosen = options.findIndex((o) => o.value === value);
  return (
    <Sheet title={label} onClose={onClose} fixed>
      {options.length > 20 && <Field label={label} hideLabel value={query} onChangeText={setQuery} autoCorrect={false} />}
      <FlatList
        data={shown}
        keyExtractor={(o) => o.value}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={18}
        initialScrollIndex={!words && chosen > 10 ? chosen - 3 : undefined}
        getItemLayout={(_, index) => ({ length: 54, offset: 54 * index, index })}
        ListEmptyComponent={
          <T size="sm" tone="muted" style={{ paddingVertical: 12 }}>
            {t("empty", { query: query.trim() })}
          </T>
        }
        renderItem={({ item }) => (
          <Row
            title={item.title}
            chosen={item.value === value}
            onPress={() => {
              onChange(item.value);
              onClose();
            }}
          />
        )}
        style={{ marginHorizontal: -16 }}
      />
    </Sheet>
  );
}
