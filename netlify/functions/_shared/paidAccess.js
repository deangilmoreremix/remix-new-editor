// netlify/functions/_shared/paidAccess.js
//
// Whether a verified Clerk user has bought SmartVideo full access. The same rule as the browser
// (src/lib/clerkEntitlements.js) and the Supabase edge functions (supabase/functions/_shared/clerkAuth.ts):
//   - the Clerk Billing feature 'smartvideo_full_access' in the session token's `fea` claim, OR
//   - user.publicMetadata.legacy_access === true (purchases made before Clerk Billing).
// The `fea` claim is read first; only a user without it costs one Clerk Backend API call. Any failure counts as
// not paid (fail closed): the caller still gets their identity, just not paid access. A lookup that failed (as opposed
// to one that found no legacy purchase) is reported as `checkFailed`, so callers can offer a retry instead of a purchase.

export const PAID_FEATURE = 'smartvideo_full_access';
const CLERK_API = 'https://api.clerk.com/v1';

/** Clerk session tokens (v2) list enabled Billing features in `fea`, e.g. "u:smartvideo_full_access,o:team". */
export function claimsHaveFeature(claims, feature = PAID_FEATURE) {
  const raw = claims?.fea;
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  return list.some((entry) => String(entry).trim().replace(/^[a-z]+:/, '') === feature);
}

// The token exchange waits on this lookup, so a stalled Clerk API must never hold up sign-in for the whole app.
const LOOKUP_TIMEOUT_MS = 3000;

// { paid, checkFailed }: checkFailed is true only when the Clerk lookup itself failed (refused, timed out, unreadable).
async function legacyAccess(userId, { fetchImpl = fetch, secret = process.env.CLERK_SECRET_KEY, timeoutMs = LOOKUP_TIMEOUT_MS } = {}) {
  if (!secret || !userId) return { paid: false, checkFailed: false };
  try {
    const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { paid: false, checkFailed: true };
    const user = await res.json();
    return { paid: user?.public_metadata?.legacy_access === true, checkFailed: false };
  } catch {
    return { paid: false, checkFailed: true };
  }
}

/** { paid, checkFailed } for the verified Clerk identity (claims + user id). Never throws; paid is false on any failure. */
export async function checkPaidAccess({ claims, userId } = {}, opts = {}) {
  if (claimsHaveFeature(claims)) return { paid: true, checkFailed: false };
  return legacyAccess(userId, opts);
}

/** True when the verified Clerk identity (claims + user id) has paid access. Never throws. */
export async function hasPaidAccess(identity = {}, opts = {}) {
  return (await checkPaidAccess(identity, opts)).paid;
}
