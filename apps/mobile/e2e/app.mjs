// The app in a real browser, against the stand-in project of the website. Never run it against a live project.
//   node ../web/e2e/local-supabase.mjs   sh scripts/web-test.sh   node e2e/serve.mjs   E2E_SHOTS=dir node e2e/app.mjs [names]
// The tests named "site-…" also need the website with the values of ../web/e2e/test.env on port 3100.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const APP = process.env.APP_URL ?? "http://localhost:8090";
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PASSWORD = "travel-2026";
// The browser build asks other addresses than its own, which only phones may do.
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "msedge", args: ["--ignore-gpu-blocklist", "--disable-web-security"] });
let problems = [];
const open = async (path = "/", { locale = "en", look = "dark", ...options } = {}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", locale: "en-US", ...options });
  context.setDefaultTimeout(Number(process.env.E2E_TIMEOUT ?? 30000));
  await context.addInitScript(([l, k]) => {
    localStorage.getItem("wl:locale") ?? localStorage.setItem("wl:locale", JSON.stringify(l));
    localStorage.getItem("wl:look") ?? localStorage.setItem("wl:look", JSON.stringify(k));
  }, [locale, look]);
  const p = await context.newPage();
  p.on("pageerror", (e) => problems.push(e.stack?.split("\n").slice(0, 4).join("\n") ?? String(e)));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text()) && problems.push(m.text().slice(0, 400)));
  p.on("crash", () => problems.push("The page crashed"));
  await p.goto(APP + path);
  return p;
};
const ok = (value, message) => {
  if (!value) throw new Error(message);
};
/** Pages below the open one stay in the document, so only what can be seen counts. */
const see = (p, text, options) => p.getByText(text, options).filter({ visible: true }).first().waitFor();
const button = (p, name, options) => p.getByRole("button", { name, ...options }).filter({ visible: true }).first();
/** The newest one: inside the window that lies on top */
const last = (p, name) => p.getByRole("button", { name }).filter({ visible: true }).last();
const field = (p, name) => p.getByRole("textbox", { name, exact: true }).filter({ visible: true }).first();
const tab = (p, name) => p.getByRole("tab", { name }).click();
const shot = async (p, name) => {
  if (!SHOTS) return;
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};
const mail = (name) => `now-${name.toLowerCase()}-${Date.now().toString(36).slice(0, 5)}@example.com`; // the stand-in confirms "now-…" at once
const register = async (p, name) => {
  await p.goto(`${APP}/register`);
  await field(p, "Name").fill(name);
  const email = mail(name);
  await field(p, "Email").fill(email);
  await field(p, "Password").fill(PASSWORD);
  await button(p, "Create account").click();
  await see(p, email);
  return email;
};
const choosePlace = async (p, label, name) => {
  await field(p, label).fill(name);
  await button(p, new RegExp(`^${name}|${name} Place`)).click();
};

