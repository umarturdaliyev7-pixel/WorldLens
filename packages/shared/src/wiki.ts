export interface About {
  text: string;
  url: string;
}

/** The first lines of a Wikipedia article, or null when there is none. */
export async function loadAbout(lang: string, title: string): Promise<About | null> {
  const res = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(" ", "_"))}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(String(res.status));
  const j = await res.json();
  return j.extract ? { text: j.extract, url: j.content_urls.desktop.page } : null;
}
