import type * as CesiumModule from "cesium";

export type CesiumApi = typeof CesiumModule;

declare global {
  interface Window {
    Cesium?: CesiumApi;
    CESIUM_BASE_URL?: string;
  }
}

let pending: Promise<CesiumApi> | null = null;

/** Loads the prebuilt runtime from public/cesium, which keeps ~5 MB out of the app bundle. */
export function loadCesium(): Promise<CesiumApi> {
  if (window.Cesium) return Promise.resolve(window.Cesium);
  pending ??= new Promise<CesiumApi>((resolve, reject) => {
    window.CESIUM_BASE_URL = "/cesium/";
    const script = document.createElement("script");
    script.src = "/cesium/Cesium.js";
    script.async = true;
    script.onload = () => (window.Cesium ? resolve(window.Cesium) : reject(new Error("Cesium missing")));
    script.onerror = () => {
      script.remove();
      pending = null;
      reject(new Error("Cesium did not load"));
    };
    document.head.append(script);
  });
  return pending;
}
