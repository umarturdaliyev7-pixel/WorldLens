import type { LatLng } from "@/lib/coordinates";
import * as shared from "@worldlens/shared/panorama/index";
import { commons } from "./commons";
import { google } from "./google";
import { mapillary } from "./mapillary";
import { panoramax } from "./panoramax";
import type { PanoramaProvider, ProviderId } from "./types";

export { AT_PLACE, panoramaHref, panoramaKey, type Found } from "@worldlens/shared/panorama/index";

/** To add a provider, write an adapter and list it here. Nothing else needs to know about it. */
export const PROVIDERS: PanoramaProvider[] = [google, mapillary, panoramax, commons];
export const provider = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!;

export const findPanoramas = (at: LatLng, signal: AbortSignal, providers = PROVIDERS) => shared.findPanoramas(at, signal, providers);
export const parsePanoramaKey = (key: string | null) => shared.parsePanoramaKey(key, PROVIDERS);
