// SmartChat sign-in tokens, one implementation for both sides: netlify/functions/smartchat-session.mjs signs, gateway.mjs verifies.
// base64url(JSON claims) + "." + base64url(HMAC-SHA256). Node built-ins only.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const AUDIENCE = 'smartchat';
export const SESSION_AUDIENCE = 'smartchat-session';
export const MIN_SECRET_LENGTH = 32;
export const TOKEN_TTL_SECONDS = 60;

// A different key per audience, so a session cookie can never be used as a sign-in token or the other way round.
const mac = (secret, aud, body) => createHmac('sha256', createHmac('sha256', secret).update(aud).digest()).update(body).digest('base64url');

export function signToken({ aud = AUDIENCE, sub, iat, exp, jti }, secret) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error('SMARTCHAT_SSO_SECRET is missing or too short');
  const body = Buffer.from(JSON.stringify({ aud, sub, iat, exp, jti })).toString('base64url');
  return `${body}.${mac(secret, aud, body)}`;
}

/** The claims of a genuine, unexpired token for `aud`, or null. */
export function verifyToken(token, secret, now = Date.now(), aud = AUDIENCE) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  const [body, sig, extra] = String(token || '').split('.');
  if (!body || !sig || extra !== undefined) return null;
  const given = Buffer.from(sig);
  const wanted = Buffer.from(mac(secret, aud, body));
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  let c;
  try { c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  const t = Math.floor(now / 1000);
  return c?.aud === aud && typeof c.sub === 'string' && c.sub && Number.isFinite(c.exp) && c.exp > t ? c : null;
}
