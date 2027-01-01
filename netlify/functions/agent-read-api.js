// netlify/functions/agent-read-api.js
//
// Read-only routes for the Postmill agent tools (services/postmill/agent-tools), same paths and JSON shapes as OpenHiggsBolt:
//   GET /api/assets/library?kind=image|video|audio&limit=   -> { assets }
//   GET /api/landing-pages                                  -> { pages }
//   GET /api/outreach/campaigns                             -> { campaigns }
// The Lead Finder search (POST /api/personalization/find-businesses), saved profiles (GET /api/personalization/business-profiles)
// and bulk campaign status (GET /api/personalization/bulk-campaigns) already exist in personalization-api.mts and are not repeated.
//
//   1. The Clerk session JWT is checked server side; the user is whoever it says. No token or a bad one is 401. The Postmill agent actor
//      token (scope exactly ['agent'], 60 s, _shared/postmillActorAuth.js) is accepted too, on these GET routes only; its customer must be paid.
//   2. Every query is filtered to that user. Another user's id in the query string is never read.
//   3. Video Outreach needs the same paid access as the rest of the app (403 otherwise). The library and Video Pages need sign-in only.
//   4. GET only. No writes, no paid call, no publish. Stored URLs that are not public https are dropped; outreach returns counts only.
// Environment: CLERK_SECRET_KEY (+ clerkAuth.js settings), SUPABASE_URL (or VITE_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY. Missing = 503.

import { handleCors, corsHeaders, verifyClerkToken } from './_shared/clerkAuth.js';
import { hasPaidAccess } from './_shared/paidAccess.js';
import { rest as makeRest, supabaseConfig } from './_shared/supabaseRest.js';
import { actorMayUseRoute, looksLikeActorToken, verifyActorRequest } from './_shared/postmillActorAuth.js';
import { listCampaigns, listLibrary, listPages, parseLibraryQuery } from './_shared/agentReadApi.js';

const json = (statusCode, body) => ({ statusCode, headers: { ...corsHeaders(), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

export function routeOf(event) {
  const raw = String(event?.rawUrl ? new URL(event.rawUrl).pathname : event?.path || '').replace(/^\/\.netlify\/functions\/agent-read-api/, '').replace(/\/+$/, '');
  if (raw === '/api/assets/library' || raw === '/api/landing-pages' || raw === '/api/outreach/campaigns') return raw;
  const sub = { library: '/api/assets/library', 'landing-pages': '/api/landing-pages', campaigns: '/api/outreach/campaigns' };
  return sub[raw.replace(/^\//, '')] || raw;
}

export function createHandler({ fetchImpl = fetch, env = process.env, paid = hasPaidAccess } = {}) {
  return async function agentReadApi(event) {
    if (event.httpMethod && event.httpMethod !== 'GET') return { ...json(405, { error: 'Method not allowed' }), headers: { ...corsHeaders(), Allow: 'GET', 'Cache-Control': 'no-store' } };
    const { userId, claims } = event.auth || {};
    if (!userId) return json(401, { error: 'UNAUTHENTICATED' });
    const route = routeOf(event);
    if (!['/api/assets/library', '/api/landing-pages', '/api/outreach/campaigns'].includes(route)) return json(404, { error: 'Not found' });

    let library = null;
    if (route === '/api/assets/library') {
      library = parseLibraryQuery(event.queryStringParameters || {});
      if (library.error) return json(library.error.status, library.error.body);
    }
    if (route === '/api/outreach/campaigns' && !event.auth?.viaAgent && !(await paid({ claims, userId }))) return json(403, { error: 'Video Outreach is not included in this plan', code: 'FORBIDDEN' });

    const cfg = supabaseConfig(env);
    if (!cfg.url || !cfg.key) return json(503, { error: 'Not available', code: 'STORAGE_UNAVAILABLE' });
    const rest = makeRest(cfg, fetchImpl);
    try {
      if (route === '/api/assets/library') return json(200, await listLibrary(rest, userId, library));
      if (route === '/api/landing-pages') return json(200, await listPages(rest, userId));
      return json(200, await listCampaigns(rest, userId));
    } catch (err) {
      console.warn('[agent-read-api] list failed:', err?.status || 'error'); // never the row data
      return json(503, { error: 'Not available', code: 'STORAGE_UNAVAILABLE' });
    }
  };
}

/** `withClerkAuth` with injectable verifiers (tests pass a fake Clerk; production uses the real JWKS check). An actor-shaped token only ever goes to the actor verifier. */
export function withAuth(inner, { verifyToken = verifyClerkToken, verifyActor = verifyActorRequest } = {}) {
  return async (event, context) => {
    const preflight = handleCors(event);
    if (preflight) return preflight;
    const header = Object.entries(event?.headers || {}).find(([k]) => k.toLowerCase() === 'authorization')?.[1];
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return json(401, { error: 'UNAUTHENTICATED' });
    const token = header.slice('Bearer '.length).trim();
    if (looksLikeActorToken(token)) {
      // Defence in depth: this function is GET-only already, and only the three listed routes exist.
      if (!actorMayUseRoute(event?.httpMethod, routeOf(event))) return json(403, { error: 'FORBIDDEN' });
      const v = await verifyActor(header);
      if (!v.ok) return json(v.status === 403 ? 403 : v.status === 503 ? 503 : v.status === 502 ? 502 : 401, { error: v.status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN', code: v.code });
      event.auth = { userId: v.userId, claims: {}, viaAgent: true };
      return inner(event, context);
    }
    const auth = await verifyToken(token);
    if (!auth) return json(401, { error: 'UNAUTHENTICATED' });
    event.auth = auth;
    return inner(event, context);
  };
}

export const handler = withAuth(createHandler());
