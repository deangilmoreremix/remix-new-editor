// netlify/functions/smartreports-api.mjs
//
// The SmartReports studio's server side on this site. The studio is part of the app's own page (no iframe, no separate site); everything it needs
// from the reporting service goes through here, same origin:
//
//   browser  -->  /api/smartreports/v1/<rest>  -->  this function  -->  the Beam pod's /_api/v1/<rest>  (signed, server to server)
//
// 1. The caller must be signed in with Clerk AND a SmartVideo buyer (the same check as every other studio: _shared/paidAccess.mjs). Anything that
//    cannot be checked is refused. The pod trusts only the person id this function signs, so one customer can never read another's reports.
// 2. Writes need the header X-Requested-With: smartreports and a same-site Origin, so another website cannot make a signed-in browser act.
// 3. The person's own OpenAI key (header X-OpenAI-Key, the BYOK convention of the other functions) is passed on to the pod only as a signed header
//    for that request. It is never logged, stored here or returned. There is no platform key and no fallback.
// 4. Nothing else of the browser's request is forwarded: no cookies, no Authorization, no X-SR-* headers. The answer is streamed back with a short
//    allowlist of headers (Set-Cookie is never one of them) and Cache-Control: no-store.
//
// Environment (Netlify): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js), SMARTREPORTS_SSO_SECRET (>= 32 random characters,
// the same value as the Beam secret of that name) and SMARTREPORTS_URL (https origin of the pod). The wire format is in
// docs/SMARTREPORTS_NATIVE_STUDIO.md; the signer is a byte-identical copy of apps/smartreports-brand/gateway/serverAuth.mjs.
import { createPaidAccessCheck } from './_shared/paidAccess.mjs';
import { MIN_SECRET_LENGTH, USER_SHAPE, signRequest } from './_shared/srServerAuth.mjs';
import { createForwarder, fail, isRead, isWrite, podOrigin, restOf, sameSiteWrite } from './_shared/srBff.mjs';

export const config = { path: '/api/smartreports/v1/*' };

export const SITE = 'smartvid';
export { restOf, sameSiteWrite };

/** The pod's origin: https only (http://localhost is allowed outside production). */
export const smartreportsOrigin = (env = process.env) => podOrigin(env.SMARTREPORTS_URL, { production: env.CONTEXT === 'production' });

export function createHandler({ check = createPaidAccessCheck(), env = process.env, now = Date.now, fetchImpl = fetch } = {}) {
  const forward = createForwarder({ signRequest, site: SITE, fetchImpl, now });
  return async function smartreportsApi(req) {
    const method = req.method.toUpperCase();
    if (!isRead(method) && !isWrite(method)) return fail(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
    const rest = restOf(req.url);
    if (!rest) return fail(404, 'NOT_FOUND', 'Not found.');
    if (isWrite(method) && !sameSiteWrite(req)) return fail(403, 'CROSS_SITE', 'This request was not made from the SmartReports studio.');

    const access = await check(req);
    if (!access.ok) return Response.json(access.body, { status: access.status, headers: { 'Cache-Control': 'no-store' } });
    if (!USER_SHAPE.test(String(access.userId || ''))) return fail(403, 'PAID_ACCESS_REQUIRED', 'Your account could not be checked.');

    const secret = env.SMARTREPORTS_SSO_SECRET;
    const origin = smartreportsOrigin(env);
    if (!secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[smartreports-api] not configured (SMARTREPORTS_SSO_SECRET >= 32 chars, SMARTREPORTS_URL https)');
      return fail(503, 'NOT_CONFIGURED', 'SmartReports is not set up yet.');
    }
    // The person's own key (BYOK, header X-OpenAI-Key, like the other functions). It leaves here only as a signed header; no key means none is sent.
    return forward({ req, rest, userId: access.userId, secret, origin, openaiKey: (req.headers.get('x-openai-key') || '').trim() });
  };
}

let handler = null;
export default (req) => (handler ??= createHandler())(req);
