// netlify/functions/postmill-agent-entitlement.js
//
// GET /api/postmill/agent-entitlement (same path and answer as OpenHiggsBolt's route). Called by the Postmill backend (agent tools) with
// a 60-second actor token for ONE customer. 200 { ok: true, entitled: true } only for a verified `agent`-scope token whose Clerk user
// holds the paid entitlement (legacy access or an active Clerk Billing subscription, looked up server side by the verified subject); everything else is refused (401 bad/expired/wrong-scope/replayed token, 403 unpaid or unknown user,
// 502 the check could not be made, 503 not configured, 405 other methods). A browser Clerk session is NOT accepted here: the route reads
// only the actor token. Rules and replay guard: _shared/postmillActorAuth.js; Billing lookup: _shared/billingPaidAccess.js.
// Environment: POSTMILL_AGENT_ACTOR_PUBLIC_KEY, POSTMILL_AGENT_ACTOR_ORIGINS (or POSTMILL_URL), CLERK_SECRET_KEY.

import { verifyActorRequest } from './_shared/postmillActorAuth.js';

const json = (statusCode, body, extra = {}) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra }, body: JSON.stringify(body) });

export function createHandler(deps = {}) {
  return async function agentEntitlement(event) {
    if (event?.httpMethod !== 'GET') return json(405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET' });
    const header = Object.entries(event.headers || {}).find(([k]) => k.toLowerCase() === 'authorization')?.[1];
    const v = await verifyActorRequest(header, deps);
    return v.ok ? json(200, { ok: true, entitled: true }) : json(v.status, { ok: false, error: v.code });
  };
}

export const handler = createHandler();
