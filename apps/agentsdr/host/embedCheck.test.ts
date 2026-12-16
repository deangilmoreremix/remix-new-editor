import { describe, expect, test } from "bun:test";
import { startedByEmbeddingSite } from "./overlay/src/lib/auth/embedCheck";

// bun test host/embedCheck.test.ts  (from apps/agentsdr)
const ORIGINS = ["https://smartvid.app", "https://go.smartvid.app"];
const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });
const ok = (o: Record<string, string>) => startedByEmbeddingSite(h(o), ORIGINS);

describe("with the browser's labels", () => {
  test("a same-site iframe is accepted", () => expect(ok({ "sec-fetch-dest": "iframe", "sec-fetch-site": "same-site" })).toBe(true));
  test("a same-origin iframe is accepted", () => expect(ok({ "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" })).toBe(true));
  test("an iframe on another site is refused, even with a SmartVideo Referer", () =>
    expect(ok({ "sec-fetch-dest": "iframe", "sec-fetch-site": "cross-site", referer: "https://smartvid.app/" })).toBe(false));
  test("a top-level page load (a link in an email) is refused, even with a SmartVideo Referer", () => {
    expect(ok({ "sec-fetch-dest": "document", "sec-fetch-site": "none" })).toBe(false);
    expect(ok({ "sec-fetch-dest": "document", "sec-fetch-site": "same-site", referer: "https://smartvid.app/" })).toBe(false);
  });
  test("an image, script or fetch request is refused", () => {
    for (const dest of ["image", "script", "empty", "frame", "embed", "object"]) expect(ok({ "sec-fetch-dest": dest, "sec-fetch-site": "same-site" })).toBe(false);
  });
});

describe("when a proxy dropped the labels", () => {
  test("a Referer from a SmartVideo origin is accepted", () => {
    expect(ok({ referer: "https://smartvid.app/" })).toBe(true);
    expect(ok({ referer: "https://go.smartvid.app/studio/agentsdr?x=1" })).toBe(true);
  });
  test("no Referer is refused (an email link, a bookmark, a script)", () => expect(ok({})).toBe(false));
  test("a Referer from another site, a look-alike or garbage is refused", () => {
    for (const referer of ["https://evil.test/", "https://smartvid.app.evil.test/", "http://smartvid.app/", "https://notsmartvid.app/", "smartvid.app", "javascript:alert(1)", ""]) {
      expect(ok({ referer }), referer).toBe(false);
    }
  });
  test("only some labels present: they must still pass, and the Referer must be SmartVideo's", () => {
    expect(ok({ "sec-fetch-dest": "iframe", referer: "https://smartvid.app/" })).toBe(true);
    expect(ok({ "sec-fetch-site": "same-site", referer: "https://smartvid.app/" })).toBe(true);
    expect(ok({ "sec-fetch-dest": "iframe", referer: "https://evil.test/" })).toBe(false);
    expect(ok({ "sec-fetch-site": "cross-site", referer: "https://smartvid.app/" })).toBe(false);
    expect(ok({ "sec-fetch-dest": "iframe" })).toBe(false);
  });
});

test("no headers object at all is refused", () => expect(startedByEmbeddingSite(undefined, ORIGINS)).toBe(false));
test("before the build fills in the origins, nothing matches (fail closed)", () => {
  expect(startedByEmbeddingSite(h({ referer: "https://smartvid.app/" }))).toBe(false);
});
