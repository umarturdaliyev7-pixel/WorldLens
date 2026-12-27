"use client";
/** The last resort, when even the frame of the page could not be drawn. It cannot rely on the translations or the styles. */
export default function GlobalError({ reset }: { reset(): void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", gap: 16, padding: 24, background: "#071126", color: "#e8effc", fontFamily: "system-ui, sans-serif" }}>
        <title>WorldLens</title>
        <h1 style={{ margin: 0, fontWeight: 400 }}>WorldLens could not open this page</h1>
        <p style={{ margin: 0 }}>Try again. If it keeps happening, come back in a few minutes.</p>
        <button onClick={reset} style={{ justifySelf: "start", padding: "12px 24px", border: 0, borderRadius: 32, background: "#ffcb7d", color: "#231500", font: "inherit", cursor: "pointer" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
