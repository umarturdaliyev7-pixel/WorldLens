import "expo-sqlite/localStorage/install";
import { shouldPolyfill } from "@formatjs/intl-pluralrules/should-polyfill.js";

/** What the JavaScript engine of the phone (Hermes) may lack. Everything is only filled in when it is missing. */

// "1 day, 2 days, 5 дней" in nine languages
if (shouldPolyfill()) {
  /* eslint-disable @typescript-eslint/no-require-imports */
  require("@formatjs/intl-pluralrules/polyfill-force.js");
  require("@formatjs/intl-pluralrules/locale-data/en.js");
  require("@formatjs/intl-pluralrules/locale-data/uz.js");
  require("@formatjs/intl-pluralrules/locale-data/ru.js");
  require("@formatjs/intl-pluralrules/locale-data/es.js");
  require("@formatjs/intl-pluralrules/locale-data/fr.js");
  require("@formatjs/intl-pluralrules/locale-data/de.js");
  require("@formatjs/intl-pluralrules/locale-data/ar.js");
  require("@formatjs/intl-pluralrules/locale-data/zh.js");
  require("@formatjs/intl-pluralrules/locale-data/ja.js");
}

function fill<T extends object>(target: T, name: string, value: unknown) {
  if (!(name in target)) Object.defineProperty(target, name, { value, configurable: true, writable: true });
}

fill(Array.prototype, "toSpliced", function (this: unknown[], ...args: [number, number]) {
  const copy = [...this];
  copy.splice(...args);
  return copy;
});
fill(Array.prototype, "with", function (this: unknown[], index: number, value: unknown) {
  const copy = [...this];
  copy[index < 0 ? copy.length + index : index] = value;
  return copy;
});

const timeUp = () => Object.assign(new Error("The time is up"), { name: "TimeoutError" });
fill(AbortSignal, "timeout", (ms: number) => {
  const c = new AbortController();
  setTimeout(() => c.abort(timeUp()), ms);
  return c.signal;
});
fill(AbortSignal, "any", (signals: AbortSignal[]) => {
  const c = new AbortController();
  for (const s of signals) {
    if (s.aborted) c.abort(s.reason);
    else s.addEventListener("abort", () => c.abort(s.reason), { once: true });
  }
  return c.signal;
});
fill(AbortSignal.prototype, "throwIfAborted", function (this: AbortSignal) {
  if (this.aborted) throw this.reason ?? Object.assign(new Error("Aborted"), { name: "AbortError" });
});
