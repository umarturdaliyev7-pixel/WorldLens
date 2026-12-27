// The finished app on an Android device that adb can see: install, open, use, and look for crashes. GitHub runs it on virtual phones (.github/workflows/android.yml).
//   node e2e/android.mjs WorldLens.apk results 720x1440 320
// It only reads from the live project: nothing is registered, saved or changed.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const [, , APK, OUT = "results", SIZE, DENSITY] = process.argv;
const ID = "app.worldlens.mobile";
mkdirSync(OUT, { recursive: true });

const adb = (...args) => execFileSync("adb", args, { maxBuffer: 1 << 28, timeout: 240000, stdio: ["ignore", "pipe", "pipe"] });
const sh = (command) => adb("shell", command).toString().trim();
const quiet = (fn, other = "") => { try { return fn(); } catch { return other; } };
const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));
const t0 = Date.now();
const report = { android: sh("getprop ro.build.version.release"), api: Number(sh("getprop ro.build.version.sdk")), processors: sh("getprop ro.product.cpu.abilist"), screen: SIZE, density: DENSITY, steps: [], notes: [] };
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4) + "s", ...a);

const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** Everything on the screen that has a text or a name */
const look = () => {
  const xml = quiet(() => {
    sh("uiautomator dump /sdcard/ui.xml");
    return adb("exec-out", "cat", "/sdcard/ui.xml").toString();
  });
  return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
    const get = (name) => decode(node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "");
    const [x1, y1, x2, y2] = (get("bounds").match(/-?\d+/g) ?? [0, 0, 0, 0]).map(Number);
    return { text: get("text"), name: get("content-desc"), type: get("class"), app: get("package"), x: (x1 + x2) / 2, y: (y1 + y2) / 2, height: y2 - y1 };
  });
};
const fits = (n, what) => (what instanceof RegExp ? what.test(n.text) || what.test(n.name) : n.text === what || n.name === what);
/** Windows of the system that lie over the app, on slow virtual phones mostly */
const clear = (nodes) => {
  const note = nodes.find((n) => /isn.t responding|keeps stopping|has stopped|App Compatibility|built for an older version/i.test(n.text));
  if (!note) return false;
  report.notes.push(note.text);
  log("window of the system:", note.text);
  const answer = nodes.find((n) => /^(Wait|Close app|OK|Got it|Don.t show again)$/i.test(n.text));
  if (answer) sh(`input tap ${answer.x} ${answer.y}`);
  else sh("input keyevent 4");
  return true;
};
const find = async (what, seconds = 40, type) => {
  const end = Date.now() + seconds * 1000;
  let nodes = [];
  do {
    nodes = look();
    if (clear(nodes)) continue;
    const hit = nodes.find((n) => n.height > 0 && fits(n, what) && (!type || n.type.endsWith(type)));
    if (hit) return hit;
    await wait(1);
  } while (Date.now() < end);
  throw new Error(`${what} is not on the screen. There is: ${nodes.map((n) => n.text || n.name).filter(Boolean).join(" | ").slice(0, 500)}`);
};
const tap = async (what, seconds, type) => {
  const n = await find(what, seconds, type);
  sh(`input tap ${Math.round(n.x)} ${Math.round(n.y)}`);
};
const type = (text) => sh(`input text '${text.replace(/ /g, "%s")}'`);
const picture = (name) => writeFileSync(`${OUT}/${name}.png`, adb("exec-out", "screencap", "-p"));
/** How many different colours the middle of the screen has: an empty map has very few */
const colours = () => {
  const raw = adb("exec-out", "screencap"), w = raw.readUInt32LE(0), h = raw.readUInt32LE(4), from = raw.length - w * h * 4, seen = new Set();
  for (let y = Math.round(h * 0.18); y < h * 0.5; y += 4) for (let x = Math.round(w * 0.1); x < w * 0.9; x += 4) { const i = from + (y * w + x) * 4; seen.add(((raw[i] >> 3) << 10) | ((raw[i + 1] >> 3) << 5) | (raw[i + 2] >> 3)); }
  return seen.size;
};
const running = () => Boolean(quiet(() => sh(`pidof ${ID}`)));
const rich = async (least, seconds, what) => {
  let n = 0;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(2)) if ((n = colours()) >= least) return n;
  throw new Error(`${what}: only ${n} colours on the screen`);
};

