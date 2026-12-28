// Sign-in tokens and sessions for the hosted SmartCut gate. The host site's server signs a short token and the gate verifies it, then the gate
// sets its own session cookie. Same format as netlify/functions/_shared/ssoToken.mjs: base64url(JSON claims) + "." + base64url(HMAC-SHA256).
// Every token and session names its audience, the origin of the one editor it is for, so that sites may share the secret and still not
// open each other's editors. Only Node built-ins, so a Netlify function can import this file as it is.
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const MIN_SECRET_LENGTH = 32;
const TOKEN_TTL_SECONDS = 60;
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const CLOCK_SKEW_SECONDS = 30;

const usable = (secret) => typeof secret === 'string' && secret.length >= MIN_SECRET_LENGTH;
const mac = (key, body) => createHmac('sha256', key).update(body).digest('base64url');
// Sessions are signed with a key derived from the secret, so a session is never accepted as a token, nor the reverse.
const sessionKey = (secret) => createHmac('sha256', secret).update('smartcut-session').digest('hex');

function seal(claims, secret, key) {
  if (!usable(secret)) throw new Error('SMARTCUT_SSO_SECRET is missing or too short');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('A user id is required');
  if (typeof claims.aud !== 'string' || !claims.aud) throw new Error('An audience is required: the origin of the editor');
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${mac(key(secret), body)}`;
}

/** The claims of a genuine, unexpired value that names a user and this audience, or null. */
function open(value, secret, audience, key, t) {
  if (!usable(secret) || !audience) return null;
  const [body, sig, extra] = String(value || '').split('.');
  if (!body || !sig || extra !== undefined) return null;
  const given = Buffer.from(sig);
  const real = Buffer.from(mac(key(secret), body));
  if (given.length !== real.length || !timingSafeEqual(given, real)) return null;
  let c;
  try { c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  return c && typeof c.sub === 'string' && c.sub && c.aud === audience && Number.isFinite(c.exp) && c.exp > t ? c : null;
}

/** A name for a user that is safe in a file path. */
export const userKey = (sub) => createHash('sha256').update(sub).digest('hex').slice(0, 32);

/** `audience` is the origin of the editor that the token is for. */
export function signToken(sub, secret, audience, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  return seal({ v: 1, aud: audience, sub, iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomUUID() }, secret, (s) => s);
}

/** `{sub, jti, exp}` or null. Single use is the caller's job (it needs `jti`). */
export function verifyToken(token, secret, audience, now = Date.now()) {
  const t = Math.floor(now / 1000);
  const c = open(token, secret, audience, (s) => s, t);
  if (!c || c.v !== 1 || typeof c.jti !== 'string' || !c.jti) return null;
  if (!Number.isFinite(c.iat) || c.iat > t + CLOCK_SKEW_SECONDS || c.exp - c.iat > TOKEN_TTL_SECONDS) return null;
  return { sub: c.sub, jti: c.jti, exp: c.exp };
}

export function signSession(sub, secret, audience, now = Date.now()) {
  return seal({ aud: audience, sub, exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS }, secret, sessionKey);
}

/** `{sub, exp}` or null. */
export function verifySession(value, secret, audience, now = Date.now()) {
  const c = open(value, secret, audience, sessionKey, Math.floor(now / 1000));
  return c && { sub: c.sub, exp: c.exp };
}