const tests = {
  async "globe"() {
    const p = await open();
    await choosePlace(p, "Search the world", "Colosseum");
    await see(p, "Historical places");
    await shot(p, "place");
    await button(p, "Save").click();
    await button(p, "Saved").waitFor();
    await button(p, "Close details").click();
    await see(p, "NASA GIBS, Sentinel-2 cloudless by EOX, Natural Earth");
    await button(p, "Map view").click();
    await p.getByRole("radio", { name: "Day and night now" }).click();
    await shot(p, "layers");
    await button(p, "Close", { exact: true }).click();
    await p.waitForTimeout(3000);
    await shot(p, "night-close");
    await button(p, "Map view").click();
    await p.getByRole("radio", { name: "City lights" }).click();
    await button(p, "Close", { exact: true }).click();
    await p.waitForTimeout(3000);
    await shot(p, "lights-close");
    await button(p, "Show the whole Earth").click();
    await p.waitForTimeout(1500);
    await shot(p, "lights");
    await tab(p, "My trips");
    await button(p, /^Colosseum/).waitFor();
    await see(p, "Recently explored");
    await shot(p, "saved");
    await button(p, "Remove Colosseum").click();
    await see(p, "Nothing saved yet. Open a place and select Save.");
  },
  async "country"() {
    const p = await open();
    await see(p, "NASA GIBS, Sentinel-2 cloudless by EOX, Natural Earth");
    await p.waitForTimeout(4000);
    // The middle of the globe lies in Egypt or right beside it.
    await p.touchscreen.tap(195, 375);
    await see(p, "Capital");
    const name = await p.getByRole("heading").filter({ visible: true }).first().innerText();
    ok(/Egypt|Sudan|Libya|Chad/.test(name), `a touch in the middle opened ${name}`);
    await p.waitForTimeout(2500);
    await shot(p, "country");
    // A second touch inside the country picks the exact point.
    await p.touchscreen.tap(160, 150);
    await see(p, "Selected point");
    await shot(p, "point");
  },
  async "places"() {
    const p = await open("/places");
    await see(p, "Popular countries");
    await field(p, "Name, city or country").fill("uzbekistan");
    await see(p, "Registan");
    await shot(p, "found");
    await button(p, "Clear filters").click();
    await button(p, "Region").click();
    await button(p, "Oceania").click();
    await see(p, "Australia");
    ok(!(await p.getByText("Popular countries").filter({ visible: true }).count()), "the shelves stay while a filter is on");
    await field(p, "Name, city or country").fill("qqqq");
    await see(p, /No places match|Nothing|No place/);
  },
  async "uzbek"() {
    const p = await open("/", { locale: "uz" });
    for (const [typed, found] of [["Samarqand", "Samarqand"], ["Toshkent", "Toshkent"], ["Parij", "Parij"], ["buhoro", "Buxoro"], ["Самарканд", "Samarqand"], ["AQSH", "Amerika"]]) {
      await field(p, "Dunyo bo‘ylab qidirish").fill(typed);
      await button(p, new RegExp(found)).click(); // a flag may stand before the name
      await p.getByRole("heading", { name: new RegExp(found) }).filter({ visible: true }).first().waitFor();
      if (typed === "Samarqand") await shot(p, "uzbek-city");
      await button(p, "Ma’lumotni yopish").click();
    }
    await tab(p, "Manzillar");
    await field(p, "Nomi, shahri yoki davlati").fill("Samarqand");
    await see(p, /^Registon/);
    await shot(p, "uzbek-places");
  },
  async "account"() {
    const p = await open("/login");
    await button(p, "Log in").click();
    await see(p, "Enter your email or username.");
    await field(p, "Email or username").fill("nobody@example.com");
    await field(p, "Password").fill("wrong-password");
    await button(p, "Log in").click();
    await see(p, "The email or password does not match. Check both and try again.");
    const email = await register(p, "Kamola");
    await shot(p, "account");
    await button(p, "Edit profile").click();
    await field(p, "Name").fill("Kamola Aziz");
    await button(p, "Country (optional)").click();
    await field(p, "Country (optional)").fill("uzbek");
    await button(p, /Uzbekistan$/).click();
    const [chooser] = await Promise.all([p.waitForEvent("filechooser"), button(p, "Choose a photo").click()]);
    await chooser.setFiles(decodeURIComponent(new URL("../assets/icon.png", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1")));
    await button(p, "Remove photo").waitFor();
    await button(p, "Save changes").click();
    await see(p, "Changes saved.");
    await shot(p, "profile");
    await p.goto(`${APP}/security`);
    await field(p, "New password").fill("short");
    await button(p, "Save password").click();
    await see(p, "Use at least");
    await field(p, "New password").fill("another-2026");
    await button(p, "Save password").click();
    await see(p, "Password saved.");
    await shot(p, "security");
    await p.goto(`${APP}/account`);
    await see(p, "Kamola Aziz");
    await button(p, "Log out").click();
    await button(p, "Log in").click();
    await field(p, "Email or username").fill(email);
    await field(p, "Password").fill("another-2026");
    await button(p, "Log in").click();
    await see(p, "Kamola Aziz");
    // Deleting asks for the password and leaves nothing behind.
    await p.goto(`${APP}/security`);
    await button(p, "Delete my account").click();
    await field(p, "Enter your password to confirm").fill("another-2026");
    await last(p, "Delete my account").click();
    await see(p, "Save places and find them again on any device. It is free.");
  },
  async "plans"() {
    const p = await open();
    await register(p, "Botir");
    await p.goto(`${APP}/trips`);
    await button(p, "New plan").click();
    await button(p, "Create plan").click();
    await see(p, "Enter a name.");
    await field(p, "Name").fill("Silk Road");
    await button(p, "Create plan").click();
    await see(p, "Day 3");
    for (const [day, place] of [[1, "Registan"], [1, "Colosseum"], [2, "Taj Mahal"]]) {
      await button(p, `Add a place, Day ${day}`).click();
      await choosePlace(p, "Find a place to add", place);
      await button(p, `Remove ${place}`).waitFor();
    }
    await see(p, "All changes saved");
    await button(p, "Move Colosseum earlier").click();
    await button(p, "Add a note").click();
    await field(p, "Note").fill("Tickets in advance");
    await button(p, "Save note").click();
    await button(p, "Day for Taj Mahal").click();
    await last(p, "Day 3").click();
    await see(p, "All changes saved");
    await shot(p, "plan");
    await p.reload();
    await see(p, "Tickets in advance");
    ok((await button(p, "Move Colosseum earlier").getAttribute("aria-disabled")) === "true", "Colosseum is not the first stop after a reload");
    await button(p, "Share").click();
    await p.getByRole("switch", { name: "Anyone with the link can see it" }).click();
    await see(p, "http://localhost:3100/shared/");
    await shot(p, "share");
    await button(p, "Close", { exact: true }).click();
    await see(p, "All changes saved");
    await button(p, "Delete").click();
    await button(p, "Delete plan").click();
    await see(p, "Spread places over days, see the route and share it.");
    ok(!(await p.getByText("Silk Road").filter({ visible: true }).count()), "the deleted plan is still there");
  },
  async "journal"() {
    const p = await open("/");
    await register(p, "Umida");
    await tab(p, "My trips");
    await button(p, "Add a place").click();
    await last(p, "Save").click();
    await see(p, "Choose the place first.");
    await choosePlace(p, "Search for the place", "Samarkand");
    await field(p, "What do you remember?").fill("Blue domes");
    // Two photos, one of them large
    const photo = async (color, w, h) => ({ name: `${color}.png`, mimeType: "image/png", buffer: Buffer.from(await p.evaluate(([c, w, h]) => { const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }); const g = canvas.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, w, h); return canvas.toDataURL("image/png").split(",")[1]; }, [color, w, h]), "base64") });
    const files = [await photo("teal", 2400, 1800), await photo("maroon", 600, 900)];
    const [chooser] = await Promise.all([p.waitForEvent("filechooser"), last(p, "Add photos").click()]);
    await chooser.setFiles(files);
    await p.getByLabel("Remove photo 2").waitFor();
    await shot(p, "journal-form");
    await last(p, "Save").click();
    await see(p, "Edit");
    const sizes = () => p.evaluate(() => [...document.querySelectorAll("img")].filter((i) => i.src.includes("/journal/") && i.complete).map((i) => `${i.naturalWidth}x${i.naturalHeight}`));
    await p.waitForFunction(() => [...document.querySelectorAll("img")].filter((i) => i.src.includes("/journal/") && i.naturalWidth).length >= 2);
    ok((await sizes()).includes("1600x1200") && (await sizes()).includes("600x900"), `sizes: ${await sizes()}`);
    await shot(p, "journal-view");
    await last(p, "Close").click();
    await see(p, "2 photos");
    await shot(p, "journal-tab");
    // Gone after deleting it
    await button(p, "Samarkand").click();
    await last(p, "Delete").click();
    await last(p, "Delete entry").click();
    await p.getByText("2 photos").waitFor({ state: "detached" });
    return p;
  },
  async "reviews"() {
    const p = await open();
    await register(p, "Lola");
    await p.goto(APP);
    await choosePlace(p, "Search the world", "Colosseum");
    await button(p, "Show more details").click();
    await button(p, "Write a review").click();
    await button(p, "Publish review").click();
    await see(p, "Choose from one to five stars.");
    await p.getByRole("radio", { name: "4 stars" }).click();
    await field(p, "What should others know? (optional)").fill("Come at sunrise, before the buses.");
    await button(p, "Publish review").click();
    await see(p, "Come at sunrise, before the buses.");
    await shot(p, "review");
  },
  async "panorama"() {
    const p = await open("/panorama?place=Q10285");
    await button(p, "Look around by moving the phone").waitFor({ timeout: 45000 });
    await p.waitForTimeout(6000);
    await shot(p, "panorama");
    await button(p, "Zoom in").click();
    // A touch hides everything but the photo.
    await p.touchscreen.tap(120, 420);
    await button(p, "Zoom in").waitFor({ state: "hidden" });
    await p.touchscreen.tap(120, 420);
    await button(p, "Zoom in").waitFor();
    await p.goto(`${APP}/panorama?at=-48.876,-123.393`); // the loneliest point of the ocean
    await see(p, /There is no 360° panorama of this spot|These panorama sources did not answer/, {});
    await shot(p, "no-panorama");
  },
  async "languages"() {
    const p = await open("/settings");
    await button(p, "Language").click();
    await button(p, "O‘zbekcha").click();
    await see(p, "Sozlamalar");
    await p.goto(`${APP}/places`);
    await see(p, "Manzillar");
    await shot(p, "uz-places");
    // No label of the tab bar is cut off in any language.
    await p.setViewportSize({ width: 360, height: 740 });
    for (const l of ["en", "uz", "ru", "es", "fr", "de", "ar", "zh", "ja"]) {
      await p.evaluate((x) => localStorage.setItem("wl:locale", JSON.stringify(x)), l);
      await p.goto(`${APP}/trips`);
      await p.getByRole("tab").first().waitFor();
      const cut = await p.getByRole("tab").evaluateAll((tabs) => tabs.flatMap((x) => [...x.querySelectorAll("*")].filter((e) => !e.children.length && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)));
      if (cut.length) problems.push(`${l}: cut off in the tab bar: ${cut.join(", ")}`);
    }
    const a = await open("/", { locale: "ar", look: "light" });
    await field(a, "ابحث في العالم").waitFor();
    ok((await a.evaluate(() => document.documentElement.dir)) === "rtl", "Arabic is not laid out from right to left");
    await a.waitForTimeout(4000);
    await shot(a, "ar-globe");
    await a.goto(`${APP}/settings`);
    await a.waitForTimeout(1500);
    await shot(a, "ar-settings");
  },
};