const step = async (name, run) => {
  const start = Date.now();
  let error = null, detail;
  try {
    detail = await run();
    if (look().some((n) => fits(n, "Something went wrong"))) throw new Error("The error page is shown");
    if (!running()) throw new Error("The app closed");
  } catch (e) {
    error = e.message.slice(0, 900);
  }
  quiet(() => picture(name));
  report.steps.push({ name, ok: !error, seconds: Math.round((Date.now() - start) / 1000), detail, error });
  log(error ? "FAILED" : "ok", name, detail ?? "", error ?? "");
  // Shown on the page of the run, long before all phones are done
  if (error && process.env.GITHUB_ACTIONS) console.log(`::error title=Android ${report.android}, ${name}::${error.replace(/\s+/g, " ")}`);
  if (error && !running()) quiet(() => sh(`am start -n ${ID}/.MainActivity`));
  return !error;
};
const page = (path) => sh(`am start -W -a android.intent.action.VIEW -d "worldlens://${path}" ${ID}`);

if (SIZE) sh(`wm size ${SIZE}`);
if (DENSITY) sh(`wm density ${DENSITY}`);
quiet(() => sh("logcat -c"));
await step("1-install", async () => {
  const answer = adb("install", "-r", APK).toString();
  if (!/Success/.test(answer)) throw new Error(answer);
  sh(`am start -W -n ${ID}/.MainActivity`);
});
const opened = await step("2-globe", async () => {
  await find("Search the world", 120);
  return `${await rich(150, 90, "The globe is empty")} colours`;
});
// Without the first page everything else would only wait for its time to run out.
if (!opened && !running()) finish();
await step("3-turn", async () => {
  const [w, h] = (SIZE ?? "1080x1920").split("x").map(Number);
  for (let i = 0; i < 3; i++) sh(`input swipe ${Math.round(w * 0.75)} ${Math.round(h * 0.35)} ${Math.round(w * 0.25)} ${Math.round(h * 0.4)} 250`);
  await wait(4);
  return `${await rich(100, 40, "The turned globe is empty")} colours`;
});
await step("3-speed", async () => {
  const [w, h] = (SIZE ?? "1080x1920").split("x").map(Number);
  sh(`dumpsys gfxinfo ${ID} reset`);
  const start = Date.now();
  for (let i = 0; i < 6; i++) sh(`input swipe ${Math.round(w * (i % 2 ? 0.25 : 0.75))} ${Math.round(h * 0.4)} ${Math.round(w * (i % 2 ? 0.75 : 0.25))} ${Math.round(h * 0.4)} 900`);
  const seconds = (Date.now() - start) / 1000;
  const frames = Number(sh(`dumpsys gfxinfo ${ID}`).match(/Total frames rendered: (\d+)/)?.[1] ?? 0);
  if (!frames) throw new Error("The globe did not move");
  return `${Math.round(frames / seconds)} frames a second (a virtual phone draws without a graphics chip)`;
});
await step("4-place", async () => {
  await tap("Search the world");
  type("Registan");
  await tap("Registan", 40, "TextView"); // the field itself is an EditText
  await find("I’ve been here", 60);
  await wait(6);
  return `${await rich(100, 90, "The map of the place is empty")} colours`;
});
await step("5-panorama", async () => {
  await tap("360° view");
  await wait(8);
  return `${await rich(150, 90, "The panorama is empty")} colours`;
});
sh("input keyevent 4");
await wait(2);
await step("6-back", async () => {
  await find("I’ve been here", 30);
  sh("input keyevent 4");
  await wait(2);
  if (look().some((n) => fits(n, "I’ve been here"))) throw new Error("The back button did not close the place");
});
await step("7-places", async () => {
  await tap("Destinations");
  await wait(8);
  return `${await rich(150, 40, "The photos of the places are missing")} colours`;
});
await step("8-trips", async () => {
  await tap(/^(My trips|Trips)/);
  await find(/Places I.ve been/, 40);
});
await step("9-assistant", async () => {
  await tap("Assistant");
  await wait(4);
});
await step("10-login", async () => {
  page("login");
  await tap("Email or username");
  type("nobody-here");
  await tap("Password", 20, "EditText");
  type("not-a-password-1");
  sh("input keyevent 66");
  // This answer comes from the accounts of the live project
  await find(/does not match/, 60);
});
sh("input keyevent 4");
for (const name of ["settings", "pro", "about", "register"])
  await step(`11-${name}`, async () => {
    page(name);
    await wait(4);
  });
