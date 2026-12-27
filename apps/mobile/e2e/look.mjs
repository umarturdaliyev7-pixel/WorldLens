// Opens pages of the browser build and takes a picture of each: node e2e/look.mjs <folder> <locale> <look> /places /settings …
import { chromium } from "playwright-core";

const [folder, locale, look, ...paths] = process.argv.slice(2);
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "msedge", args: ["--ignore-gpu-blocklist", "--disable-web-security"] });
const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", locale: "en-US" });
await context.addInitScript(([locale, look]) => {
  localStorage.setItem("wl:locale", JSON.stringify(locale));
  localStorage.setItem("wl:look", JSON.stringify(look));
}, [locale, look]);
for (const path of paths) {
  const page = await context.newPage();
  const seen = new Set();
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !seen.has(m.text()) && (seen.add(m.text()), console.log(`${path} ${m.type()}: ${m.text().slice(0, 600)}`)));
  page.on("pageerror", (e) => console.log(`${path} broke: ${e.stack?.slice(0, 900)}`));
  await page.goto((process.env.APP_URL ?? "http://localhost:8090") + path);
  await page.waitForTimeout(Number(process.env.WAIT ?? 9000));
  await page.screenshot({ path: `${folder}/${locale}-${look}-${path.replace(/\W+/g, "_") || "home"}.png` });
  await page.close();
}
await browser.close();
