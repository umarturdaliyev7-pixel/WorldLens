export type LoadPicture = (url: string) => Promise<unknown>;

export const loadPicture: LoadPicture = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous"; // WebGL may only read pictures whose server allows it
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Picture did not load: ${url}`));
    image.src = url;
  });
