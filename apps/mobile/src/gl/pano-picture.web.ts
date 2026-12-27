import { loadPicture } from "./picture";
import type { PanoPicture } from "./sphere";

export async function loadPano(url: string, widest: number): Promise<PanoPicture> {
  const image = (await loadPicture(url)) as HTMLImageElement;
  const { naturalWidth: width, naturalHeight: height } = image;
  if (width <= widest) return { source: image, width, height };
  const small = Math.round((height * widest) / width);
  return { source: await createImageBitmap(image, { resizeWidth: widest, resizeHeight: small, resizeQuality: "high" }), width: widest, height: small };
}
