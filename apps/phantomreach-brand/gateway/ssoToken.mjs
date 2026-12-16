// The Phantom Reach single sign-on token, one implementation for both sides: the SmartVideo servers sign it (netlify/functions/phantomreach-session.mjs
// in remix-new-editor, app/api/phantomreach/session/route.ts in OpenHiggsBolt) and the gateway in the pod verifies it (gateway.mjs).
// Same format as SmartAgentSDR's token: base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, base64url(JSON claims))).
// Only Node built-ins, so a Netlify function can import this file as it is.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SSO_AUDIENCE = 'phantomreach';
export const MIN_SECRET_LENGTH = 32;
export const TOKEN_TTL_SECONDS = 60;
const MAX_LIFETIME_SECONDS = 120; // a token claiming to live longer than this is refused, whatever its signature
const CLOCK_SKEW_SECONDS = 30;

const mac = (secret, body) => createHmac('sha256', secret).update(body).digest('base64url');

function sameMac(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function signToken(claims, secret) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error('PHANTOMREACH_SSO_SECRET is missing or too short');
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${mac(secret, body)}`;
}

function open(token, secret) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  const [body, sig, extra] = String(token || '').split('.');
  if (!body || !sig || extra !== undefined || !sameMac(sig, mac(secret, body))) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
}

/** The claims of a genuine, unexpired token minted for Phantom Reach, or null. Single use is the caller's job (it needs `jti`). */
export function verifyToken(token, secret, now = Date.now()) {
  const c = open(token, secret);
  const t = Math.floor(now / 1000);
  if (!c || c.v !== 1 || c.aud !== SSO_AUDIENCE || typeof c.sub !== 'string' || !c.sub || typeof c.jti !== 'string' || !c.jti) return null;
  if (!Number.isFinite(c.iat) || !Number.isFinite(c.exp) || c.exp <= t || c.iat > t + CLOCK_SKEW_SECONDS || c.exp - c.iat > MAX_LIFETIME_SECONDS) return null;
  return c;
}

// The cookie the gateway sets after a token is accepted. Signed with a key derived from the same secret, so it can never be used as a token.
const sessionKey = (secret) => createHmac('sha256', secret).update('phantomreach-session').digest('hex');
export function signSession({ sub, exp }, secret) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error('PHANTOMREACH_SSO_SECRET is missing or too short');
  return signToken({ sub, exp }, sessionKey(secret));
}
export function verifySession(value, secret, now = Date.now()) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  const c = open(value, sessionKey(secret));
  return c && typeof c.sub === 'string' && c.sub && Number.isFinite(c.exp) && c.exp > Math.floor(now / 1000) ? c : null;
}

// A person's own OpenAI key, pushed to the pod by their SmartVideo site's server (never by the browser) so the free audit can write its summary
// with it. Signed with a key derived from the same secret, so it is not a sign-in token and a sign-in token is not a key push. `key: null` clears it.
export const KEY_AUDIENCE = 'phantomreach-key';
const pushKey = (secret) => createHmac('sha256', secret).update('phantomreach-key-push').digest('hex');

export function signKeyPush({ sub, key = null, iat, exp, jti }, secret) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error('PHANTOMREACH_SSO_SECRET is missing or too short');
  return signToken({ v: 1, aud: KEY_AUDIENCE, sub, key, iat, exp, jti }, pushKey(secret));
}

/** The claims of a genuine, unexpired key push, or null. */
export function verifyKeyPush(text, secret, now = Date.now()) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  const c = open(text, pushKey(secret));
  const t = Math.floor(now / 1000);
  if (!c || c.v !== 1 || c.aud !== KEY_AUDIENCE || typeof c.sub !== 'string' || !c.sub || typeof c.jti !== 'string' || !c.jti) return null;
  if (!(c.key === null || typeof c.key === 'string')) return null;
  if (!Number.isFinite(c.iat) || !Number.isFinite(c.exp) || c.exp <= t || c.iat > t + CLOCK_SKEW_SECONDS || c.exp - c.iat > MAX_LIFETIME_SECONDS) return null;
  return c;
}

/** What an OpenAI API key looks like (sk-… or sk-proj-…). Anything else is refused before it is sent or stored. */
export const OPENAI_KEY_SHAPE = /^sk-[A-Za-z0-9_-]{20,200}$/;
