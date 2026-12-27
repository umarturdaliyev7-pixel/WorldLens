import { File, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";

/** The bytes of a file on the phone */
export const readBytes = (uri: string) => new File(uri).bytes();

/** Hands a text file to another app, such as the calendar. */
export async function shareFile(name: string, text: string, mimeType: string, UTI: string) {
  if (!(await isAvailableAsync())) throw new Error("This phone cannot share files");
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(text);
  await shareAsync(file.uri, { mimeType, UTI });
}
