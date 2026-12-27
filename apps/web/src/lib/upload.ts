"use client";
import { PHOTO_SIDE, type NewPhoto } from "@worldlens/shared/visits";
import { supabase } from "./supabase/browser";

const MAX_SIDE = 1920;
const MIN_SIDE = 800;

export interface Uploaded {
  url: string;
  width: number;
  height: number;
}

const open = (file: File) =>
  createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("photoType");
  });

async function toWebp(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.82));
  if (!blob) throw new Error("photoType");
  return blob;
}

/** The middle of a photo as a small square, for a profile. Hidden data such as the position is gone too. Throws "photoType". */
export async function squarePhoto(file: File): Promise<Blob> {
  const bitmap = await open(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
  bitmap.close();
  return toWebp(canvas);
}

/** The whole photo, no longer than `side` */
function shrink(bitmap: ImageBitmap, side: number): HTMLCanvasElement {
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** A photo for the travel journal, small enough to store and without hidden data such as the position. Throws "photoType". */
export async function journalPhoto(file: File): Promise<NewPhoto> {
  const canvas = shrink(await open(file), PHOTO_SIDE);
  const body = await toWebp(canvas);
  return { body, type: body.type, w: canvas.width, h: canvas.height };
}

/**
 * Makes a photo small enough for the web and stores it in the "places" bucket. Drawing it again also removes
 * hidden data such as the position where it was taken. Throws "photoType", "photoSmall" or "upload".
 */
export async function uploadPhoto(file: File): Promise<Uploaded> {
  const bitmap = await open(file);
  if (Math.max(bitmap.width, bitmap.height) < MIN_SIDE) throw new Error("photoSmall");
  const canvas = shrink(bitmap, MAX_SIDE);
  const blob = await toWebp(canvas);
  // Browsers that cannot write WebP answer with PNG.
  const name = `${crypto.randomUUID()}.${blob.type === "image/webp" ? "webp" : "png"}`;
  try {
    const bucket = (await supabase()).storage.from("places");
    const { error } = await bucket.upload(name, blob, { contentType: blob.type, cacheControl: "31536000" });
    if (error) throw error;
    return { url: bucket.getPublicUrl(name).data.publicUrl, width: canvas.width, height: canvas.height };
  } catch (e) {
    console.error(e);
    throw new Error("upload");
  }
}
