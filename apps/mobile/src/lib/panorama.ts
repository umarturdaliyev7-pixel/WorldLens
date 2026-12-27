import type { LatLng } from "@worldlens/shared/coordinates";
import { commons } from "@worldlens/shared/panorama/commons";
import * as shared from "@worldlens/shared/panorama/index";
import { createMapillary } from "@worldlens/shared/panorama/mapillary";
import { panoramax } from "@worldlens/shared/panorama/panoramax";
import type { PanoramaProvider } from "@worldlens/shared/panorama/types";
import { MAPILLARY } from "./config";

export { AT_PLACE, panoramaKey, type Found } from "@worldlens/shared/panorama/index";

const PROVIDERS: PanoramaProvider[] = [createMapillary(MAPILLARY ?? ""), panoramax, commons];
export const provider = (id: string) => PROVIDERS.find((p) => p.id === id);
export const findPanoramas = (at: LatLng, signal: AbortSignal) => shared.findPanoramas(at, signal, PROVIDERS);

/** The one real street view we cannot show ourselves: Google allows it only on its own map. */
export const googleStreetView = ({ lat, lng }: LatLng) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
