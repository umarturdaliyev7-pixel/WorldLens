/** The text of a request, or null when it is longer than `most` bytes. Reading stops there, so nobody can fill the memory of the server. */
export async function readText(request: Request, most: number): Promise<string | null> {
  if (Number(request.headers.get("content-length")) > most) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > most) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(part.value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

/** The same as JSON. null also when it is none. */
export async function readJson<T>(request: Request, most: number): Promise<T | null> {
  try {
    return JSON.parse((await readText(request, most)) ?? "null") as T | null;
  } catch {
    return null;
  }
}
