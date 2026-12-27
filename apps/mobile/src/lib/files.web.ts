export const readBytes = async (uri: string) => new Uint8Array(await (await fetch(uri)).arrayBuffer());

export async function shareFile(name: string, text: string, mimeType: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: mimeType }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
