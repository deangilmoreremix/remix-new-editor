// Server-to-server entry for the SmartVideo sites' Netlify functions (see docs/SMARTREPORTS_NATIVE_STUDIO.md, "Pod: signed API").
// Pure functions plus a small bounded nonce store. Node built-ins only and no imports from this folder, so the Netlify function can copy this file as is.
//
// A request is accepted when its HMAC-SHA256 signature (key derived from the shared secret, so an old iframe token can never act as one) matches the
// canonical string, the clock is within 60 seconds, the nonce is new, and the body and the optional OpenAI key match the hashes that were signed.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const API_KEY_LABEL = 'smartreports-api-v1';
export const CLOCK_SKEW_SECONDS = 60;
export const NONCE_TTL_SECONDS = 180;
export const NONCE_MAX = 20000;
export const MIN_SECRET_LENGTH = 32;
export const USER_SHAPE = /^[A-Za-z0-9_.:-]{1,128}$/;
export const NONCE_SHAPE = /^[a-f0-9]{32}$/;
export const HEX64 = /^[a-f0-9]{64}$/;
export const EMPTY_SHA256 = createHash('sha256').update('').digest('hex');
export const NO_KEY = '-';

const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');

/** The signing key: HMAC-SHA256(secret, "smartreports-api-v1"). */
export function deriveKey(secret) {
  if (typeof secret !== 'string' || secret.length < MIN_SECRET_LENGTH) throw new Error('SMARTREPORTS_SSO_SECRET is missing or too short');
  return createHmac('sha256', secret).update(API_KEY_LABEL).digest();
}

export function canonicalString({ method, path, ts, nonce, user, bodySha256, keySha256 }) {
  return ['v1', String(method).toUpperCase(), path, String(ts), nonce, user, bodySha256, keySha256].join('\n');
}

const sign = (key, fields) => createHmac('sha256', key).update(canonicalString(fields)).digest('hex');

/**
 * Builds the X-SR-* headers for one request. `path` is the path and query exactly as sent to the pod (e.g. /_api/v1/jobs?limit=5).
 * `body` is a string or Buffer ('' or undefined for none). `openaiKey` is optional. Returns a plain object of headers.
 */
export function signRequest({ secret, method, path, user, site, body = '', openaiKey = '', now = Date.now(), nonce = randomBytes(16).toString('hex') }) {
  const key = deriveKey(secret);
  const ts = Math.floor(now / 1000);
  const bodySha256 = body && body.length ? sha256Hex(body) : EMPTY_SHA256;
  const keySha256 = openaiKey ? sha256Hex(openaiKey) : NO_KEY;
  const headers = {
    'X-SR-Site': site,
    'X-SR-User': user,
    'X-SR-Ts': String(ts),
    'X-SR-Nonce': nonce,
    'X-SR-Body-Sha256': bodySha256,
    'X-SR-Key-Sha256': keySha256,
    'X-SR-Sig': sign(key, { method, path, ts, nonce, user, bodySha256, keySha256 }),
  };
  if (openaiKey) headers['X-SR-Openai-Key'] = openaiKey;
  return headers;
}

