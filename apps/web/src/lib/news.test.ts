import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import uz from "../../messages/uz.json";
import { NEWS_TYPES, newsLink, newsText } from "./news";

const t = createTranslator({ locale: "en", messages: en, namespace: "news" });

describe("notifications", () => {
  it("names the place in the reader's language", () => {
    const n = { type: "review_hidden", payload: { place: "Q5788", names: { en: "Petra", uz: "Petra shahri" } } };
    expect(newsText(t, n, "en")).toBe("A moderator has hidden your review of Petra. Only you can see it now.");
    expect(newsText(createTranslator({ locale: "uz", messages: uz as unknown as typeof en, namespace: "news" }), n, "uz")).toContain("Petra shahri");
    expect(newsLink(n)).toEqual({ href: "/explore?place=Q5788", label: "place" });
  });
  it("shows the day PRO ends", () => expect(newsText(t, { type: "pro_ends", payload: { until: "2027-01-05T10:00:00+00:00" } }, "en")).toBe("Your PRO ends on January 5, 2027."));
  it("has words for every type and leaves out unknown ones", () => {
    for (const type of NEWS_TYPES) expect(newsText(t, { type, payload: { name: "x", until: "2027-01-05T10:00:00Z" } }, "en"), type).toBeTruthy();
    expect(newsText(t, { type: "from_the_future", payload: {} }, "en")).toBeNull();
    expect(Object.keys(en.news.types)).toEqual([...NEWS_TYPES]);
  });
});
