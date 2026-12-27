export interface LatLng {
  lat: number;
  lng: number;
}

const inRange = (lat: number, lng: number): LatLng | null => (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null);

/** Reads "39.65, 66.97", "39.65 66.97", "39.65N 66.97E" and 39°39'0"N 66°57'0"E. */
export function parseCoordinates(input: string): LatLng | null {
  const text = input.trim().toUpperCase();

  const decimal = /^([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/.exec(text);
  if (decimal) {
    const lat = Number(decimal[1]) * (decimal[2] === "S" ? -1 : 1);
    const lng = Number(decimal[3]) * (decimal[4] === "W" ? -1 : 1);
    return inRange(lat, lng);
  }

  const part = String.raw`(\d{1,3})°\s*(?:(\d{1,2})['′’]\s*)?(?:(\d{1,2}(?:\.\d+)?)["″”]\s*)?`;
  const dms = new RegExp(`^${part}([NS])[,;\\s]*${part}([EW])$`).exec(text);
  if (!dms) return null;
  const value = (at: number) => Number(dms[at]) + Number(dms[at + 1] ?? 0) / 60 + Number(dms[at + 2] ?? 0) / 3600;
  return inRange(value(1) * (dms[4] === "S" ? -1 : 1), value(5) * (dms[8] === "W" ? -1 : 1));
}

export const formatCoordinates = (lat: number, lng: number) =>
  `${Math.abs(lat).toFixed(4)}°\u00a0${lat < 0 ? "S" : "N"}, ${Math.abs(lng).toFixed(4)}°\u00a0${lng < 0 ? "W" : "E"}`;
