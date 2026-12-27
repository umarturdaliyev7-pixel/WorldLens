import { View } from "react-native";
import Svg, { Circle, G, Image as Picture, Path, Text as Label } from "react-native-svg";
import type { LatLng } from "@worldlens/shared/coordinates";
import type { Leg } from "@worldlens/shared/roads";
import { routePicture } from "@worldlens/shared/tiles";
import { openLink } from "@/lib/links";
import { useTranslations } from "@/lib/i18n";
import { useColors } from "@/lib/theme";
import { FONT, T } from "./ui";

const WIDTH = 480;
const HEIGHT = 340;
const INK = "#050b1c";
const LIGHT = "#ffcb7d";

/** Numbered stops on satellite tiles, joined in the order of the plan. roads: the way to each next stop; where there is none the line is straight and dashed. */
export function RouteMap({ stops, roads }: { stops: (LatLng & { name: string })[]; roads?: (Leg | null | undefined)[] }) {
  const t = useTranslations("lists");
  const c = useColors();
  if (!stops.length) return null;
  const { tiles, size, stops: at, sure, guess } = routePicture(stops, roads, WIDTH, HEIGHT);
  const sources: [string, string][] = [["Sentinel-2 cloudless by EOX", "https://s2maps.eu"], ...(roads?.some(Boolean) ? ([["Powered by Geoapify", "https://www.geoapify.com/"], ["© OpenStreetMap", "https://www.openstreetmap.org/copyright"]] as [string, string][]) : [])];
  return (
    <View style={{ borderRadius: 16, overflow: "hidden", backgroundColor: c.card }}>
      <View accessible accessibilityRole="image" accessibilityLabel={`${t("map")}: ${stops.map((s) => s.name).join(", ")}`} style={{ direction: "ltr", aspectRatio: WIDTH / HEIGHT }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
          {tiles.map((tile) => (
            <Picture key={tile.key} href={tile.url} x={tile.x} y={tile.y} width={size + 0.6} height={size + 0.6} />
          ))}
          <Path d={sure + guess} fill="none" stroke={INK} strokeOpacity={0.7} strokeWidth={6} strokeLinejoin="round" />
          {sure ? <Path d={sure} fill="none" stroke={LIGHT} strokeWidth={2.8} strokeLinejoin="round" /> : null}
          {guess ? <Path d={guess} fill="none" stroke={LIGHT} strokeWidth={2.8} strokeDasharray="7 6" /> : null}
          {/* The first stop is drawn last, so it is never hidden under the others. */}
          {at
            .map((p, i) => (
              <G key={i} x={p.x} y={p.y}>
                <Circle r={14} fill={LIGHT} stroke={INK} strokeWidth={2} />
                <Label textAnchor="middle" y={5} fontSize={14} fontFamily={FONT[500]} fill="#231500">
                  {i + 1}
                </Label>
              </G>
            ))
            .reverse()}
        </Svg>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
        {sources.map(([name, url]) => (
          <T key={name} size="xs" tone="muted" accessibilityRole="link" onPress={() => openLink(url)}>
            {name}
          </T>
        ))}
      </View>
    </View>
  );
}