await step("12-sideways", async () => {
  page("");
  sh("settings put system accelerometer_rotation 0");
  sh("settings put system user_rotation 1");
  await wait(6);
  picture("12-sideways-screen");
  sh("settings put system user_rotation 0");
  await wait(3);
  await find("Search the world", 40);
});
// Android takes the drawing away from an app that is left, and gives it a new one afterwards.
await step("12-left", async () => {
  sh("input keyevent 3");
  await wait(6);
  sh(`am start -W -n ${ID}/.MainActivity`);
  await find("Search the world", 40);
  return `${await rich(150, 60, "The globe is empty after coming back")} colours`;
});
// Someone who types the moment the app is there must get an answer, also while the globe still loads.
await step("13-at-once", async () => {
  sh(`am force-stop ${ID}`);
  sh(`am start -W -n ${ID}/.MainActivity`);
  await tap("Search the world", 90);
  const start = Date.now();
  type("Samarkand");
  await tap("Samarkand", 30, "TextView");
  const answer = ((Date.now() - start) / 1000).toFixed(1);
  await find("Show more details", 30); // the panel with the place is open
  return `the answer took ${answer} s`;
});
await step("13-again", async () => {
  sh(`am force-stop ${ID}`);
  const start = sh(`am start -W -n ${ID}/.MainActivity`).match(/TotalTime: (\d+)/)?.[1];
  await find("Search the world", 90);
  return `${start} ms, memory ${Math.round(Number(quiet(() => sh(`dumpsys meminfo ${ID}`)).match(/TOTAL(?: PSS)?:?\s+(\d+)/)?.[1] ?? 0) / 1024)} MB`;
});
// The whole way once more in Uzbek, as most of the first users have it
await step("14-uzbek", async () => {
  page("settings");
  await tap("Language", 40);
  await tap(/^O.zbek/, 20);
  await wait(2);
  sh(`am force-stop ${ID}`);
  sh(`am start -W -n ${ID}/.MainActivity`);
  await tap("Dunyo bo‘ylab qidirish", 90);
  type("Registon");
  await tap(/^Registon/, 30, "TextView");
  await find("Men bu yerda bo‘lganman", 60);
  await wait(4);
  picture("14-uzbek-place");
  sh("input keyevent 4");
  // A city by its Uzbek name, in the search of the map and on the page of the places
  await tap("Dunyo bo‘ylab qidirish", 30);
  type("Samarqand");
  await tap("Samarqand", 30, "TextView");
  await find("Ko‘proq ma’lumot ko‘rsatish", 30);
  sh("input keyevent 4");
  await tap("Manzillar", 30);
  await tap("Nomi, shahri yoki davlati", 30, "EditText");
  type("Samarqand");
  sh("input keyevent 4"); // the keyboard
  await find(/^Registon/, 30);
  picture("14-uzbek-places");
  for (const name of ["Manzillar", /^(Sayohatlar|Mening sayohatlarim)/, "Yordamchi", /^Akkaunt/, "Globus"]) {
    await tap(name, 30);
    await wait(2);
    if (!running()) throw new Error(`The app closed on ${name}`);
  }
  await find("Dunyo bo‘ylab qidirish", 30);
});
finish();

function finish() {
  const crashes = quiet(() => adb("logcat", "-b", "crash", "-d").toString()).trim();
  const lines = quiet(() => adb("logcat", "-d", "-v", "time").toString()).split("\n");
  // From the first line of the last one: it names the reason
  report.crash = crashes.includes(ID) ? crashes.slice(Math.max(crashes.lastIndexOf("FATAL EXCEPTION"), crashes.lastIndexOf("*** ***"), 0)).slice(0, 6000) : null;
  report.messages = [...new Set(lines.filter((l) => /[EWF]\/(ReactNativeJS|AndroidRuntime|unknown:ReactNative|EXGL)|CertPath|SSLHandshake/.test(l)).map((l) => l.replace(/^\S+ \S+ /, "").slice(0, 400)))].slice(0, 60);
  if (report.crash && process.env.GITHUB_ACTIONS) console.log(`::error title=Android ${report.android}, crash::${report.crash.slice(0, 1500).replace(/\n/g, "%0A")}`);
  report.ok = !report.crash && report.steps.every((s) => s.ok);
  writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
  log(report.ok ? "ALL GOOD" : "PROBLEMS", report.crash ? "\n" + report.crash.slice(0, 1500) : "");
  process.exit(report.ok ? 0 : 1);
}
