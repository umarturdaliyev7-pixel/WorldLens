import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import type { Place } from "@worldlens/shared/types";
import { useFormat } from "@/lib/format";
import { useTranslations } from "@/lib/i18n";
import { showOnGlobe } from "@/lib/selection";
import { useColors } from "@/lib/theme";
import { Icon } from "./icons";
import { IconButton, PlacePhoto, T } from "./ui";

/** A place as a photo with its name. onRemove adds a button that takes it out of a list. */
export function PlaceCard({ place, width = 200, onPress = () => showOnGlobe({ kind: "place", place }), onRemove, style }: { place: Place; width?: number; onPress?(): void; onRemove?(): void; style?: StyleProp<ViewStyle> }) {
  const t = useTranslations();
  const c = useColors();
  const format = useFormat();
  return (
    <View style={style}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${place.name}, ${place.countryName}`} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
        <PlacePhoto photo={place.img} alt="" width={width * 2} pano={Boolean(place.pano)} />
        <T size="sm" weight={500} numberOfLines={2} style={{ marginTop: 8 }}>
          {place.name}
        </T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 1 }}>
          <T size="xs" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {place.countryName}
          </T>
          {place.rating && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Icon name="star" size={12} filled color={c.primary} />
              <T size="xs" tone="muted">
                {t("reviews.card", { rating: format.number(place.rating.average, 1), count: place.rating.count })}
              </T>
            </View>
          )}
        </View>
      </Pressable>
      {onRemove && <IconButton icon="close" size={38} color="#fff" solid={false} label={t("trips.remove", { name: place.name })} onPress={onRemove} style={{ position: "absolute", top: 6, end: 6, backgroundColor: "rgba(5,11,28,.75)" }} />}
    </View>
  );
}
