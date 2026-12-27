// Accounts and the admin panel, in a real browser against e2e/local-supabase.mjs. Never run it against a live project.
//   BASE_URL=http://localhost:3100 E2E_SHOTS=dir node e2e/members.mjs [names]
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "msedge" });
const open = async (options = {}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: "reduce", locale: "en-US", ...options });
  context.setDefaultTimeout(Number(process.env.E2E_TIMEOUT ?? 45000)); // a slow computer needs more
  const page = await context.newPage();
  page.on("crash", () => console.log(`      a page crashed: ${page.url()}`));
  return page;
};
const go = (p, path) => p.goto(BASE + path, { waitUntil: "domcontentloaded" });
const see = (p, text, options) => p.getByText(text, options).first().waitFor();
const ok = (value, message) => {
  if (!value) throw new Error(message);
};
async function login(p, name, password, path = "/login") {
  await go(p, path);
  await p.getByLabel("Email or username").fill(name);
  await p.getByLabel("Password", { exact: true }).fill(password);
  await p.locator("main").getByRole("button", { name: "Log in" }).click();
}
const register = async (p, email, next) => {
  await go(p, next ? `/register?next=${encodeURIComponent(next)}` : "/register");
  await p.getByLabel("Name").fill("Dilnoza");
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Password", { exact: true }).fill("travel-2026");
  await p.getByLabel("Country (optional)").selectOption("UZ");
  await p.getByRole("button", { name: "Create account" }).click();
};
/** A new member, already on the given page */
const member = async (email, path = "/my-trips", options) => {
  const p = await open(options);
  await register(p, email, path);
  await p.waitForURL((u) => u.pathname + u.search === path);
  return p;
};
const create = async (p, kind, name, days) => {
  await p.getByRole("button", { name: `New ${kind}` }).click();
  await p.getByLabel("Name", { exact: true }).fill(name);
  if (days) await p.getByLabel("Length").selectOption(String(days));
  await p.getByRole("button", { name: `Create ${kind}` }).click();
};
const add = async (p, place, day) => {
  const box = p.getByRole("combobox", { name: "Find a place to add" });
  const button = p.getByRole("button", { name: day ? `Add a place, Day ${day}` : "Add a place" });
  await button.or(box).first().waitFor(); // the page may still be drawing
  if (await button.count()) await button.click();
  const field = day ? p.locator("section", { has: p.getByRole("heading", { name: new RegExp(`^Day ${day}`) }) }).getByRole("combobox", { name: "Find a place to add" }) : box;
  await field.fill(place);
  await p.getByRole("option", { name: new RegExp(`^${place}`) }).first().click();
  await p.getByRole("heading", { level: 3, name: place }).first().waitFor();
};
const saved = (p) => see(p, "All changes saved");
/** Names of the places in the order of the page */
const order = (p) => p.locator("main ol h3").allInnerTexts();
const same = (a, b) => ok(JSON.stringify(a) === JSON.stringify(b), `expected ${JSON.stringify(b)}, the page has ${JSON.stringify(a)}`);
/** A picture made on the spot: big, like one from a phone */
const picture = async (p, name, color) => ({ name, mimeType: "image/png", buffer: Buffer.from(await p.evaluate((c) => { const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1800 }); const g = canvas.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, 2400, 1800); return canvas.toDataURL("image/png").split(",")[1]; }, color), "base64") });
const setPrices = async (p, month, year) => {
  await p.getByLabel("One month").fill(month);
  await p.getByLabel("One year").fill(year);
  await p.locator("form", { hasText: "One month" }).getByRole("button", { name: "Save" }).click();
  await see(p, "Saved.");
};
/** Something that happens at the payment service without the site */
const happens = async (what, p) => {
  const user = await p.evaluate(() => localStorage.getItem("wl:owner"));
  ok((await fetch(`http://localhost:54321/polar/happens/${what}?user=${user}`, { method: "POST" })).ok, `${what} did not happen`);
};
const admin = async (path) => {
  const p = await open();
  await login(p, "Tester", "Tester009", `/login?next=${encodeURIComponent(path)}`);
  await p.waitForURL(`**${path}`);
  return p;
};

