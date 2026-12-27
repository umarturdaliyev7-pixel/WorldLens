import { createMapillary } from "@worldlens/shared/panorama/mapillary";

export { fromImage } from "@worldlens/shared/panorama/mapillary";
export const mapillary = createMapillary(process.env.NEXT_PUBLIC_MAPILLARY_TOKEN ?? "");
