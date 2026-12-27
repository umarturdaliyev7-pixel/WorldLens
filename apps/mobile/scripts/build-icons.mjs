// Draws the pictures the phone shows for the app. Run it again after changing the logo: node scripts/build-icons.mjs
// Uses the installed Edge or Chrome as a drawing tool (E2E_CHANNEL=chrome).
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const NIGHT = "#071126";
/** The logo of the website in a square of 32, `scale` of it filled */
const logo = (scale, ink, light) =>
  `<g transform="translate(16 16) scale(${scale}) translate(-16 -16)" fill="none" stroke="${ink}" stroke-width="2.2"><circle cx="16" cy="16" r="13.5"/><path d="M16 2.5c-7 7.5-7 19.5 0 27M16 2.5c7 7.5 7 19.5 0 27"/><circle cx="16" cy="16" r="4.5" fill="${light}" stroke="none"/></g>`;

const PICTURES = {
  // The phone rounds the corners itself.
  icon: [1024, `<rect width="32" height="32" fill="${NIGHT}"/>${logo(0.8, "#e8effc", "#ffcb7d")}`],
  // Android cuts any shape out of it; only the middle two thirds are always seen.
  "adaptive-icon": [1024, logo(0.56, "#e8effc", "#ffcb7d")],
  splash: [720, logo(0.96, "#e8effc", "#ffcb7d")],
  // Android uses only the shape of this one.
  notification: [96, logo(0.9, "#fff", "#fff")],
};

const folder = new URL("../assets/", import.meta.url);
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "msedge" });
for (const [name, [size, drawing]] of Object.entries(PICTURES)) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" style="display:block">${drawing}</svg>`);
  await page.screenshot({ path: decodeURIComponent(new URL(`${name}.png`, folder).pathname.replace(/^\/([A-Z]:)/i, "$1")), omitBackground: true });
  await page.close();
}
await browser.close();
