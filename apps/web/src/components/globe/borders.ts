import { readBorders, type Borders, type BordersFile } from "@worldlens/shared/borders";

export type { Borders, CountryFeature } from "@worldlens/shared/borders";

let pending: Promise<Borders> | null = null;

export function loadBorders(): Promise<Borders> {
  pending ??= (async () => {
    const res = await fetch("/data/borders.json");
    if (!res.ok) throw new Error(`borders ${res.status}`);
    return readBorders((await res.json()) as BordersFile);
  })().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}
