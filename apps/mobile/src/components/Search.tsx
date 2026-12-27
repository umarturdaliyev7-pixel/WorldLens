import { useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { BackHandler, Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { formatCoordinates } from "@worldlens/shared/coordinates";
import { prepareSearch, search, selectionKey } from "@worldlens/shared/search";
import type { Place, Selection } from "@worldlens/shared/types";
import { useCities, useGeo } from "@/lib/catalogue";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { Icon } from "./icons";
import { flagOf, FONT, IconButton, T } from "./ui";

interface Props {
  onSelect(s: Selection): void;
  /** What the field is for, when it is not the main search */
  label?: string;
  /** Search only for places, with this label, and offer these before anything is typed */
  places?: { label: string; suggest: Place[] };
  autoFocus?: boolean;
  /** The results lie over the page instead of pushing it down */
  floating?: boolean;
}

export function Search({ onSelect, label, places, autoFocus, floating }: Props) {
  const t = useTranslations("search");
  const tc = useTranslations("panel");
  const c = useColors();
  const geo = useGeo();
  const cities = useCities();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(Boolean(autoFocus));
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const words = useDeferredValue(query.trim());
  // Reading all names takes a weak phone a moment: before the first letter is typed, not after it.
  useEffect(() => {
    const later = setTimeout(() => prepareSearch(geo.countries, geo.places, cities), 1500);
    return () => clearTimeout(later);
  }, [geo, cities]);

  const results = useMemo<Selection[]>(() => {
    if (!words) return places?.suggest.map((place) => ({ kind: "place", place })) ?? [];
    return places ? search(words, { places: geo.places, countries: [] }, []).filter((s) => s.kind === "place") : search(words, geo, cities);
  }, [words, geo, cities, places]);
  const expanded = open && (words.length > 0 || results.length > 0);

  const close = () => {
    setOpen(false);
    field.current?.blur();
    Keyboard.dismiss();
  };
  useEffect(() => {
    if (!open || !floating || Platform.OS !== "android") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [open, floating]);

  const choose = (s: Selection | undefined) => {
    if (!s) return;
    setQuery("");
    close();
    onSelect(s);
  };
  const row = (s: Selection) => {
    switch (s.kind) {
      case "country":
        return { icon: <Text style={{ fontSize: 20 }}>{flagOf(s.country.id)}</Text>, title: s.country.name, note: t("country") };
      case "place":
        return { icon: <Icon name="pin" size={20} color={c.primary} />, title: s.place.name, note: `${t("place")}, ${s.place.countryName}` };
      case "city":
        return { icon: <Icon name="map" size={20} color={c.good} />, title: s.city.name, note: [t("city"), geo.country(s.city.country)?.name].filter(Boolean).join(", ") };
      case "point":
        return { icon: <Icon name="globe" size={20} />, title: formatCoordinates(s.lat, s.lng), note: t("coordinates") };
    }
  };

  return (
    <View style={{ zIndex: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, borderRadius: 25, borderWidth: 1, borderColor: open ? c.primary : c.line, backgroundColor: c.card, paddingStart: 16, paddingEnd: 6 }}>
        <Icon name="search" size={20} color={c.muted} />
        <TextInput
          ref={field}
          accessibilityLabel={places?.label ?? label ?? t("label")}
          autoFocus={autoFocus}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          placeholder={places?.label ?? t("placeholder")}
          placeholderTextColor={c.muted}
          selectionColor={c.primary}
          value={query}
          onFocus={() => setOpen(true)}
          onChangeText={(text) => {
            setQuery(text);
            setOpen(true);
          }}
          onSubmitEditing={() => choose(results[0])}
          submitBehavior="submit"
          style={{ flex: 1, minWidth: 0, fontFamily: FONT[400], fontSize: 16, color: c.text, paddingVertical: 10 }}
        />
        {(query.length > 0 || (open && floating)) && (
          <IconButton
            icon="close"
            size={38}
            solid={false}
            label={tc("close")}
            onPress={() => {
              setQuery("");
              if (floating) close();
            }}
          />
        )}
      </View>
      {expanded && (
        <View style={[{ marginTop: 8, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, overflow: "hidden" }, floating && { position: "absolute", top: 50, start: 0, end: 0, maxHeight: 380 }]}>
          <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
            {results.map((s) => {
              const { icon, title, note } = row(s);
              return (
                <Pressable key={selectionKey(s)} accessibilityRole="button" onPress={() => choose(s)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: pressed ? c.chip : "transparent" })}>
                  <View style={{ width: 26, alignItems: "center" }}>{icon}</View>
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={1}>{title}</T>
                    <T size="sm" tone="muted" numberOfLines={1}>
                      {note}
                    </T>
                  </View>
                </Pressable>
              );
            })}
            {!results.length && (
              <T size="sm" tone="muted" accessibilityLiveRegion="polite" style={{ padding: 16 }}>
                {t("empty", { query: words })}
              </T>
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
}
