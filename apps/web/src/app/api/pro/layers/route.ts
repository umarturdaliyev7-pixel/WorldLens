import { hasPro, PRIVATE, proOnly } from "@/lib/pro";

const gibs = (id: string, level: number, type: "jpg" | "png") => ({ url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${id}/default/{date}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.${type}`, maxLevel: level });

const LAYERS = {
  day: gibs("VIIRS_NOAA20_CorrectedReflectance_TrueColor", 9, "jpg"),
  snow: gibs("VIIRS_NOAA20_NDSI_Snow_Cover", 8, "png"),
  rain: gibs("IMERG_Precipitation_Rate", 6, "png"),
  sea: gibs("GHRSST_L4_MUR_Sea_Surface_Temperature", 7, "png"),
};

/** Extra map layers. The plan is read from the database here, so a changed page cannot open them. */
export async function GET() {
  if (!(await hasPro())) return proOnly();
  const last = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10); // NASA needs a day or two
  return Response.json({ first: "2018-01-06", last, layers: LAYERS }, { headers: PRIVATE });
}
