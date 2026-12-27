import type { LatLng } from "../coordinates";

export type ProviderId = "google" | "mapillary" | "panoramax" | "commons";

/** One real 360° photo taken at one spot. Pictures stay with the provider, we only hold references. */
export interface Panorama extends LatLng {
  provider: ProviderId;
  id: string;
  /** Metres from the point that was searched for */
  distance: number;
  /** Compass direction of the middle of the picture; null when the source does not know it */
  heading: number | null;
  /** How far the camera was tilted, in degrees */
  pitch: number;
  roll: number;
  date: string | null;
  by: string;
  license: string;
  /** Where the source shows this picture and its licence */
  page: string;
  thumb: string | null;
  /** Equirectangular pictures, smallest first. Empty when the provider has to draw the panorama itself. */
  images: string[];
  /** Neighbours along the route it was taken on */
  prev: string | null;
  next: string | null;
}

export interface PanoramaProvider {
  id: ProviderId;
  name: string;
  /** False when the provider needs a key that is not set */
  configured: boolean;
  /** Panoramas around a point, up to 5 km away, in any order */
  find(at: LatLng, signal: AbortSignal): Promise<Panorama[]>;
  get(id: string, at: LatLng, signal: AbortSignal): Promise<Panorama | null>;
  /** Only for providers whose terms require their own viewer */
  mount?(container: HTMLElement, events: ViewEvents): Promise<PanoramaView>;
}

export interface ViewEvents {
  onHeading(degrees: number): void;
  /** The person moved to another panorama inside the provider's own viewer */
  onMove(id: string): void;
}

export interface PanoramaView {
  /** Resolves when something is on screen. lookAt is a compass direction. */
  show(p: Panorama, lookAt: number | null): Promise<void>;
  zoom(step: 1 | -1): void;
  faceNorth(): void;
  destroy(): void;
}
