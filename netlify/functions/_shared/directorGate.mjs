/**
 * Signs a request that the Director proxy forwards to director-backend, so the backend can tell it came through here.
 *
 * The proxy signs only after it has verified the caller's Clerk session and the SmartVideo purchase (paidAccess.mjs).
 * The backend (apps/director/backend/director/entrypoint/api/gate.py) refuses every request without a valid signature,
 * except GET /health, and keeps each user's sessions apart by the signed user id. Headers:
 *
 *   X-Director-User  the verified Clerk user id
 *   X-Director-Ts    unix seconds now (the backend refuses one older than 90 s, or more than 30 s ahead)
 *   X-Director-Sig   hex HMAC-SHA256(DIRECTOR_GATE_SECRET, "v1\n" + METHOD + "\n" + path + "\n" + ts + "\n" + user)
 *
 * `path` is the percent-decoded path the backend will see, without the query string. Both sides are checked against the
 * same test vectors (directorProxy.nodetest.mjs and apps/director/backend/tests/test_gate.py).
 */
import crypto from 'node:crypto';

export const GATE_VERSION = 'v1';
export const MIN_SECRET_LENGTH = 32;
export const GATE_HEADERS = ['x-director-user', 'x-director-ts', 'x-director-sig'];
const USER_ID_RE = /^[A-Za-z0-9_.:|-]{1,128}$/;

/** The decoded path for signing, or null when it cannot be signed safely (bad escapes or control characters). */
export function signablePath(encodedPath) {
  let path;
  try { path = decodeURIComponent(encodedPath); } catch { return null; }
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u001f\u007f]/.test(path) ? null : path;
}

export function gateSignature(secret, method, path, ts, userId) {
  return crypto.createHmac('sha256', secret)
    .update([GATE_VERSION, String(method).toUpperCase(), path, ts, userId].join('\n'), 'utf8')
    .digest('hex');
}

/** The three headers for one request, or throws when the secret or the user id is unusable (the proxy then fails closed). */
export function signDirectorRequest({ secret, method, path, userId, now = Date.now() }) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error('DIRECTOR_GATE_SECRET is missing or too short');
  if (!USER_ID_RE.test(String(userId || ''))) throw new Error('The verified user id cannot be signed');
  const ts = String(Math.floor(now / 1000));
  return {
    'X-Director-User': userId,
    'X-Director-Ts': ts,
    'X-Director-Sig': gateSignature(secret, method, path, ts, userId),
  };
}
