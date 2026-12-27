import * as SecureStore from "expo-secure-store";

/** The keychain takes about 2000 bytes at once, a session has more. One letter can be three bytes. */
const PART = 600;

/** Keeps the session in the phone's keychain, in numbered parts. The number of parts is written last, so half a session is never read. */
export const sessionKeep = {
  async getItem(key: string): Promise<string | null> {
    const count = Number(await SecureStore.getItemAsync(key));
    if (!count) return null;
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return parts.some((p) => p === null) ? null : parts.join("");
  },
  async setItem(key: string, value: string) {
    const before = Number(await SecureStore.getItemAsync(key));
    const count = Math.ceil(value.length / PART);
    await SecureStore.deleteItemAsync(key);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * PART, (i + 1) * PART));
    await SecureStore.setItemAsync(key, String(count));
    for (let i = count; i < before; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
  async removeItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(key));
    await SecureStore.deleteItemAsync(key);
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
};
