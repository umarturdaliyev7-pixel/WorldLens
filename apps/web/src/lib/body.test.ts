import { expect, it } from "vitest";
import { readJson, readText } from "./body";

const post = (body: BodyInit, headers?: HeadersInit) => new Request("http://localhost/", { method: "POST", body, headers });

it("reads a body up to the limit and nothing beyond it", async () => {
  expect(await readText(post("Toshkent"), 8)).toBe("Toshkent");
  expect(await readText(post("Toshkent!"), 8)).toBeNull();
  expect(await readJson(post('{"a":"ў"}'), 100)).toEqual({ a: "ў" });
  expect(await readJson(post("{"), 100)).toBeNull();
  expect(await readJson(new Request("http://localhost/", { method: "POST" }), 100)).toBeNull();
});

it("stops an endless body that does not say how long it is", async () => {
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({ pull: (c) => (sent++, c.enqueue(new Uint8Array(1000))) });
  const request = new Request("http://localhost/", { method: "POST", body: endless, duplex: "half" } as RequestInit);
  expect(await readText(request, 5000)).toBeNull();
  expect(sent).toBeLessThan(10);
});
