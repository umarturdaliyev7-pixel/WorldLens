"use client";
let sent = 0;
/** A lost connection, a page left half way, browser extensions and a harmless notice of the browser are not errors of the site. */
const NOISE = /ResizeObserver|^Script error|Failed to fetch|Load failed|NetworkError|AbortError|aborted|-extension:|ChunkLoadError|Loading chunk/i;

export function reportError(error: unknown, file = "") {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  if (sent >= 5 || NOISE.test(message) || NOISE.test(file)) return;
  sent++;
  navigator.sendBeacon?.("/api/errors", JSON.stringify({ message: message.slice(0, 1000), path: location.pathname }));
}
