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

export function readBorders(topo: BordersFile): Borders {
  const { features } = feature(topo, topo.objects.countries) as FeatureCollection<Polygon | MultiPolygon, { name: string }>;
  return {
    lines: mesh(topo, topo.objects.countries),
    find: (lat, lng) => features.find((f) => geoContains(f, [lng, lat])) ?? null,
    byCode: (n3) => features.find((f) => f.id === n3) ?? null,
  };
}