const PLACE = "/explore?place=Q1373583";
/** Adds the starting catalogue the way an administrator does, if nobody has done it yet */
const withPlaces = async () => {
  if ((await (await fetch("http://localhost:54321/rest/v1/destinations?select=id&limit=1", { headers: { apikey: "sb_publishable_test" } })).json()).length) return;
  const p = await admin("/super-admin");
  const add = p.getByRole("button", { name: /^Add \d+ places$/ });
  await add.click();
  await add.waitFor({ state: "detached" });
  await p.close();
};
/** Calls a function of the database as the signed-in person, the way the phone app does */
const rpcAs = async (email, password, fn, args) => {
  const headers = { apikey: "sb_publishable_test", "Content-Type": "application/json" };
  const { access_token } = await (await fetch("http://localhost:54321/auth/v1/token?grant_type=password", { method: "POST", headers, body: JSON.stringify({ email, password }) })).json();
  const res = await fetch(`http://localhost:54321/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...headers, Authorization: `Bearer ${access_token}` }, body: JSON.stringify(args) });
  ok(res.ok, `${fn}: ${await res.clone().text()}`);
};

const tests = {
  async "reviews"() {
    await withPlaces();
    // A visitor is asked to log in and comes back to the same place
    const a = await open();
    await go(a, PLACE);
    await see(a, "No reviews yet.");
    await a.getByRole("button", { name: "Write a review" }).click();
    await a.waitForURL("**/login?next=*");
    await go(a, "/register?next=" + encodeURIComponent(PLACE));
    await a.getByLabel("Name").fill("Aziza");
    await a.getByLabel("Email").fill("now-aziza@example.com");
    await a.getByLabel("Password", { exact: true }).fill("travel-2026");
    await a.getByRole("button", { name: "Create account" }).click();
    await a.waitForURL((u) => u.pathname + u.search === PLACE);
    await a.getByRole("button", { name: "Write a review" }).click();
    await a.getByRole("button", { name: "Publish review" }).click();
    await see(a, "Choose from one to five stars.");
    await a.getByText("4 stars").click({ force: true });
    await a.getByLabel("What should others know?").fill("Come at sunrise, before the buses.");
    await a.getByRole("button", { name: "Publish review" }).click();
    await see(a, "Your review");
    await see(a, "Come at sunrise");
    await see(a, "1 review");

    // Another member sees it, adds their own and reports it
    const b = await member("now-bek@example.com", PLACE);
    await see(b, "Come at sunrise");
    await see(b, "Aziza");
    await b.getByRole("button", { name: "Write a review" }).click();
    await b.getByText("2 stars").click({ force: true });
    await b.getByRole("button", { name: "Publish review" }).click();
    await see(b, "2 reviews");
    await see(b, "3.0");
    await b.getByRole("button", { name: "Report this review" }).click();
    await b.getByRole("button", { name: "Send report" }).click();
    await see(b, "Choose what is wrong.");
    await b.getByLabel("Advertising or spam").check();
    await b.getByLabel("Tell us more").fill("It sells a tour.");
    await b.getByRole("button", { name: "Send report" }).click();
    await see(b, "Thank you. A moderator will look at it");

    // The phone of the writer hears about it
    await rpcAs("now-aziza@example.com", "travel-2026", "save_push_token", { p_token: "ExponentPushToken[abcdefghij123456]" });
    const m = await admin("/super-admin/reports");
    await see(m, "It sells a tour.");
    await see(m, "Come at sunrise");
    await m.getByRole("button", { name: "Hide review" }).click();
    await see(m, "Nothing waits for you.");
    await go(m, "/super-admin/reviews?filter=hidden");
    await see(m, "Come at sunrise");
    await go(m, "/super-admin/log");
    await see(m, "Hid a review by");

    await go(a, PLACE);
    await see(a, "A moderator has hidden this review.");
    await a.getByRole("link", { name: "1 new notification" }).click();
    await see(a, "A moderator has hidden your review of");
    await a.getByRole("link", { name: "Notifications", exact: true }).waitFor();
    await go(b, "/notifications");
    await see(b, "Thank you for your report. We have dealt with it.");
    const pushed = await (await fetch("http://localhost:54321/push")).json();
    ok(pushed.some((x) => x.body.startsWith("A moderator has hidden your review") && x.data.place === "Q1373583"), `the phone got ${JSON.stringify(pushed)}`);

    // Bringing it back, and deleting one's own
    await go(m, "/super-admin/reviews");
    await m.getByRole("button", { name: "Show it again" }).click();
    await m.getByRole("button", { name: "Hide review" }).nth(1).waitFor();
    await go(b, PLACE);
    await see(b, "Come at sunrise");
    await b.getByRole("button", { name: "Change your review" }).click();
    await b.getByRole("button", { name: "Delete review" }).click();
    await see(b, "1 review");
    await b.getByRole("button", { name: "Write a review" }).waitFor();
    return b;
  },
  async "report-place"() {
    await withPlaces();
    const p = await member("now-karim@example.com", PLACE);
    await p.getByRole("button", { name: "Report a mistake" }).click();
    await p.getByLabel("Wrong information").check();
    await p.getByRole("button", { name: "Send report" }).click();
    await see(p, "Thank you. A moderator will look at it");
    const m = await admin("/super-admin/reports");
    await see(m, "Wrong information");
    await m.getByRole("button", { name: "Corrected" }).click();
    await see(m, "Nothing waits for you.");
    await m.getByRole("link", { name: "Closed" }).click();
    await see(m, "Dealt with");
    return m;
  },
  async "assistant"() {
    await withPlaces();
    const v = await open();
    await go(v, "/assistant");
    await see(v, "Log in to ask. It is free.");
    const refused = await v.evaluate(async () => (await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turns: [{ role: "user", text: "Hello" }] }) })).status);
    ok(refused === 401, `a visitor without an account got ${refused}`);

    const p = await member(`now-traveller-${Date.now()}@example.com`, "/assistant");
    await see(p, "5 questions left today");
    await p.getByRole("button", { name: "Plan 3 days in Samarkand and Bukhara" }).click();
    await p.getByRole("heading", { name: "Silk Road in 3 days" }).waitFor();
    await see(p, "4 questions left today");
    await see(p, "<b>Book</b> early, see this site");
    ok(!(await p.getByRole("link", { name: "this site" }).count()), "an outside link came through");
    ok(!(await p.getByRole("link", { name: "Atlantis" }).count()), "a place that is not in the catalogue became a link");
    await see(p, "Places in this answer");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/assistant-route.png`, fullPage: true });
    await p.getByRole("button", { name: "Save as a plan" }).click();
    await see(p, "Saved to My Trips.");
    await p.getByRole("link", { name: "Open the plan" }).click();
    await p.getByRole("heading", { level: 1, name: "Silk Road in 3 days" }).waitFor();
    ok((await order(p)).length === 4, "the plan does not have its four places");
    await p.goBack();
    await p.getByRole("heading", { name: "Silk Road in 3 days" }).waitFor(); // the conversation is still there

    // What cannot be answered does not cost a question
    const question = p.getByLabel("Your question");
    const answered = async (text, result, left) => {
      await question.fill(text);
      await question.press("Enter");
      await p.getByText(result, { exact: true }).last().waitFor();
      await p.getByRole("button", { name: "Ask", exact: true }).waitFor();
      await see(p, left);
    };
    await answered("Please refuse", "The assistant cannot help with this. Ask something about travel.", "4 questions left today");
    await answered("The service is overloaded", "The answer broke off. Ask again.", "4 questions left today");
    await answered("Now break off", "This answer starts well and then", "4 questions left today");
    for (const [i, left] of ["3 questions left today", "2 questions left today", "1 question left today", "No questions left today."].entries()) await answered(`Hello ${i}`, `You asked: Hello ${i}`, left);
    ok(await p.getByRole("button", { name: "Ask", exact: true }).isDisabled(), "a sixth question can be sent");
    await p.getByRole("button", { name: "Start over" }).click();
    await go(p, "/assistant?about=Q1373583");
    await see(p, "What else is worth seeing near Registan?");
    return p;
  },
  async "journal"() {
    await withPlaces();
    // "I’ve been here" on a place asks a visitor to log in and comes back to that place
    const v = await open();
    await go(v, PLACE);
    await v.getByRole("link", { name: "I’ve been here" }).click();
    await v.waitForURL((u) => u.pathname === "/my-trips" && u.searchParams.has("been"));
    const been = new URL(v.url()).pathname + new URL(v.url()).search;
    ok(new URL((await v.locator("main").getByRole("link", { name: "Log in" }).getAttribute("href")), BASE).searchParams.get("next") === been, "the way back lost the place");
    const p = await member("now-journal@example.com", been);
    const form = p.getByRole("dialog", { name: "Where have you been?" });
    await form.waitFor();
    const name = await form.getByLabel("Name").inputValue();
    ok(name.length > 2, "the place is not filled in");
    await form.getByLabel("When (optional)").fill("2999-01-01");
    await form.getByRole("button", { name: "Save" }).click();
    await form.getByText("Enter a day between 1900 and today.").waitFor();
    await form.getByLabel("When (optional)").fill("2025-05-12");
    await form.getByLabel("What do you remember?").fill("Sunrise from the roof.\nGreen tea.");
    await form.getByTestId("visit-photos").setInputFiles([await picture(p, "a.png", "#d2691e"), await picture(p, "b.png", "#1e6bd2"), { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no photo") }]);
    await form.getByText("This file is not a photo").waitFor();
    await form.getByAltText("Photo 2").waitFor();
    // Escape must not throw the work away
    await p.keyboard.press("Escape");
    ok(await form.isVisible(), "Escape closed a form with unsaved work");
    await form.getByRole("button", { name: "Save" }).click();
    const view = p.getByRole("dialog", { name, exact: true });
    await view.getByText("Sunrise from the roof.").waitFor();
    await view.getByText("May 12, 2025").waitFor();
    const loaded = (n) => p.waitForFunction((n) => { const all = [...document.querySelectorAll("dialog img")]; return all.length === n && all.every((i) => i.complete && i.naturalWidth === 1600); }, n);
    await loaded(2);
    ok(!p.url().includes("been="), "the address still asks for the form");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/journal-view.png` });

    // Change it: one photo less, another note
    await view.getByRole("button", { name: "Edit" }).click();
    const edit = p.getByRole("dialog", { name: "Edit this entry" });
    await edit.getByRole("button", { name: "Remove photo 1" }).click();
    await edit.getByLabel("What do you remember?").fill("Green tea at sunrise.");
    await edit.getByRole("button", { name: "Save" }).click();
    await view.getByText("Green tea at sunrise.").waitFor();
    await loaded(1);
    await view.getByRole("button", { name: "Close" }).first().click();

    // A second place, found by its name, without photos
    await p.getByRole("button", { name: "Add a place" }).click();
    await form.getByRole("button", { name: "Save" }).click();
    await form.getByText("Choose the place first.").waitFor();
    await form.getByRole("combobox", { name: "Search for the place" }).fill("Tashkent");
    await p.getByRole("option", { name: /^Tashkent/ }).first().click();
    await form.getByRole("button", { name: "Save" }).click();
    await p.getByRole("dialog", { name: "Tashkent" }).getByRole("button", { name: "Close" }).first().click();
    await p.getByRole("img", { name: "Map of the places you have been to" }).waitFor();

    // It is still there after a new start, the photo too
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.getByRole("heading", { level: 3, name }).waitFor();
    await p.waitForFunction(() => [...document.querySelectorAll("article img")].some((i) => i.naturalWidth === 1600));
    ok((await p.getByRole("heading", { level: 3 }).allInnerTexts()).indexOf(name) < (await p.getByRole("heading", { level: 3 }).allInnerTexts()).indexOf("Tashkent"), "an entry without a date comes first");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/journal-page.png`, fullPage: true });

    // Nobody else sees any of it
    const other = await member("now-journal-2@example.com");
    await other.getByRole("button", { name: "Add a place" }).waitFor();
    ok((await other.getByRole("heading", { level: 3 }).count()) === 0, "another member sees the journal");

    await p.getByRole("button", { name: "Tashkent" }).click();
    const gone = p.getByRole("dialog", { name: "Tashkent" });
    await gone.getByRole("button", { name: "Delete" }).click();
    await gone.getByRole("button", { name: "Delete entry" }).click();
    await p.getByRole("heading", { level: 3, name: "Tashkent" }).waitFor({ state: "detached" });
    return p;
  },
  async "delete-account"() {
    const email = `now-leaving-${Date.now().toString(36)}@example.com`;
    // A journal with a photo: the file must go too
    const p = await member(email, "/my-trips?been=41.3,69.24&name=Home");
    const form = p.getByRole("dialog", { name: "Where have you been?" });
    await form.getByTestId("visit-photos").setInputFiles([await picture(p, "home.png", "#335577")]);
    await form.getByAltText("Photo 1").waitFor();
    await form.getByRole("button", { name: "Save" }).click();
    const kept = await p.locator('dialog img[src*="/journal/"]').getAttribute("src");
    ok((await fetch(kept)).ok, "the photo of the journal cannot be opened");
    await go(p, "/account");
    await p.setInputFiles('input[type="file"]', { name: "me.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
    const photo = p.locator('main img[src*="/avatars/"]');
    await photo.waitFor();
    const file = await photo.getAttribute("src");
    ok((await fetch(file)).ok, "the photo cannot be opened");
    await p.getByRole("button", { name: "Delete my account" }).click();
    const dialog = p.getByRole("dialog");
    await dialog.getByLabel("Enter your password to confirm").fill("wrong-password");
    await dialog.getByRole("button", { name: "Delete my account" }).click();
    await see(p, "The email or password does not match.");
    await dialog.getByLabel("Enter your password to confirm").fill("travel-2026");
    await dialog.getByRole("button", { name: "Delete my account" }).click();
    await p.waitForURL((u) => u.pathname === "/");
    await p.getByRole("link", { name: "Log in" }).first().waitFor();
    ok(!(await fetch(file)).ok, "the photo is still on the server");
    ok(!(await fetch(kept)).ok, "the photo of the journal is still on the server");
    await login(p, email, "travel-2026");
    await see(p, "The email or password does not match.");
    return p;
  },
  async "admin-health"() {
    // An error in a visitor's browser reaches the panel without the visitor's address
    const v = await open();
    await go(v, "/destinations");
    await v.waitForLoadState("load");
    await v.waitForTimeout(1500);
    await v.evaluate(() => setTimeout(() => { throw new Error("Broken on purpose for someone@example.com"); }));
    await v.waitForTimeout(1500);
    ok((await fetch(BASE + "/api/jobs/daily")).status === 401, "the daily job is open to everyone");
    ok((await fetch(BASE + "/api/jobs/daily", { headers: { Authorization: "Bearer test-cron" } })).status === 200, "the daily job did not run");
    // Figures are sent at most every fifteen seconds
    await v.waitForTimeout(15500);
    await fetch(BASE + "/api/errors", { method: "POST", body: JSON.stringify({ message: "Second error", source: "mobile", path: "/globe" }) });
    await v.waitForTimeout(1500);
    const p = await admin("/super-admin/health");
    await see(p, "Broken on purpose for [email]");
    await see(p, "Exchange rates");
    await p.getByText("Asking the services").waitFor({ state: "detached" });
    ok((await p.getByText("Works", { exact: true }).count()) >= 5, "the services of the stand-in do not work");
    ok(!(await p.getByText("Put the key into").count()), "a key of e2e/test.env did not arrive");
    return p;
  },
  async "admin-catalogue"() {
    const p = await admin("/super-admin/catalogue");
    await p.getByRole("cell", { name: "O‘zbekcha" }).waitFor();
    await p.getByRole("link", { name: /^Without places/ }).click();
    await p.getByRole("link", { name: "Andorra" }).click();
    await p.waitForURL("**/super-admin/places?country=AD");
    await see(p, "Show all countries");
    return p;
  },
  async "light-mode"() {
    const p = await open();
    await go(p, "/destinations");
    await p.getByRole("button", { name: "Switch to light mode" }).click();
    // The colour follows one frame after the theme
    const look = (theme, colour) => p.waitForFunction(([t, c]) => document.documentElement.dataset.theme === t && (!c || getComputedStyle(document.body).backgroundColor === c), [theme, colour]);
    await look("day-sky", "rgb(244, 247, 253)");
    await go(p, "/popular-places");
    await look("day-sky", "rgb(244, 247, 253)");
    await go(p, "/explore"); // the globe stays at night
    await p.getByRole("button", { name: "Switch to dark mode" }).click();
    await look("night-sky");
    return p;
  },
  async "register-checks"() {
    // Without scripts a press on the button must not send the password anywhere
    const still = await open({ javaScriptEnabled: false });
    await go(still, "/login");
    ok(await still.locator("main form button:not([type])").isDisabled(), "the form can be sent before the page is ready");
    ok(!(await still.locator("main form [name]").count()), "the browser could put the password in the address");
    await still.context().close();
    const p = await open();
    await go(p, "/register");
    await p.getByRole("button", { name: "Create account" }).click();
    await see(p, "Enter your name.");
    ok((await p.evaluate(() => document.activeElement?.id)) === "name", "focus did not move to the first error");
    await p.getByLabel("Email").fill("not-an-email");
    await p.getByLabel("Password", { exact: true }).fill("short");
    await see(p, "Enter a full email address");
    await register(p, "new2@example.com");
    await see(p, "Check your email");
    await login(p, "new2@example.com", "travel-2026");
    await see(p, "This email is not confirmed yet.");
    return p;
  },
  /** On a slow connection people type before the page's programs have arrived */
  async "early-typing"() {
    const p = await open();
    let arrive;
    const slow = new Promise((done) => (arrive = done));
    await p.route(/_next\/static\/chunks\/.*\.js/, async (route) => (await slow, route.continue()));
    await p.goto(BASE + "/login?next=%2Faccount", { waitUntil: "commit" });
    await p.getByLabel("Email or username").fill("Tester");
    await p.getByLabel("Password", { exact: true }).fill("Tester009");
    arrive();
    await p.locator("main form button.btn-primary:enabled").waitFor();
    await p.getByRole("button", { name: "Show" }).click(); // draws the form once more
    same([await p.getByLabel("Email or username").inputValue(), await p.getByLabel("Password", { exact: true }).inputValue()], ["Tester", "Tester009"]);
    await p.locator("main").getByRole("button", { name: "Log in" }).click();
    await p.waitForURL("**/account");
    return p;
  },
  async "member-account"() {
    const p = await open();
    await go(p, "/explore?place=Q1373583");
    await p.getByRole("button", { name: "Save" }).click();
    await register(p, "now-dilnoza2@example.com");
    await p.waitForURL("**/account");
    await see(p, "now-dilnoza2@example.com");
    ok((await p.locator("#country").inputValue()) === "UZ", "the country was not kept");
    await p.getByLabel("Name").fill("Dilnoza K.");
    await p.getByRole("button", { name: "Save changes" }).click();
    await see(p, "Changes saved.");
    await see(p, "Dilnoza K.");
    await go(p, "/super-admin");
    ok(await p.getByRole("heading", { name: /not found|page/i }).first().isVisible(), "a member must not find the admin panel");
    return p;
  },
  async "wrong-password"() {
    const p = await open();
    await login(p, "Tester", "nope");
    await see(p, "The email or password does not match.");
    await go(p, "/account");
    await p.waitForURL("**/login?next=%2Faccount");
    return p;
  },
  async "admin-dashboard"() {
    await withPlaces();
    const p = await open();
    await login(p, "Tester", "Tester009");
    await p.waitForURL("**/super-admin");
    await see(p, "Logged in within 30 days");
    const numbers = (await p.locator("dl").innerText()).match(/\d+/g).map(Number);
    ok(numbers.some((n) => n >= 540), "the starting catalogue is not counted"); // more than 540 after admin-add-place
    return p;
  },
  async "admin-add-place"() {
    const p = await admin("/super-admin/places/new");
    await p.getByRole("button", { name: "Add a place" }).click();
    await see(p, "Enter the name in English.");
    await p.getByLabel("Name, English").fill("Zaamin National Park");
    await p.getByLabel("Name, O‘zbekcha").fill("Zomin milliy bog‘i");
    await p.getByLabel("About the place, English").fill("Juniper forests on the slopes of the Turkestan Range.");
    await p.getByLabel("Category").selectOption("nature");
    await p.getByLabel("Country").selectOption("UZ");
    await p.getByLabel("Coordinates").fill("39.65, 68.40");
    await p.getByRole("button", { name: "Add a place" }).click();
    await see(p, "Add a photo before publishing");
    await p.setInputFiles('input[type="file"]', join(import.meta.dirname, "../src/app/favicon.ico"));
    await see(p, /This file is not a photo|This photo is too small/); // some browsers can read icons
    const picture = await p.evaluate(() => {
      const c = Object.assign(document.createElement("canvas"), { width: 2600, height: 1950 });
      const x = c.getContext("2d");
      const g = x.createLinearGradient(0, 0, 0, 1950);
      for (const [at, color] of [[0, "#7fb4e6"], [0.5, "#dfeaf5"], [0.5, "#2f5d3a"], [1, "#173620"]]) g.addColorStop(at, color);
      x.fillStyle = g;
      x.fillRect(0, 0, 2600, 1950);
      return c.toDataURL("image/jpeg").split(",")[1];
    });
    await p.setInputFiles('input[type="file"]', { name: "zaamin.jpg", mimeType: "image/jpeg", buffer: Buffer.from(picture, "base64") });
    await p.locator('main img[src*="/storage/v1/object/public/places/"]').waitFor();
    await p.getByLabel("Photographer").fill("Test photographer");
    await p.getByRole("button", { name: "Add a place" }).click();
    await p.waitForURL(/places\/[0-9a-f-]{36}/);
    await see(p, "Saved.");
    // The same visit must already show it on the site
    const v = await open();
    await go(v, "/");
    await see(v, "Picked by our editors");
    await go(v, "/uz/explore?place=zaamin-national-park");
    await see(v, "Zomin milliy bog‘i");
    await see(v, "Juniper forests");
    if (SHOTS) await v.screenshot({ path: `${SHOTS}/new-place-on-site.png` });
    await v.context().close();
    return p;
  },
  async "admin-edit-place"() {
    const p = await admin("/super-admin/places?q=eiffel");
    await p.getByRole("link", { name: "Eiffel Tower" }).click();
    await p.getByLabel("Draft: only staff see it").check();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await see(p, "Saved.");
    const listed = async () => (await (await fetch(`${BASE}/data/geo/en`)).json()).places.some((x) => x.en === "Eiffel Tower");
    ok(!(await listed()), "a draft is still on the site");
    await p.getByLabel("Published: everyone sees it").check();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await see(p, "Saved.");
    for (let i = 0; i < 10 && !(await listed()); i++) await p.waitForTimeout(500);
    ok(await listed(), "the place did not come back");
    return p;
  },
  async "admin-pro"() {
    const p = await admin("/super-admin/pro");
    await setPrices(p, "4.99", "39");
    await see(p, "Open. Members can buy PRO on the PRO page.");
    await go(p, "/pro");
    await see(p, "$4.99 a month");
    await see(p, "$39 a year");

    const member = await open();
    await register(member, "now-gold@example.com");
    await member.waitForURL("**/account");
    ok((await member.request.get(`${BASE}/api/pro/layers`)).status() === 403, "PRO layers are open to a free member");
    await go(p, "/super-admin/users?q=now-gold");
    await p.getByRole("button", { name: "Manage Dilnoza" }).click();
    await p.getByLabel("How long").selectOption("12");
    await p.getByRole("button", { name: "Give PRO" }).click();
    await see(p, "Saved.");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/manage-user.png` });
    ok((await member.request.get(`${BASE}/api/pro/layers`)).status() === 200, "PRO layers are closed to a PRO member");
    await member.reload();
    await see(member, "PRO until");
    await go(member, "/explore");
    await member.getByRole("button", { name: "PRO map layers" }).click();
    const photo = member.waitForResponse((r) => r.url().includes("VIIRS_NOAA20_CorrectedReflectance") && r.ok(), { timeout: 90000 });
    await member.getByLabel("Satellite photo of the day").check();
    await photo;
    if (SHOTS) {
      await member.waitForTimeout(6000);
      await member.screenshot({ path: `${SHOTS}/pro-layer.png` });
    }
    await member.context().close();
    return p;
  },
  async "buy-pro"() {
    const a = await admin("/super-admin/pro");
    await setPrices(a, "4.99", "39");
    await a.context().close();
    const p = await open();
    await go(p, "/pro");
    await see(p, "34% less than paying monthly");
    await p.getByRole("button", { name: "Get PRO monthly" }).click();
    await p.waitForURL("**/login?next=%2Fpro");
    await register(p, "now-buyer@example.com", "/pro");
    await p.waitForURL("**/pro");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/pro-offers.png`, fullPage: true });
    await p.getByRole("button", { name: "Get PRO monthly" }).click();
    await see(p, "WorldLens PRO, monthly: 499 usd, en, now-buyer@example.com");
    ok((await p.request.get(`${BASE}/api/pro/layers`)).status() === 403, "PRO is on before the payment");
    await p.getByRole("button", { name: "Pay" }).click();
    await p.waitForURL("**/account?paid=1#plan");
    await see(p, "Payment received. You have PRO.");
    await see(p, "$4.99 a month");
    await see(p, /^Renews on /);
    ok((await p.request.get(`${BASE}/api/pro/layers`)).status() === 200, "PRO is not on after the payment");

    // To yearly at once, back to monthly at the end of the year, and never mind
    await p.getByRole("button", { name: "Switch to yearly" }).click();
    await see(p, "The new price is $39 a year.");
    await p.getByRole("dialog").getByRole("button", { name: "Switch to yearly" }).click();
    await p.locator("#plan").getByText("$39 a year").waitFor();
    await p.getByRole("button", { name: "Switch to monthly" }).click();
    await p.getByRole("dialog").getByRole("button", { name: "Switch to monthly" }).click();
    await see(p, "After that you pay monthly.");
    await p.getByRole("button", { name: "Keep yearly" }).click();
    await see(p, /^Renews on /);
    await p.getByRole("button", { name: "Cancel renewal" }).click();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/cancel-renewal.png` });
    await p.getByRole("dialog").getByRole("button", { name: "Cancel renewal" }).click();
    await see(p, /and does not renew\./);
    ok((await p.request.get(`${BASE}/api/pro/layers`)).status() === 200, "PRO ended before the paid time");
    await p.getByRole("button", { name: "Renew again" }).click();
    await see(p, /^Renews on /);
    if (SHOTS) await p.locator("#plan").screenshot({ path: `${SHOTS}/plan.png` });
    await p.getByRole("button", { name: /^Invoice of/ }).first().click();
    await p.waitForURL("**/polar/invoice/*.pdf");
    return p;
  },
  async "payment-troubles"() {
    const shop = await admin("/super-admin/pro");
    await setPrices(shop, "4.99", "39");
    await shop.context().close();
    const p = await member("now-late@example.com", "/pro");
    await p.getByRole("button", { name: "Get PRO yearly" }).click();
    await p.getByRole("button", { name: "Pay" }).click();
    await see(p, "Payment received. You have PRO.");
    await happens("late", p);
    await go(p, "/account");
    await see(p, "The last payment did not go through.");
    ok((await p.request.get(`${BASE}/api/pro/layers`)).status() === 200, "PRO is gone on the first day of a failed payment");
    if (SHOTS) await p.locator("#plan").screenshot({ path: `${SHOTS}/payment-late.png` });
    await p.getByRole("button", { name: "Card and billing address" }).click();
    await p.waitForURL("**/polar/portal");
    await go(p, "/account");
    await happens("refund", p);
    await happens("ended", p);
    await p.reload();
    await see(p, "Refunded");
    await p.locator("#plan").getByText("Free", { exact: true }).waitFor();
    ok((await p.request.get(`${BASE}/api/pro/layers`)).status() === 403, "PRO goes on after the provider ended it");
    // Nobody can speak for the payment service
    const forged = await p.request.post(`${BASE}/api/billing/webhook`, { headers: { "webhook-id": "x", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": "v1,AAAA" }, data: { type: "order.paid" } });
    ok(forged.status() === 403, `a forged message got ${forged.status()}`);
    const a = await admin("/super-admin/pro");
    await a.getByRole("heading", { name: "Payments" }).waitFor();
    await a.getByRole("cell", { name: /now-late@example\.com/ }).last().waitFor();
    if (SHOTS) await a.screenshot({ path: `${SHOTS}/admin-payments.png`, fullPage: true });
    await a.context().close();
    return p;
  },
  async "plan-roads"() {
    const p = await admin("/my-trips");
    await create(p, "plan", "By road", 1);
    await p.waitForURL("**/my-trips/*");
    for (const place of ["Eiffel Tower", "Colosseum", "Big Ben"]) await add(p, place);
    await p.getByRole("button", { name: "Car", exact: true }).click();
    await see(p, "123 km in total, 1 hr 30 min.");
    await see(p, "1 stretch has no such road or is too long.");
    await see(p, "123 km, 1 hr 30 min from the previous place");
    await see(p, /^1,434 km from the previous place/); // over the sea it stays a straight line
    await p.getByRole("link", { name: "Powered by Geoapify" }).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/roads.png` });
    await p.getByRole("button", { name: "On foot" }).click();
    await see(p, "2 stretches have no such road or are too long.");
    const m = await member("now-noroads@example.com");
    ok((await m.request.post(`${BASE}/api/pro/roads`, { data: { mode: "drive", pairs: [["Q243", "Q10285"]] } })).status() === 403, "roads are open to a free member");
    ok((await p.request.post(`${BASE}/api/pro/roads`, { data: { mode: "fly", pairs: [["Q243", "Q10285"]] } })).status() === 400, "an unknown way of travelling was accepted");
    await m.context().close();
    return p;
  },
  async "admin-suspend"() {
    const member = await open();
    await register(member, "now-bad@example.com");
    await member.waitForURL("**/account");
    const p = await admin("/super-admin/users?q=now-bad");
    await p.getByRole("button", { name: "Manage Dilnoza" }).click();
    await p.getByRole("button", { name: "Suspend account" }).click();
    await p.getByRole("button", { name: "Restore account" }).waitFor();
    await login(member, "now-bad@example.com", "travel-2026");
    await see(member, "This account is suspended.");
    await p.getByRole("button", { name: "Restore account" }).click();
    await p.getByRole("button", { name: "Suspend account" }).waitFor();
    await member.context().close();
    return p;
  },
  async "admin-ads"() {
    const p = await admin("/super-admin/ads");
    await p.locator("summary", { hasText: "New advertisement" }).click();
    await p.getByLabel("Text").fill("Test advertisement");
    await p.getByLabel("Address it opens").fill("https://example.com/tour");
    await p.getByRole("button", { name: "Save" }).first().click();
    await p.locator("summary", { hasText: "Test advertisement" }).waitFor();
    const v = await open();
    await go(v, "/popular-places");
    await v.getByRole("link", { name: /Test advertisement/ }).waitFor();
    await v.context().close();
    await go(p, "/popular-places"); // staff have PRO
    await p.getByRole("link", { name: "Admin panel" }).waitFor();
    await p.waitForTimeout(1500);
    ok(!(await p.getByRole("link", { name: /Test advertisement/ }).count()), "a PRO member sees advertisements");
    await go(p, "/super-admin/log");
    await see(p, "Saved an advertisement");
    return p;
  },
  async "saved-places-follow"() {
    const a = await open();
    await go(a, "/explore?place=Q1373583");
    await a.getByRole("button", { name: "Save" }).click();
    await register(a, "now-sync@example.com");
    await a.waitForURL("**/account");
    await a.waitForFunction(() => localStorage.getItem("wl:owner"));
    const b = await open();
    await login(b, "now-sync@example.com", "travel-2026");
    await b.waitForURL("**/account");
    await b.waitForFunction(() => localStorage.getItem("wl:saved")?.includes("Q1373583"));
    await b.getByRole("button", { name: "Log out", exact: true }).click();
    await b.getByRole("link", { name: "Register" }).first().waitFor();
    ok((await b.evaluate(() => localStorage.getItem("wl:saved"))) === "[]", "saved places stayed on the computer");
    await a.context().close();
    return b;
  },
  async "plan-from-place"() {
    const p = await open();
    await go(p, "/explore?place=Q1373583");
    await p.getByRole("button", { name: "Add to a trip" }).click();
    await see(p, "Log in to plan trips day by day");
    await p.getByRole("dialog").getByRole("link", { name: "Create account" }).click();
    await p.waitForURL("**/register?next=**");
    await register(p, "now-plan@example.com", new URL(p.url()).searchParams.get("next"));
    await p.waitForURL("**/explore?place=Q1373583");
    await p.getByRole("button", { name: "Add to a trip" }).click();
    await p.getByRole("button", { name: "New plan" }).click();
    await see(p, "Registan will be the first place in it.");
    await p.getByRole("button", { name: "Create plan" }).click();
    await see(p, "Enter a name.");
    await p.getByLabel("Name", { exact: true }).fill("Silk Road");
    await p.getByRole("button", { name: "Create plan" }).click();
    await p.getByRole("button", { name: "Add to Silk Road" }).waitFor();
    await p.getByRole("button", { name: "New collection" }).click();
    await p.getByLabel("Name", { exact: true }).fill("Squares");
    await p.getByRole("button", { name: "Create collection" }).click();
    ok(await p.getByLabel("Squares").isChecked(), "the place is not in the new collection");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/add-to.png` });
    await go(p, "/my-trips");
    await p.getByRole("link", { name: "Silk Road" }).waitFor();
    await p.getByRole("link", { name: "Squares" }).click();
    await p.waitForURL("**/my-trips/*");
    same(await order(p), ["Registan"]);
    return p;
  },
  async "plan-editor"() {
    const p = await member("now-editor@example.com");
    await create(p, "plan", "Europe by train", 3);
    await p.waitForURL("**/my-trips/*");
    await add(p, "Eiffel Tower", 1);
    await add(p, "Colosseum", 1);
    await add(p, "Big Ben", 3);
    same(await order(p), ["Eiffel Tower", "Colosseum", "Big Ben"]);
    await see(p, /km from the previous place/);
    await p.getByRole("button", { name: "Move Colosseum later" }).click(); // over the edge of its day
    await p.getByLabel("Day for Eiffel Tower").selectOption("2");
    same(await order(p), ["Colosseum", "Eiffel Tower", "Big Ben"]);
    await p.getByRole("button", { name: "Add a note" }).first().click();
    await p.getByLabel("Note", { exact: true }).fill("Tickets at 10:00");
    await p.getByRole("button", { name: "Save note" }).click();
    await p.getByRole("button", { name: "Change name or dates" }).click();
    await p.getByLabel("First day (optional)").fill("2027-04-05");
    await p.getByLabel("Length").selectOption("4");
    await p.getByRole("button", { name: "Save changes" }).click();
    await see(p, "Monday, April 5");
    await saved(p);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/editor-full.png`, fullPage: true });
    await p.reload();
    await see(p, "Tickets at 10:00");
    await see(p, "Thursday, April 8");
    same(await order(p), ["Colosseum", "Eiffel Tower", "Big Ben"]);

    // The link works for anyone, in their language, and stops the moment it is turned off
    await p.getByRole("button", { name: "Share", exact: true }).click();
    await p.getByLabel("Anyone with the link can see it").check();
    const link = await p.getByLabel("Link", { exact: true }).inputValue();
    await p.locator("dialog button:not([disabled])", { hasText: "Copy link" }).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/share.png` });
    const v = await open({ locale: "uz-UZ" });
    await v.goto(link, { waitUntil: "domcontentloaded" });
    await v.getByRole("heading", { name: "Europe by train" }).waitFor();
    await see(v, /Dilnoza/);
    await see(v, "Tickets at 10:00");
    ok(/\/uz\/shared\//.test(v.url()), `the visitor's language was not used: ${v.url()}`);
    ok((await v.locator('meta[name="robots"]').getAttribute("content")).includes("noindex"), "a shared plan can be found by search engines");
    if (SHOTS) await v.screenshot({ path: `${SHOTS}/shared.png`, fullPage: true });
    await p.getByLabel("Anyone with the link can see it").uncheck();
    await p.keyboard.press("Escape");
    await saved(p);
    ok((await v.goto(link)).status() === 404, "the link still works after sharing was turned off");
    await v.context().close();

    // Free members see what PRO adds, and the server refuses them too
    await see(p, "PRO shows the real roads");
    const refused = await p.request.post(`${BASE}/api/pro/arrange`, { data: { stops: [{ place: "Q243", day: 1 }], days: 1, spread: false } });
    ok(refused.status() === 403, `a free member can arrange: ${refused.status()}`);
    ok((await p.request.get(`${BASE}/api/pro/calendar?id=${p.url().split("/").pop()}&locale=en`)).status() === 403, "a free member can download the calendar");
    await p.getByRole("button", { name: "Delete", exact: true }).click();
    await p.getByRole("button", { name: "Delete plan" }).click();
    await p.waitForURL("**/my-trips");
    ok(!(await p.getByRole("link", { name: "Europe by train" }).count()), "the plan is still listed");
    return p;
  },
  async "free-limits"() {
    const p = await member("now-limits@example.com");
    for (const name of ["One", "Two", "Three", "Four"]) {
      await go(p, "/my-trips");
      await create(p, "plan", name);
      if (name !== "Four") await p.waitForURL("**/my-trips/*");
    }
    await see(p, "The free plan has room for 3 travel plans.");
    ok((await p.getByLabel("Length").locator("option").count()) === 7, "the free plan offers more days than it has");
    await p.getByRole("dialog").getByRole("link", { name: "See what PRO includes" }).waitFor();
    return p;
  },
  async "collection-saved"() {
    const p = await member("now-collect@example.com", "/explore?place=Q9141");
    await p.getByRole("button", { name: "Save" }).click();
    await go(p, "/my-trips");
    await create(p, "collection", "Wonders");
    await see(p, "This collection is empty.");
    await p.getByRole("button", { name: "Add a place" }).click();
    await p.getByRole("option", { name: /Taj Mahal/ }).click(); // saved places are offered before typing
    await add(p, "Machu Picchu");
    await p.getByRole("button", { name: "Move Machu Picchu earlier" }).click();
    same(await order(p), ["Machu Picchu", "Taj Mahal"]);
    await p.getByRole("button", { name: "Remove Taj Mahal" }).click();
    await saved(p);
    await p.reload();
    await p.getByRole("heading", { level: 3, name: "Machu Picchu" }).waitFor();
    same(await order(p), ["Machu Picchu"]);
    await p.getByRole("button", { name: "Delete", exact: true }).click();
    await p.getByRole("button", { name: "Delete collection" }).click();
    await p.waitForURL("**/my-trips");
    return p;
  },
  async "lost-connection"() {
    const p = await member("now-offline@example.com");
    await create(p, "collection", "Offline");
    await p.waitForURL("**/my-trips/*");
    await add(p, "Taj Mahal");
    await saved(p);
    // No answer from the database: the change stays on the page and can be sent again
    await p.route("**/rpc/save_list", (r) => r.abort());
    await add(p, "Colosseum");
    await see(p, "Your last change is not saved yet.");
    await p.unroute("**/rpc/save_list");
    await p.getByRole("button", { name: "Try again" }).click();
    await saved(p);
    // The same list on a second device
    const other = await open();
    await login(other, "now-offline@example.com", "travel-2026", `/login?next=${encodeURIComponent(new URL(p.url()).pathname)}`);
    await other.waitForURL("**/my-trips/*");
    await add(other, "Big Ben");
    await saved(other);
    await p.getByRole("button", { name: "Remove Colosseum" }).click();
    await see(p, "This was changed on another device.");
    same(await order(p), ["Taj Mahal", "Colosseum", "Big Ben"]);
    await other.context().close();
    // Somebody else's list
    const stranger = await member("now-stranger@example.com");
    await go(stranger, new URL(p.url()).pathname);
    await see(stranger, "This plan or collection was deleted, or it belongs to another account.");
    await stranger.context().close();
    return p;
  },
  async "plan-pro"() {
    const p = await admin("/my-trips");
    await create(p, "plan", "Grand tour", 2);
    await p.waitForURL("**/my-trips/*");
    for (const place of ["Eiffel Tower", "Colosseum", "Big Ben", "Acropolis of Athens"]) await add(p, place, 1);
    const before = await order(p);
    await p.getByRole("button", { name: "Within each day" }).click();
    await see(p, /The route is now .* instead of/);
    same(await order(p), ["Eiffel Tower", "Big Ben", "Colosseum", "Acropolis of Athens"]);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/arranged.png` });
    await p.getByRole("button", { name: "Undo" }).click();
    same(await order(p), before);
    await p.getByRole("button", { name: "Spread over all days" }).click();
    await see(p, /The route is now .* instead of/);
    ok((await p.locator("main section", { has: p.getByRole("heading", { name: /^Day 2/ }) }).locator("ol h3").count()) === 2, "the second day is empty");
    await p.getByRole("button", { name: "Choose the first day" }).click();
    ok((await p.getByLabel("Length").locator("option").count()) === 60, "PRO does not offer 60 days");
    await p.getByLabel("First day (optional)").fill("2027-05-01");
    await p.getByRole("button", { name: "Save changes" }).click();
    await saved(p);
    const waiting = p.waitForEvent("download");
    await p.getByRole("link", { name: "Download calendar file" }).click();
    const file = await waiting;
    ok(file.suggestedFilename() === "Grand tour.ics", file.suggestedFilename());
    const text = readFileSync(await file.path(), "utf8");
    ok(text.includes("SUMMARY:Eiffel Tower") && text.includes("DTSTART;VALUE=DATE:20270502"), "the calendar file misses stops");
    return p;
  },
  async "profile-photo"() {
    const p = await member("now-photo@example.com", "/account");
    const photo = p.locator('main img[src*="/avatars/"]');
    await p.setInputFiles('input[type="file"]', { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") });
    await see(p, "This file is not a photo we can open.");
    const picture = await p.evaluate(() => {
      const c = Object.assign(document.createElement("canvas"), { width: 900, height: 600 });
      const x = c.getContext("2d");
      x.fillStyle = "#e07a3f";
      x.fillRect(0, 0, 900, 600);
      x.fillStyle = "#1d3557";
      x.arc(450, 300, 200, 0, 7);
      x.fill();
      return c.toDataURL("image/jpeg").split(",")[1];
    });
    await p.setInputFiles('input[type="file"]', { name: "me.jpg", mimeType: "image/jpeg", buffer: Buffer.from(picture, "base64") });
    await photo.waitFor();
    ok((await photo.evaluate((i) => i.decode().then(() => i.naturalWidth))) === 256, "the photo was not made small");
    await p.reload();
    await photo.waitFor();
    ok(await p.locator('header img[src*="/avatars/"]').isVisible(), "the header does not show the photo");
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/photo.png` });
    await p.getByRole("button", { name: "Remove photo" }).click();
    await photo.waitFor({ state: "detached" });
    return p;
  },
  async "admin-limits"() {
    const p = await admin("/super-admin/pro");
    const form = p.locator("form", { hasText: "Days in one trip" });
    const change = async (days) => {
      await form.getByLabel("Days in one trip").fill(days);
      await form.getByRole("button", { name: "Save" }).click();
    };
    await change("61");
    await see(p, "Enter a number from 1 to 60.");
    await change("5");
    await see(p, "Saved.");
    const m = await member("now-days@example.com");
    await m.getByRole("button", { name: "New plan" }).click();
    ok((await m.getByLabel("Length").locator("option").count()) === 5, "the new limit does not reach members");
    await m.context().close();
    await p.reload();
    await change("7");
    await see(p, "Saved.");
    return p;
  },
  async "phone-pages"() {
    const p = await open({ viewport: { width: 375, height: 720 }, isMobile: true, hasTouch: true });
    await login(p, "Tester", "Tester009");
    await p.waitForURL("**/super-admin");
    await go(p, "/my-trips");
    await create(p, "plan", "Phone", 2);
    await p.waitForURL("**/my-trips/*");
    await add(p, "Eiffel Tower", 1);
    await add(p, "Colosseum", 2);
    await saved(p);
    await p.getByRole("button", { name: "Share", exact: true }).click();
    await p.getByLabel("Anyone with the link can see it").check();
    await p.locator("dialog button:not([disabled])", { hasText: "Copy link" }).waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/phone-share.png` });
    const shared = new URL(await p.getByLabel("Link", { exact: true }).inputValue()).pathname;
    const plan = new URL(p.url()).pathname;
    for (const path of [plan, `/ar${plan}`, shared, `/de${shared}`, "/my-trips", "/uz/my-trips", "/uz/login", "/uz/register", "/ar/register", "/account", "/uz/super-admin", "/super-admin/users", "/super-admin/pro", "/super-admin/places", "/super-admin/places/new", "/super-admin/ads", "/super-admin/log"]) {
      await go(p, path);
      await p.locator("h1").first().waitFor();
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(wide <= 0, `${path} is ${wide}px too wide`);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/phone${path.replaceAll("/", "-").replace(/-[0-9a-f-]{32,}/, "-id")}.png`, fullPage: true });
    }
    return p;
  },
};

const wanted = process.argv.slice(2);
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const start = Date.now();
  let page;
  try {
    page = await run();
    if (SHOTS && page) await page.screenshot({ path: `${SHOTS}/${name}.png` });
    console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.message.split("\n").slice(0, 6).join("\n      ")}`);
    const pages = browser.contexts().flatMap((c) => c.pages());
    if (SHOTS) for (const [i, q] of pages.entries()) await q.screenshot({ path: `${SHOTS}/FAIL-${name}-${i}.png` }).catch(() => {});
  }
  for (const c of browser.contexts()) await c.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
