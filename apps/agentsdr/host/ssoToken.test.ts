import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { MIN_SECRET_LENGTH, SSO_AUDIENCE, consumeTokenId, signSsoToken, verifySsoToken, mayLinkAccount, type SsoClaims } from "./overlay/src/lib/auth/ssoToken";

// bun test host/ssoToken.test.ts  (from apps/agentsdr)
const SECRET = "s".repeat(MIN_SECRET_LENGTH);
const NOW = 1_800_000_000_000;
const sec = (ms: number) => Math.floor(ms / 1000);
const claims = (over: Partial<SsoClaims> = {}): SsoClaims => ({
  v: 1, aud: SSO_AUDIENCE, iss: "remix", sub: "user_123", email: "ada@example.com", name: "Ada",
  iat: sec(NOW), exp: sec(NOW) + 60, jti: "0123456789abcdef0123456789abcdef", ...over,
});
const reason = (r: ReturnType<typeof verifySsoToken>) => (r.ok ? "ok" : r.reason);
const forge = (body: object, secret = SECRET) => {
  const b = Buffer.from(JSON.stringify(body)).toString("base64url");
  return `${b}.${createHmac("sha256", secret).update(b).digest("base64url")}`;
};

describe("verifySsoToken", () => {
  test("accepts a valid token and returns the claims", () => {
    const r = verifySsoToken(signSsoToken(claims(), SECRET), SECRET, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.claims.sub).toBe("user_123");
  });
  test("rejects a different secret", () => expect(reason(verifySsoToken(signSsoToken(claims(), SECRET), "x".repeat(40), NOW))).toBe("bad_signature"));
  test("rejects a tampered body (identity swap)", () => {
    const [, sig] = signSsoToken(claims(), SECRET).split(".");
    const evil = Buffer.from(JSON.stringify(claims({ email: "admin@example.com" }))).toString("base64url");
    expect(reason(verifySsoToken(`${evil}.${sig}`, SECRET, NOW))).toBe("bad_signature");
  });
  test("rejects an unsigned or malformed token", () => {
    for (const t of ["", "abc", "a.b.c", ".", `${Buffer.from("{}").toString("base64url")}.`]) expect(reason(verifySsoToken(t, SECRET, NOW))).not.toBe("ok");
  });
  test("rejects an expired token", () => expect(reason(verifySsoToken(signSsoToken(claims(), SECRET), SECRET, NOW + 61_000))).toBe("expired"));
  test("rejects a token from the future beyond clock skew", () => expect(reason(verifySsoToken(signSsoToken(claims({ iat: sec(NOW) + 60, exp: sec(NOW) + 100 }), SECRET), SECRET, NOW))).toBe("issued_in_future"));
  test("allows a few seconds of clock skew", () => expect(reason(verifySsoToken(signSsoToken(claims({ iat: sec(NOW) + 5, exp: sec(NOW) + 65 }), SECRET), SECRET, NOW))).toBe("ok"));
  test("rejects a lifetime over 120 s, even when correctly signed", () => expect(reason(verifySsoToken(signSsoToken(claims({ exp: sec(NOW) + 600 }), SECRET), SECRET, NOW))).toBe("lifetime_too_long"));
  test("rejects the wrong audience or version", () => {
    expect(reason(verifySsoToken(forge({ ...claims(), aud: "other" }), SECRET, NOW))).toBe("wrong_audience");
    expect(reason(verifySsoToken(forge({ ...claims(), v: 2 }), SECRET, NOW))).toBe("wrong_audience");
  });
  test("rejects a non-normalised or missing email", () => {
    expect(reason(verifySsoToken(signSsoToken(claims({ email: "Ada@Example.com" }), SECRET), SECRET, NOW))).toBe("bad_email");
    expect(reason(verifySsoToken(forge({ ...claims(), email: undefined }), SECRET, NOW))).toBe("bad_email");
  });
  test("rejects missing or short ids", () => {
    expect(reason(verifySsoToken(signSsoToken(claims({ jti: "short" }), SECRET), SECRET, NOW))).toBe("malformed");
    expect(reason(verifySsoToken(signSsoToken(claims({ sub: "" }), SECRET), SECRET, NOW))).toBe("malformed");
  });
  test("fails closed without a strong secret", () => {
    const t = signSsoToken(claims(), SECRET);
    for (const s of [undefined, "", "short"]) expect(reason(verifySsoToken(t, s, NOW))).toBe("secret_not_configured");
  });
});

describe("consumeTokenId", () => {
  test("a token id works once", () => {
    expect(consumeTokenId("replay-test-id-aaaaaaaaaaaa", sec(NOW) + 60, NOW)).toBe(true);
    expect(consumeTokenId("replay-test-id-aaaaaaaaaaaa", sec(NOW) + 60, NOW)).toBe(false);
  });
  test("expired ids are forgotten", () => {
    expect(consumeTokenId("replay-test-id-bbbbbbbbbbbb", sec(NOW) + 60, NOW)).toBe(true);
    expect(consumeTokenId("another-id-cccccccccccccccc", sec(NOW) + 60, NOW + 120_000)).toBe(true);
    expect(consumeTokenId("replay-test-id-bbbbbbbbbbbb", sec(NOW) + 60, NOW + 120_000)).toBe(true);
  });
});

describe("linking a second SmartVideo account by verified email", () => {
  test("the other site's account joins the workspace", () => {
    expect(mayLinkAccount(["higgs"], "remix")).toBe(true);
    expect(mayLinkAccount(["remix"], "higgs")).toBe(true);
  });
  test("links made before the site was recorded do not block", () => {
    expect(mayLinkAccount([null], "remix")).toBe(true);
  });
  test("a second account from the same site is still refused", () => {
    expect(mayLinkAccount(["higgs", "remix"], "remix")).toBe(false);
  });
});
