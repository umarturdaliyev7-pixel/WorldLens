import { Directory, File, Paths } from "expo-file-system";

export type LoadPicture = (url: string) => Promise<unknown>;

const folder = new Directory(Paths.cache, "map");
/** Files kept on the phone, so that a place seen once also opens without a connection */
const MOST = 4000;
let ready: Promise<void> | undefined;

async function prepare() {
  if (!folder.exists) return folder.create({ intermediates: true, idempotent: true });
  const files = folder.list();
  if (files.length > MOST) for (const f of files.slice(0, files.length - MOST / 2)) f.delete();
}

const fileName = (url: string) => {
  // Two numbers of 32 bits each: enough to tell a few thousand addresses apart
  let [a, b] = [5381, 52711];
  for (let i = 0; i < url.length; i++) {
    const c = url.charCodeAt(i);
    a = (a * 33) ^ c;
    b = (b * 31) ^ c;
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}.${/\.png/.test(url) ? "png" : "jpg"}`;
};

/** Downloads a map picture once and gives the file to WebGL. */
export const loadPicture: LoadPicture = async (url) => {
  await (ready ??= prepare());
  const file = new File(folder, fileName(url));
  if (!file.exists || !file.size) await File.downloadFileAsync(url, file, { idempotent: true });
  return { localUri: file.uri };
};
