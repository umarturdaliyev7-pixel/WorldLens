/**
 * Browser check of the main journeys against a running server.
 *   npm run build && npm start -- -p 3100      (one terminal)
 *   BASE_URL=http://localhost:3100 npm run test:e2e -w @worldlens/web [name ...]
 * Uses the installed Edge or Chrome (E2E_CHANNEL=chrome), so nothing is downloaded.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const shots = process.env.E2E_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const only = process.argv.slice(2);

const earth = "canvas.opacity-100";
const map = ".globe-canvas.opacity-100";
const title = "section[aria-label] h2.text-xl";
const sphere = "[aria-busy=false] canvas[role=application]";
const wide = { width: 1366, height: 768 };
const phone = { width: 390, height: 844 };

/** True when the middle of the WebGL picture is not one flat dark colour. */
async function litPixels(p) {
  const png = await p.locator(sphere).screenshot({ type: "png" });
  return png.length > 150_000; // a flat colour compresses to a few kilobytes, a photo does not
}

const tests = {
  async home(p) {
    await p.goto(base + "/en");
    await p.waitForSelector(earth, { timeout: 40000 });
    assert.equal(await p.textContent("h1"), "Explore the World Without Limits");
    await p.focus("canvas[role=application]");
    await p.keyboard.press("Enter"); // opens whatever country faces the viewer, or nothing over water
    await p.keyboard.press("ArrowLeft");
  },
  async "home-search"(p) {
    await p.goto(base + "/en");
    await p.fill("[role=combobox]", "samark");
    await p.waitForSelector("[role=option]");
    await p.keyboard.press("Enter");
    await p.waitForURL(/\/explore\?(at|place)=/);
  },
  async "explore-link"(p) {
    await p.goto(base + "/en/explore?country=UZ", { waitUntil: "domcontentloaded" }); // tiles keep loading for a long time
    await p.waitForSelector(map, { timeout: 50000 });
    assert.equal((await p.textContent(title)).trim(), "Uzbekistan");
    await p.getByRole("button", { name: "Switch to flat map" }).click();
    await p.getByRole("button", { name: "Switch to globe" }).waitFor();
    await p.getByText("City lights").click();
    await p.getByRole("button", { name: "Close details" }).click();
    assert.equal(new URL(p.url()).search, "");
    await p.goBack();
    await p.waitForSelector(title);
  },
  async "save-place"(p) {
    await p.goto(base + "/en/explore?place=Q243", { waitUntil: "domcontentloaded" }); // tiles keep loading for a long time
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.goto(base + "/en/my-trips");
    await p.getByRole("link", { name: "Eiffel Tower" }).first().waitFor();
    await p.getByRole("button", { name: "Remove Eiffel Tower" }).click();
    await p.getByText("Nothing saved yet.", { exact: false }).waitFor();
  },
  async filters(p) {
    await p.goto(base + "/en/destinations");
    await p.waitForLoadState("networkidle");
    const before = await p.textContent("[role=status]");
    await p.getByLabel("Category").selectOption("beach");
    await p.waitForFunction((t) => document.querySelector("[role=status]").textContent !== t, before);
    await p.getByLabel("Name or country").fill("zzzz");
    await p.getByText("No places match these filters.").waitFor();
    await p.getByRole("button", { name: "Clear filters" }).click();
    assert.equal(await p.textContent("[role=status]"), before);
    await p.getByLabel("Only places with a known 360° panorama").check();
    await p.waitForFunction((t) => document.querySelector("[role=status]").textContent !== t, before);
    assert.ok(await p.getByText("360°", { exact: true }).count());
  },
  async language(p) {
    await p.goto(base + "/en/explore?country=FR", { waitUntil: "domcontentloaded" }); // tiles keep loading for a long time
    await p.waitForSelector(title);
    await p.getByLabel("Language").first().selectOption("ar");
    await p.waitForFunction(() => document.documentElement.dir === "rtl");
    assert.match(p.url(), /\/ar\/explore\?country=FR$/);
    await p.getByRole("heading", { name: "فرنسا" }).waitFor();
  },
  async panorama(p) {
    await p.goto(base + "/en/panorama?place=Q243", { waitUntil: "domcontentloaded" });
    await p.waitForSelector(sphere);
    assert.equal(await p.textContent("h1"), "Eiffel Tower");
    assert.ok(await litPixels(p), "the panorama is a black picture");
    const first = new URL(p.url()).searchParams.get("pano");
    assert.ok(first, "the address does not name the panorama");
    await p.focus(sphere);
    await p.keyboard.press("ArrowRight");
    await p.getByRole("button", { name: /Turn to north/ }).click();
    await p.waitForFunction(() => /Facing (0|359|1)°/.test(document.querySelector("[data-tip^=Facing]").dataset.tip));
    await p.getByRole("button", { name: "Next", exact: true }).click();
    await p.waitForFunction((old) => new URLSearchParams(location.search).get("pano") !== old, first);
    await p.waitForSelector(sphere);
  },
  async "panel-to-panorama"(p) {
    await p.goto(base + "/en/explore?place=Q243", { waitUntil: "domcontentloaded" });
    await p.getByRole("link", { name: "360° view" }).click();
    await p.waitForURL(/\/panorama\?place=Q243/);
    await p.waitForSelector(sphere);
    await p.getByRole("link", { name: "Show on globe" }).click();
    await p.waitForURL(/\/explore\?place=Q243/);
  },
  async "panorama-none"(p) {
    await p.goto(base + "/en/panorama?at=-40,-120", { waitUntil: "domcontentloaded" }); // open ocean
    await p.getByText("There is no 360° panorama of this spot").waitFor();
    await p.getByRole("img", { name: /Satellite view/ }).waitFor();
  },
  async "panorama-offline"(p) {
    const sources = /api\.panoramax\.xyz|commons\.wikimedia\.org/;
    await p.route(sources, (r) => r.abort());
    await p.goto(base + "/en/panorama?place=Q243", { waitUntil: "domcontentloaded" });
    await p.getByText("did not answer: Panoramax, Wikimedia Commons").waitFor();
    await p.unroute(sources);
    await p.getByRole("button", { name: "Try again" }).click();
    await p.waitForSelector(sphere);
  },
  async "panorama-broken-picture"(p) {
    const pictures = /\/(images|derivates)\/.*\.jpg|(upload|thumb)\.wikimedia\.org/;
    await p.route(pictures, (r) => r.abort());
    await p.goto(base + "/en/panorama?place=Q243", { waitUntil: "domcontentloaded" });
    await p.getByText("The panorama did not load.").waitFor();
    await p.unroute(pictures);
    await p.getByRole("button", { name: "Try again" }).click();
    await p.waitForSelector(sphere);
    await p.getByText("The panorama did not load.").waitFor({ state: "detached" });
  },
  async "panorama-start"(p) {
    await p.goto(base + "/en/panorama");
    await p.getByRole("heading", { name: "360° panoramas" }).waitFor();
    await p.fill("[role=combobox]", "colosseum");
    await p.waitForSelector("[role=option]");
    await p.keyboard.press("Enter");
    await p.waitForURL(/\/panorama\?place=/);
    await p.waitForSelector(sphere);
  },
  async "legal-pages"(p) {
    await p.goto(`${base}/uz/pro`);
    await p.getByRole("link", { name: "Maxfiylik siyosati" }).click();
    await p.getByRole("heading", { level: 1, name: "Maxfiylik siyosati" }).waitFor();
    assert.equal(await p.locator("article h2").count() >= 10, true, "parts of the privacy policy are missing");
    await p.getByRole("link", { name: "Foydalanish shartlari" }).click();
    await p.getByRole("heading", { level: 1, name: "Foydalanish shartlari" }).waitFor();
    const map = await (await p.request.get(`${base}/sitemap.xml`)).text();
    assert.match(map, /\/uz\/privacy</);
    assert.equal(map.match(/<url>/g).length, 81, "the sitemap does not have nine pages in nine languages");
    const robots = await (await p.request.get(`${base}/robots.txt`)).text();
    assert.match(robots, /Disallow: \/super-admin/);
    assert.match(robots, /Sitemap: http/);
  },
  async "not-found"(p) {
    const res = await p.goto(base + "/uz/yoq-sahifa");
    assert.equal(res.status(), 404);
    await p.getByText("Bunday sahifa yo‘q").waitFor();
  },
  async "phone-pages"(p) {
    for (const path of ["/uz", "/uz/panorama", "/ar", "/de/destinations", "/ru/popular-places", "/uz/pro", "/ja/my-trips", "/fr/login"]) {
      await p.goto(base + path);
      const extra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(extra <= 0, `${path} scrolls sideways by ${extra}px`);
    }
    await p.goto(base + "/uz");
    await p.getByRole("button", { name: "Menyuni ochish" }).click();
    await p.locator("#site-menu").getByRole("link", { name: "Manzillar" }).click();
    await p.waitForURL(/\/uz\/destinations/);
  },
};

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "msedge", args: ["--ignore-gpu-blocklist"] });
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (only.length && !only.includes(name)) continue;
  const mobile = name.startsWith("phone");
  const context = await browser.newContext({ locale: "en-US", viewport: mobile ? phone : wide, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(60000); // drawing the globe keeps entry-level laptops busy
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/ERR_(NETWORK|INTERNET|CONNECTION|TIMED|NAME|FAILED)|404 \(Not Found\)/.test(m.text()) && errors.push(m.text()));
  const started = Date.now();
  try {
    await run(page);
    assert.deepEqual(errors, []);
    console.log(`ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.message.split("\n").slice(0, 6).join("\n      ")}`);
  }
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` }).catch(() => {});
  await context.close();
}
await browser.close();
process.exitCode = failed ? 1 : 0;
