import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { PanoPicture } from "./sphere";

let count = 0;

/** Downloads a panorama, measures it, and makes it smaller when the graphics chip could not hold it. */
export async function loadPano(url: string, widest: number): Promise<PanoPicture> {
  const file = await File.downloadFileAsync(url, new File(Paths.cache, `pano-${count++ % 6}.jpg`), { idempotent: true });
  const work = ImageManipulator.manipulate(file.uri);
  const whole = await work.renderAsync();
  try {
    if (whole.width <= widest) return { source: { localUri: file.uri }, width: whole.width, height: whole.height };
    const smaller = await work.resize({ width: widest }).renderAsync();
    const { uri, width, height } = await smaller.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
    smaller.release();
    return { source: { localUri: uri }, width, height };
  } finally {
    whole.release();
    work.release();
  }
}
