// netlify/functions/_shared/billingPaidAccess.js
//
// Paid access for a customer we know ONLY by their verified Clerk user id, with no session token in hand: the Postmill agent actor token
// (_shared/postmillActorAuth.js). paidAccess.js reads the Billing feature from the session token's `fea` claim, which a server-to-server call
// does not have, so there a Billing-only customer was refused. This adds the server-side Billing lookup:
//   1. `public_metadata.legacy_access === true` through the existing paidAccess.js lookup (purchases made before Clerk Billing), then
//   2. GET https://api.clerk.com/v1/users/{userId}/billing/subscription with THIS app's own CLERK_SECRET_KEY: some subscription item must be
//      `active`, not ended, on a plan that lists this app's feature `smartvideo_full_access` (rules and tests: host-core/src/billingAccess.ts).
// Separate per app: the secret key is this app's Clerk instance, the feature is this app's product, and the user id comes from the verified
// actor token. Nothing is keyed or merged by email, and another app's customers are never looked up here.
// Fail closed: a missing key, a refused or timed-out call, an unreadable body and an unknown plan shape are all NOT paid; a failed lookup (as
// opposed to a clean "no subscription") sets `checkFailed`, the same convention as paidAccess.js. Only the actor-token path uses this; every
// other route keeps checkPaidAccess unchanged (no extra Clerk call, no change in who is let in).

import { checkPaidAccess, PAID_FEATURE } from './paidAccess.js';
import { billingGrantsFeature } from '../../../services/postmill/host-core/src/billingAccess.ts';

const CLERK_API = 'https://api.clerk.com/v1';
const LOOKUP_TIMEOUT_MS = 3000;
const USER_ID = /^[A-Za-z0-9_.-]{3,128}$/;

/** { paid, checkFailed } from the user's Clerk Billing subscription. 404 = this user has no subscription (not a failure). */
export async function billingAccess(userId, { fetchImpl = fetch, secret = process.env.CLERK_SECRET_KEY, timeoutMs = LOOKUP_TIMEOUT_MS, now = Date.now, feature = PAID_FEATURE } = {}) {
  if (!secret || typeof userId !== 'string' || !USER_ID.test(userId)) return { paid: false, checkFailed: false };
  try {
    const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}/billing/subscription`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) return { paid: false, checkFailed: false };
    if (!res.ok) return { paid: false, checkFailed: true };
    return { paid: billingGrantsFeature(await res.json(), feature, now()), checkFailed: false };
  } catch {
    return { paid: false, checkFailed: true };
  }
}

/** { paid, checkFailed } for a verified Clerk user id without session claims: legacy access first, then Clerk Billing. Never throws. */
export async function checkServerPaidAccess({ userId } = {}, opts = {}) {
  const legacy = await checkPaidAccess({ claims: {}, userId }, opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {});
  if (legacy.paid) return { paid: true, checkFailed: false };
  const billing = await billingAccess(userId, opts);
  if (billing.paid) return { paid: true, checkFailed: false };
  return { paid: false, checkFailed: legacy.checkFailed || billing.checkFailed };
}
