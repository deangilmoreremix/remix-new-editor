import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The single sign-on token SmartVideo hands to SmartAgentSDR. Host layer, not upstream (see host/README.md).
 *
 * A SmartVideo server (Clerk-verified, entitled, verified email) signs the claims with the shared secret
 * SMARTAGENTSDR_SSO_SECRET; the pod verifies the signature here, so it never trusts a browser-supplied identity.
 * Short-lived (60 s from the issuers, never more than 120 s here) and single-use.
 *
 *   token = base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, base64url(JSON claims)))
 */
export const SSO_AUDIENCE = "smartagentsdr";
const MAX_LIFETIME_S = 120;
const SKEW_S = 10;
export const MIN_SECRET_LENGTH = 32;

export type SsoClaims = {
  v: 1;
  aud: typeof SSO_AUDIENCE;
  /** Which SmartVideo app issued it, for logs. */
  iss: string;
  /** The Clerk user id. */
  sub: string;
  /** The Clerk user's primary email, already verified by Clerk. */
  email: string;
  name: string;
  iat: number;
  exp: number;
  jti: string;
};

export type SsoResult = { ok: true; claims: SsoClaims } | { ok: false; reason: string };

const b64u = (b: Buffer) => b.toString("base64url");
const sign = (body: string, secret: string) => b64u(createHmac("sha256", secret).update(body).digest());

export function signSsoToken(claims: SsoClaims, secret: string): string {
  const body = b64u(Buffer.from(JSON.stringify(claims)));
  return `${body}.${sign(body, secret)}`;
}

const isStr = (v: unknown, min: number, max: number): v is string => typeof v === "string" && v.length >= min && v.length <= max;

export function verifySsoToken(token: string, secret: string | undefined, nowMs: number = Date.now()): SsoResult {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return { ok: false, reason: "secret_not_configured" };
  const parts = String(token ?? "").split(".");
  if (parts.length !== 2 || parts[0].length > 4096) return { ok: false, reason: "malformed" };
  const [body, sig] = parts;
  const want = sign(body, secret);
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return { ok: false, reason: "bad_signature" };
  let c: Partial<SsoClaims>;
  try {
    c = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!c || c.v !== 1 || c.aud !== SSO_AUDIENCE) return { ok: false, reason: "wrong_audience" };
  if (!isStr(c.iss, 1, 40) || !isStr(c.sub, 1, 128) || !isStr(c.name, 0, 200) || !isStr(c.jti, 16, 64)) return { ok: false, reason: "malformed" };
  if (!isStr(c.email, 3, 254) || !c.email.includes("@") || c.email !== c.email.toLowerCase()) return { ok: false, reason: "bad_email" };
  const now = Math.floor(nowMs / 1000);
  if (typeof c.iat !== "number" || typeof c.exp !== "number") return { ok: false, reason: "malformed" };
  if (c.iat > now + SKEW_S) return { ok: false, reason: "issued_in_future" };
  if (c.exp <= now) return { ok: false, reason: "expired" };
  if (c.exp - c.iat > MAX_LIFETIME_S) return { ok: false, reason: "lifetime_too_long" };
  return { ok: true, claims: c as SsoClaims };
}

/**
 * Single use: false if this token id was already exchanged. Held in memory, which is enough because the pod is a single
 * instance (its scheduled jobs require that) and a token lives under two minutes.
 */
const used = new Map<string, number>();
export function consumeTokenId(jti: string, expSeconds: number, nowMs: number = Date.now()): boolean {
  for (const [id, exp] of used) if (exp * 1000 < nowMs) used.delete(id);
  if (used.has(jti)) return false;
  used.set(jti, expSeconds);
  return true;
}

/**
 * go.smartvid.app and smartvid.app have separate Clerk instances, so one customer arrives with two account ids and one
 * verified email: both open the same workspace. A second account from the same site is refused. `linkedIssuers` holds the
 * `iss` of each account already linked to the user (null for links made before it was recorded).
 */
export function mayLinkAccount(linkedIssuers: (string | null)[], issuer: string): boolean {
  return !linkedIssuers.includes(issuer);
}
