/**
 * Paid-access check for Netlify functions: is the caller signed in with Clerk AND a SmartVideo buyer?
 *
 * The same rule as the browser (src/lib/clerkEntitlements.js hasPaidAccess) and the Supabase edge functions
 * (supabase/functions/_shared/clerkAuth.ts):
 *   - the Clerk Billing feature `smartvideo_full_access`, read from the verified session token's `fea` claim, OR
 *   - user.public_metadata.legacy_access === true (earlier purchases), read from the Clerk Backend API.
 *
 * The session token is verified with the shared verifier in clerkAuth.js. Anything that cannot be checked
 * (no token, bad token, Clerk lookup failed or not configured) is refused: it never lets a request through.
 */
import { verifyClerkToken } from './clerkAuth.js';

export const PAID_FEATURE = 'smartvideo_full_access';
const CLERK_API = 'https://api.clerk.com/v1';
const LOOKUP_TIMEOUT_MS = 5000;
const LEGACY_CACHE_MS = 60_000; // one Clerk lookup per user per minute, not one per request
const LEGACY_CACHE_MAX = 1000; // a warm function instance never holds more than this many users

/** The `fea` claim is "u:slug,o:slug" (scope prefixes); a JWT template may instead give `features` as slugs or { slug }. */
export function claimsHavePaidFeature(claims, feature = PAID_FEATURE) {
  const slugOf = (entry) => {
    if (entry && typeof entry === 'object') return String(entry.slug || '');
    const s = String(entry ?? '').trim();
    return s.includes(':') ? s.slice(s.indexOf(':') + 1) : s;
  };
  const list = (raw) => (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : raw ? [raw] : []);
  return [...list(claims?.fea), ...list(claims?.features)].some((entry) => slugOf(entry) === feature);
}

export function bearerToken(req) {
  const header = req.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

const refuse = (status, error, message, extra = {}) => ({ ok: false, status, body: { error, message, ...extra } });

/**
 * @returns {(req: Request) => Promise<{ok: true, userId: string} | {ok: false, status: number, body: object}>}
 *   401 SIGN_IN_REQUIRED / 403 PAYMENT_REQUIRED carry `upgrade: true` so the browser opens its upgrade screen;
 *   503 means the purchase could not be checked just now (fails closed, no upgrade screen).
 */
export function createPaidAccessCheck({
  verify = verifyClerkToken,
  fetchImpl = globalThis.fetch,
  secretKey = () => process.env.CLERK_SECRET_KEY || '',
  now = Date.now,
  cacheMax = LEGACY_CACHE_MAX,
} = {}) {
  const legacyCache = new Map(); // userId -> { legacy: boolean, until: ms }

  async function legacyAccess(userId) {
    const hit = legacyCache.get(userId);
    if (hit && hit.until > now()) return hit.legacy;
    const secret = secretKey();
    if (!secret) throw new Error('CLERK_SECRET_KEY is not configured');
    const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: globalThis.AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Clerk user lookup failed (${res.status})`);
    const user = await res.json();
    const legacy = user?.public_metadata?.legacy_access === true;
    const t = now();
    for (const [id, entry] of legacyCache) if (entry.until <= t) legacyCache.delete(id); // drop expired entries
    while (legacyCache.size >= cacheMax) legacyCache.delete(legacyCache.keys().next().value); // oldest first
    legacyCache.set(userId, { legacy, until: t + LEGACY_CACHE_MS });
    return legacy;
  }

  const checkPaidAccess = async function checkPaidAccess(req) {
    const token = bearerToken(req);
    const auth = token ? await verify(token) : null;
    if (!auth?.userId) {
      return refuse(401, 'SIGN_IN_REQUIRED', 'Sign in with your SmartVideo account to use this.', { upgrade: true });
    }
    if (claimsHavePaidFeature(auth.claims)) return { ok: true, userId: auth.userId };
    let legacy;
    try {
      legacy = await legacyAccess(auth.userId);
    } catch (err) {
      console.error('[paidAccess] could not check the purchase:', err?.message || err);
      return refuse(503, 'ACCESS_CHECK_UNAVAILABLE', 'Could not check your purchase just now. Try again in a moment.', { upgrade: false });
    }
    if (legacy) return { ok: true, userId: auth.userId };
    return refuse(403, 'PAYMENT_REQUIRED', 'This needs SmartVideo full access.', { upgrade: true, upgradeRequired: true });
  };
  checkPaidAccess.cacheSize = () => legacyCache.size;
  return checkPaidAccess;
}
