import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { SATELLITE, tileAt, tileUrl } from "@worldlens/shared/tiles";
import { useColors } from "@/lib/theme";
import { Icon } from "./icons";
import { T } from "./ui";

const ZOOM = 14;
const TILE = 256;

/** The spot from above, as plain map pictures */
export function SatelliteStill({ lat, lng, alt, height = 280 }: { lat: number; lng: number; alt: string; height?: number }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const { x, y } = tileAt(lat, lng, ZOOM);
  const n = 2 ** ZOOM;
  const across = Math.ceil(width / 2 / TILE);
  const down = Math.ceil(height / 2 / TILE);
  const tiles = [];
  if (width)
    for (let dy = -down; dy <= down; dy++)
      for (let dx = -across; dx <= across; dx++) {
        const row = Math.floor(y) + dy;
        if (row < 0 || row >= n) continue;
        const col = (((Math.floor(x) + dx) % n) + n) % n;
        tiles.push(<Image key={`${dx},${dy}`} source={tileUrl(SATELLITE, ZOOM, row, col)} style={{ position: "absolute", width: TILE + 0.5, height: TILE + 0.5, left: width / 2 + (Math.floor(x) + dx - x) * TILE, top: height / 2 + (row - y) * TILE }} />);
      }
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={alt} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ direction: "ltr", height, borderRadius: 16, overflow: "hidden", backgroundColor: c.chip }}>
      {tiles}
      <View style={{ position: "absolute", left: width / 2 - 18, top: height / 2 - 34 }}>
        <Icon name="pin" size={36} color="#ffcb7d" />
      </View>
      <T size="xs" style={{ position: "absolute", right: 6, bottom: 6, color: "#fff", backgroundColor: "rgba(5,11,28,.75)", paddingHorizontal: 7, borderRadius: 5 }}>
        Sentinel-2 cloudless by EOX
      </T>
    </View>
  );
}
