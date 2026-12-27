import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import { authError, isEmail, localePrefix, loginEmail, safeNext } from "./auth";
import { mergeCatalogue, toImport, type CatalogueRow, type RawPlace } from "./catalogue";

describe("safeNext", () => {
  it.each(["/account", "/uz/super-admin?tab=1", "/"])("allows %s", (p) => expect(safeNext(p)).toBe(p));
  it.each([null, "", "https://evil.example", "//evil.example", "/\\evil.example", "/a\\b", "javascript:alert(1)", "/a\nb"])("refuses %j", (p) => expect(safeNext(p)).toBeNull());
});

it("finds the language of a path", () => {
  expect(localePrefix("/uz/account")).toBe("/uz");
  expect(localePrefix("/uzbek")).toBe("");
});

it("turns a username into the address the database uses", () => {
  expect(loginEmail(" Umar ")).toBe("umar@users.worldlens.invalid");
  expect(loginEmail("Name@Example.com")).toBe("name@example.com");
});

it("checks email addresses", () => {
  expect(["a@b.co", " a.b@c.d.uz "].every(isEmail)).toBe(true);
  expect(["a", "a@b", "a@b.", "a b@c.d", "@c.d"].some(isEmail)).toBe(false);
});

describe("authError", () => {
  it.each([
    [{ code: "invalid_credentials", status: 400 }, "credentials"],
    [{ code: "email_not_confirmed" }, "notConfirmed"],
    [{ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" }, "network"],
    [{ status: 429 }, "tooMany"],
    [{ status: 500, message: "Error sending confirmation email" }, "mailer"],
    [{ code: "something_new" }, "unknown"],
  ])("%j is %s", (error, key) => expect(authError(error)).toBe(key));
  it("only names messages that exist", () => {
    for (const code of ["invalid_credentials", "email_exists", "weak_password", "same_password", "over_email_send_rate_limit", "email_address_invalid", "email_address_not_authorized", "signup_disabled", "user_banned", "session_expired"])
      expect(en.account.errors).toHaveProperty(authError({ code }));
  });
});

describe("mergeCatalogue", () => {
  const start = [{ id: "Q1", views: 9, names: { en: "One" } }, { id: "Q2", views: 5, names: { en: "Two" } }] as unknown as RawPlace[];
  const row = (over: Partial<CatalogueRow>): CatalogueRow => ({
    wikidata_id: null, slug: "zaamin", category_id: "nature", country_id: "UZ", names: { en: "Zaamin" }, descriptions: {}, wiki: {}, latitude: 39.6, longitude: 68.4,
    is_unesco: false, is_featured: true, popularity: 0, trend: 0, has_panorama: false, rating_avg: 0, rating_count: 0,
    destination_images: [{ url: "https://x/b.jpg", width: 4, height: 3, author: "A", license: "CC0", source_url: "", sort_order: 1 }, { url: "https://x/a.jpg", width: 4, height: 3, author: "A", license: "CC0", source_url: "", sort_order: 0 }],
    ...over,
  });
  const ids = (rows: CatalogueRow[] | null) => mergeCatalogue(start, rows).map((p) => p.id);
  it("shows the starting places while the database is missing or empty", () => {
    expect(ids(null)).toEqual(["Q1", "Q2"]);
    expect(ids([])).toEqual(["Q1", "Q2"]);
  });
  it("adds a new place next to the starting ones", () => {
    expect(ids([row({})])).toEqual(["Q1", "Q2", "zaamin"]);
    expect(mergeCatalogue(start, [row({})])[2]).toMatchObject({ featured: true, img: { src: "https://x/a.jpg" } });
  });
  it("follows the database alone once the starting places are in it", () => expect(ids([row({ wikidata_id: "Q2", slug: "two" }), row({})])).toEqual(["Q2", "zaamin"]));
  it("leaves out places without a photo", () => expect(ids([row({ wikidata_id: "Q2", slug: "two", destination_images: [] })])).toEqual([]));
  it("keeps the data intact on the way into the database", () => {
    const place = { id: "Q1", category: "nature", country: "UZ", names: { en: "One" }, wiki: {}, lat: 1, lng: 2, unesco: true, views: 3, trend: -4, pano: true, img: { src: "s", w: 1, h: 2, by: "b", license: "l", page: "p" } } as RawPlace;
    const { image, ...rest } = toImport(place);
    const back = row({ ...rest, slug: "one", descriptions: {}, is_featured: false, destination_images: [{ ...image, sort_order: 0 }] });
    expect(mergeCatalogue([place], [back])).toEqual([{ ...place, about: {} }]);
  });
});
