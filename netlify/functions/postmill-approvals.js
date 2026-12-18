// netlify/functions/postmill-approvals.js
//
// Issues the SERVER-SIGNED approvals the Postmill / MuAPI layers require before anything is published or paid for:
//   approve_publish  a "Publish Now" approval for ONE exact post (content + media + destinations), valid for at most 1 hour
//   preview_spend    the server-recomputed price of a generation plan (read only; signs nothing)
//   approve_spend    a spend authorization for ONE exact plan (maxSpendUsd, maxJobs, planHash), valid for at most 24 hours
//   redeem           single-use consumption of an issued approval (the browser's MuAPI `verifyApproval` calls this)
// Request / response contract and every refusal: services/postmill/host-core/src/service.ts (shared, identical in both apps).
//
//   1. The caller's Clerk session JWT is verified server side (withClerkAuth pattern). `approvedBy` is that user and nothing the
//      browser sends; a tenant, price, estimate, plan hash or approver in the body is never believed.
//   2. The customer needs the same entitlement as the Postmill sign-in (postmill-session.js).
//   3. The content hash and the generation plan are RECOMPUTED here (MuAPI's own computeContentHash / planner). A hash the browser
//      sends is only compared; a mismatch is refused (409 content_hash_mismatch).
//   4. The document is signed with Ed25519 and stored in public.postmill_approvals (service role) for atomic single-use redemption.
//      Fails closed: no key, no database settings, or a database error = nothing is signed.
//
// Environment (Netlify; names only, no secret lives in the repo):
//   CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js)
//   POSTMILL_APPROVAL_SIGNING_KEY  Ed25519 private key, PKCS8 PEM (newlines may be written as \n). A DIFFERENT key from
//                                  POSTMILL_SSO_PRIVATE_KEY and POSTMILL_BRIDGE_PRIVATE_KEY. Unset = 503 not_configured.
//   POSTMILL_APPROVAL_PUBLIC_KEY   optional SPKI PEM (derived from the private key when absent)
//   SUPABASE_URL (or VITE_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY   for public.postmill_approvals
//   POSTMILL_APPROVAL_MAX_SPEND_USD / POSTMILL_APPROVAL_MAX_JOBS      optional caps (defaults 100 / 200)
// Database: supabase/migrations/20261216120000_postmill_approvals.sql (written, NOT applied by the change that added it).

import { handleCors, corsHeaders, verifyClerkToken } from './_shared/clerkAuth.js';
import { hasPostmillAccess } from './postmill-session.js';
import { ApprovalConfigError, createApprovalServiceFromEnv } from '../../services/postmill/host-core/src/server.ts';

const MAX_BODY_BYTES = 128 * 1024;
const CLERK_API = 'https://api.clerk.com/v1';

const json = (statusCode, body) => ({ statusCode, headers: { ...corsHeaders(), 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const fail = (statusCode, code, message) => json(statusCode, { ok: false, error: { code, message } });

function parseBody(event) {
  let raw = event.body;
  if (typeof raw !== 'string' || !raw) return null;
  if (event.isBase64Encoded) raw = Buffer.from(raw, 'base64').toString('utf8');
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchClerkUser(userId, fetchImpl) {
  const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` } });
  if (!res.ok) throw new Error(`Clerk user lookup failed (${res.status})`);
  return res.json();
}

let cachedService = null;
/** The approval service for this deployment, built once from the environment. Throws ApprovalConfigError (-> 503) when not configured. */
function defaultGetService() {
  if (!cachedService) {
    cachedService = createApprovalServiceFromEnv(process.env, {
      audit: (e) => console.info('[postmill-approvals]', JSON.stringify(e)),
    }).service;
  }
  return cachedService;
}

export function createHandler({ fetchImpl = fetch, getService = defaultGetService } = {}) {
  return async function postmillApprovals(event) {
    if (event.httpMethod && event.httpMethod !== 'POST') return fail(405, 'method_not_allowed', 'Method not allowed');

    const { userId, claims } = event.auth || {};
    if (!userId) return fail(401, 'not_signed_in', 'Sign in first.');

    let service;
    try {
      service = getService();
    } catch (err) {
      if (err instanceof ApprovalConfigError || err?.code === 'not_configured') {
        console.error('[postmill-approvals] not configured:', err.message);
        return fail(503, 'not_configured', 'Approvals are not configured on this deployment.');
      }
      console.error('[postmill-approvals] cannot start:', err?.message);
      return fail(503, 'not_configured', 'Approvals are not configured on this deployment.');
    }

    // Same entitlement as the Postmill sign-in. The Clerk user is fetched only when the session token alone does not settle it.
    let entitled = hasPostmillAccess(claims, null);
    if (!entitled) {
      try {
        entitled = hasPostmillAccess(claims, await fetchClerkUser(userId, fetchImpl));
      } catch (err) {
        console.error('[postmill-approvals]', err.message);
        return fail(502, 'clerk_unavailable', 'Could not check your access. Try again.');
      }
    }
    if (!entitled) return fail(403, 'not_entitled', 'Your plan does not include this.');

    const body = parseBody(event);
    if (!body) return fail(400, 'bad_request', 'The body must be a JSON object under 128 KB.');

    try {
      const res = await service.handle(userId, body);
      return json(res.status, res.body);
    } catch (err) {
      // A database outage or any unexpected error: nothing was approved.
      console.error('[postmill-approvals] failed:', err?.message);
      return fail(503, 'approval_store_unavailable', 'The approval could not be recorded. Nothing was approved; try again.');
    }
  };
}

/** `withClerkAuth` with an injectable token verifier (tests pass a fake Clerk; production uses the real JWKS check). */
export function withAuth(inner, { verifyToken = verifyClerkToken } = {}) {
  return async (event, context) => {
    const preflight = handleCors(event);
    if (preflight) return preflight;
    const header = Object.entries(event?.headers || {}).find(([k]) => k.toLowerCase() === 'authorization')?.[1];
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return fail(401, 'not_signed_in', 'Missing or invalid authorization header');
    const auth = await verifyToken(header.slice('Bearer '.length).trim());
    if (!auth) return fail(401, 'not_signed_in', 'Invalid or expired session');
    event.auth = auth;
    return inner(event, context);
  };
}

export const handler = withAuth(createHandler());