const safeEqualHex = (a, b) => {
  const x = Buffer.from(String(a), 'utf8');
  const y = Buffer.from(String(b), 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Remembers nonces for NONCE_TTL_SECONDS. Bounded: when full it refuses new nonces instead of forgetting old ones. */
export function createNonceStore({ max = NONCE_MAX, ttl = NONCE_TTL_SECONDS } = {}) {
  const seen = new Map(); // nonce -> expiry (seconds)
  return {
    /** true when the nonce is new and was stored; false for a repeat or when the store is full. */
    take(nonce, nowSeconds) {
      for (const [n, e] of seen) { if (e <= nowSeconds) seen.delete(n); else break; } // insertion order is expiry order
      if (seen.has(nonce) || seen.size >= max) return false;
      seen.set(nonce, nowSeconds + ttl);
      return true;
    },
    has: (n) => seen.has(n),
    get size() { return seen.size; },
  };
}

export function parseSites(value) {
  const list = String(value === undefined || value === null || value === '' ? 'smartvid,go' : value).split(',').map((s) => s.trim()).filter(Boolean);
  return new Set(list);
}

const header = (headers, name) => { const v = headers[name]; return Array.isArray(v) ? v[0] : v; };

/**
 * Checks one buffered request. Returns { ok: true, user, site, openaiKey } or { ok: false, status, error }.
 * Error codes: BAD_REQUEST (400), SIGNATURE_INVALID, STALE, REPLAY (401), SITE_NOT_ALLOWED (403), NOT_CONFIGURED (503).
 * The nonce is only spent after everything else has been checked, so a forged request cannot burn a real nonce.
 */
export function verifyRequest({ secret, method, path, headers, body, sites, nonces, now = Date.now() }) {
  let key;
  try { key = deriveKey(secret); } catch { return { ok: false, status: 503, error: 'NOT_CONFIGURED' }; }
  const h = (n) => header(headers, n);
  const user = h('x-sr-user');
  const site = h('x-sr-site');
  const tsRaw = h('x-sr-ts');
  const nonce = h('x-sr-nonce');
  const bodySha = h('x-sr-body-sha256');
  const keySha = h('x-sr-key-sha256');
  const sig = h('x-sr-sig');
  const openaiKey = h('x-sr-openai-key');
  if (![user, site, tsRaw, nonce, bodySha, keySha, sig].every((v) => typeof v === 'string' && v)) return { ok: false, status: 401, error: 'SIGNATURE_INVALID' };
  if (!USER_SHAPE.test(user) || !/^\d{1,12}$/.test(tsRaw) || !NONCE_SHAPE.test(nonce) || !HEX64.test(bodySha) || !(HEX64.test(keySha) || keySha === NO_KEY) || !HEX64.test(sig)) {
    return { ok: false, status: 400, error: 'BAD_REQUEST' };
  }
  const expected = sign(key, { method, path, ts: tsRaw, nonce, user, bodySha256: bodySha, keySha256: keySha });
  if (!safeEqualHex(expected, sig)) return { ok: false, status: 401, error: 'SIGNATURE_INVALID' };
  const nowSeconds = Math.floor(now / 1000);
  if (Math.abs(nowSeconds - Number(tsRaw)) > CLOCK_SKEW_SECONDS) return { ok: false, status: 401, error: 'STALE' };
  if (!sites.has(site)) return { ok: false, status: 403, error: 'SITE_NOT_ALLOWED' };
  const actualBody = sha256Hex(body && body.length ? body : '');
  if (!safeEqualHex(actualBody, bodySha)) return { ok: false, status: 401, error: 'SIGNATURE_INVALID' };
  if (openaiKey === undefined || openaiKey === '') {
    if (keySha !== NO_KEY) return { ok: false, status: 401, error: 'SIGNATURE_INVALID' };
  } else if (keySha === NO_KEY || !safeEqualHex(sha256Hex(openaiKey), keySha)) return { ok: false, status: 401, error: 'SIGNATURE_INVALID' };
  if (!nonces.take(nonce, nowSeconds)) return { ok: false, status: 401, error: 'REPLAY' };
  return { ok: true, user, site, openaiKey: openaiKey || '' };
}

/** Maps a pod path to the free-audit route, or null when it is not one of the exposed paths. */
export function mapApiPath(pathname) {
  if (!pathname.startsWith('/_api/v1/')) return null;
  const rest = pathname.slice('/_api/v1'.length); // starts with "/"
  if (rest === '/ai-config') return '/_gate/free-audit/ai-config';
  if (!rest.startsWith('/') || rest.length < 2) return null;
  // Allowlist of characters: no dots-only segments, no encoded slashes or percent escapes, no empty segments.
  if (!/^\/[A-Za-z0-9_.,~@=+-]+(\/[A-Za-z0-9_.,~@=+-]+)*$/.test(rest)) return null;
  if (rest.split('/').some((s) => s === '.' || s === '..')) return null;
  return `/_gate/free-audit/api${rest}`;
}
