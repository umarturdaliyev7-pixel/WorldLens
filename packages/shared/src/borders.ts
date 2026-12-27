import { geoContains } from "d3-geo";
import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Polygon } from "geojson";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

export type CountryFeature = Feature<Polygon | MultiPolygon, { name: string }>;
export type BordersFile = Topology<{ countries: GeometryCollection<{ name: string }> }>;

export interface Borders {
  /** All shared borders and coastlines, each drawn once */
  lines: MultiLineString;
  find(lat: number, lng: number): CountryFeature | null;
  byCode(n3: string): CountryFeature | null;
}

/** Degrees around a country. The straight way between two of its points may leave its box a little. */
const EDGE = 1;

/** Tells quickly that a point is far from a country. The exact question takes a weak phone half a second for all of them. */
function nearTo(f: CountryFeature) {
  let [west, south, east, north] = [180, 90, -180, -90];
  const rings = f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat();
  for (const ring of rings)
    for (const [x, y] of ring) {
      if (x < west) west = x;
      if (x > east) east = x;
      if (y < south) south = y;
      if (y > north) north = y;
    }
  // Around a pole or across the date line the box says little.
  if (south < -84) south = -90;
  if (east - west > 180) [west, east] = [-180, 180];
  return (lat: number, lng: number) => lat > south - EDGE && lat < north + EDGE && lng > west - EDGE && lng < east + EDGE;
}

export function readBorders(topo: BordersFile): Borders {
  const { features } = feature(topo, topo.objects.countries) as FeatureCollection<Polygon | MultiPolygon, { name: string }>;
  let near: ReturnType<typeof nearTo>[] | undefined;
  return {
    lines: mesh(topo, topo.objects.countries),
    find(lat, lng) {
      const boxes = (near ??= features.map(nearTo));
      return features.find((f, i) => boxes[i](lat, lng) && geoContains(f, [lng, lat])) ?? null;
    },
    byCode: (n3) => features.find((f) => f.id === n3) ?? null,
  };
}