/** Logs in as the administrator of the stand-in, who has PRO */
const tester = async (p) => {
  await p.goto(`${APP}/login`);
  await field(p, "Email or username").fill("Tester");
  await field(p, "Password").fill("Tester009");
  await button(p, "Log in").click();
  await button(p, "Edit profile").waitFor();
};
const as = async (email, password, fn, args) => {
  const headers = { apikey: "sb_publishable_test", "Content-Type": "application/json" };
  const { access_token } = await (await fetch("http://localhost:54321/auth/v1/token?grant_type=password", { method: "POST", headers, body: JSON.stringify({ email, password }) })).json();
  const res = await fetch(`http://localhost:54321/rest/v1/${fn}`, { method: args ? "POST" : "GET", headers: { ...headers, Authorization: `Bearer ${access_token}` }, body: args && JSON.stringify(args) });
  const text = await res.text();
  ok(res.ok, `${fn}: ${text}`);
  return text && JSON.parse(text);
};
const asTester = (...request) => as("tester@users.worldlens.invalid", "Tester009", ...request);
Object.assign(tests, {
  async "site-notifications"() {
    const p = await open();
    await register(p, "Nodira");
    await p.goto(APP);
    await choosePlace(p, "Search the world", "Registan");
    await button(p, "Show more details").click();
    await button(p, "Write a review").click();
    await p.getByRole("radio", { name: "5 stars" }).click();
    await button(p, "Publish review").click();
    await button(p, "Change your review").waitFor();
    const [review] = await asTester("reviews?select=id&order=created_at.desc&limit=1");
    await asTester("rpc/admin_hide_review", { p_review: review.id, p_hidden: true });
    await p.goto(`${APP}/account`);
    await p.getByRole("tab", { name: "Account, 1 new notification" }).waitFor();
    await button(p, /^Notifications/).click();
    await see(p, "A moderator has hidden your review of");
    await shot(p, "notifications");
  },
  async "site-assistant"() {
    const p = await open("/assistant");
    await see(p, "Log in to ask. It is free.");
    await register(p, "Sardor");
    await p.goto(`${APP}/assistant`);
    await see(p, "5 questions left today");
    await shot(p, "assistant");
    await button(p, "Plan 3 days in Samarkand and Bukhara").click();
    await see(p, "4 questions left today");
    await see(p, "<b>Book</b> early, see this site");
    ok(!(await p.getByRole("link", { name: "this site" }).count()), "an outside link came through");
    await see(p, "Places in this answer");
    await shot(p, "assistant-answer");
    await button(p, "Save as a plan").click();
    await see(p, "Saved to My Trips.");
    await p.getByText("Open the plan").click();
    await see(p, "Day 3");
    await shot(p, "assistant-plan");
  },
  /** The language of the app is also the language of the messages the person gets */
  async "site-language"() {
    const p = await open();
    const email = await register(p, "Zafar");
    await p.goto(`${APP}/settings`);
    await button(p, "Language").click();
    await button(p, "Deutsch").click();
    await see(p, "Einstellungen");
    await p.waitForTimeout(1000);
    const [profile] = await as(email, PASSWORD, "profiles?select=locale&limit=1");
    ok(profile?.locale === "de", `the profile says ${profile?.locale}`);
  },
  async "site-roads"() {
    const p = await open();
    await tester(p);
    await p.goto(`${APP}/trips`);
    await button(p, "New plan").click();
    await field(p, "Name").fill("By road");
    await button(p, "Create plan").click();
    for (const place of ["Eiffel Tower", "Colosseum", "Big Ben"]) {
      await button(p, "Add a place, Day 1").click();
      await choosePlace(p, "Find a place to add", place);
      await button(p, `Remove ${place}`).waitFor();
    }
    await p.getByRole("radio", { name: "Car", exact: true }).click();
    await see(p, "123 km in total, 1 hr 30 min.");
    await see(p, "1 stretch has no such road or is too long.");
    await shot(p, "roads");
  },
  async "site-layers"() {
    const p = await open();
    await button(p, "Map view").click();
    await see(p, "These layers are part of PRO.");
    await button(p, "Close", { exact: true }).click();
    await tester(p);
    await p.goto(APP);
    await button(p, "Map view").click();
    await p.getByRole("radio", { name: "Satellite photo of the day" }).click();
    await see(p, "NASA pictures, from January 2018 to two days ago.");
    await shot(p, "pro-layers");
    await button(p, "Close", { exact: true }).click();
    await p.waitForTimeout(4000);
    await shot(p, "pro-day");
  },
});

const names = process.argv.slice(2);
let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  if (names.length && !names.includes(name)) continue;
  const start = Date.now();
  problems = [];
  try {
    await test();
    ok(!problems.length, `the page reported:\n${[...new Set(problems)].join("\n")}`);
    console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.message.slice(0, 900)}${problems.length ? `\n      page: ${[...new Set(problems)].join("\n").slice(0, 900)}` : ""}`);
    const pages = browser.contexts().flatMap((c) => c.pages());
    if (SHOTS && pages.length) await pages.at(-1).screenshot({ path: `${SHOTS}/failed-${name}.png`, timeout: 8000 }).catch(() => {});
  }
  for (const c of browser.contexts()) await c.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
