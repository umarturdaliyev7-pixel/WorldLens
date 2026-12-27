import { expect, it, vi } from "vitest";

vi.mock("./i18n", () => ({ useLocale: () => "en", useTranslations: () => (k: string) => k }));
const { makeFormat } = await import("./format");
const LOCALES = ["en", "uz", "ru", "es", "fr", "de", "ar", "zh", "ja"];
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

it("writes distances, areas and times", () => {
  const en = makeFormat("en");
  expect(plain(en.distance(0.85))).toBe("850 m");
  expect(plain(en.distance(4.26))).toBe("4.3 km");
  expect(plain(en.distance(1240))).toBe("1,240 km");
  expect(plain(en.duration(200))).toBe("3 hr 20 min");
  expect(plain(en.duration(0))).toBe("0 min");
});
it("has every unit in every language", () => {
  for (const locale of LOCALES) {
    const f = makeFormat(locale);
    for (const text of [f.distance(0.5), f.distance(12), f.area(448978), f.duration(61)]) {
      expect(text, locale).toMatch(/\p{N}/u);
      expect(text, locale).not.toMatch(/#|undefined/);
    }
    expect(f.language("uzb"), locale).toBeTruthy();
    expect(f.currency("USD"), locale).not.toBe("USD");
  }
});
it("writes a range of dates once when it is one day", () => {
  const f = makeFormat("en");
  const day = new Date(Date.UTC(2027, 3, 2));
  expect(f.range(day, day)).toBe("April 2, 2027");
  expect(plain(f.range(day, new Date(Date.UTC(2027, 3, 4))))).toMatch(/April 2.*4, 2027/);
});
