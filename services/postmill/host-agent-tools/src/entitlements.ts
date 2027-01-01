/**
 * The entitlement checker: does THIS customer hold the paid SmartVideo access? The answer comes from the host app, which owns the
 * existing paid-access providers (remix: netlify/functions/_shared/paidAccess.js; OpenHiggsBolt: src/access), through
 * `GET /api/postmill/agent-entitlement` authenticated with the customer's own actor token (host-core/src/actorToken.ts
 * `handleAgentEntitlement`). The Postmill backend holds no Clerk secret and makes no Clerk call.
 *
 * Fails closed: 200 with `entitled: true` allows; 401 and 403 deny (`not_entitled`); anything else (host down, 5xx, a body that is not
 * the expected answer, a thrown error, an unknown feature) denies with a generic reason. Unpaid = denied.
 */
import { FEATURES, type ActorRef, type SmartVideoHttp } from '../../agent-tools/ports'

export const ENTITLEMENT_PATH = '/api/postmill/agent-entitlement'
const KNOWN = new Set<string>(Object.values(FEATURES))

export function createEntitlementChecker(smartvideoFor: (actor: ActorRef) => SmartVideoHttp) {
  return async (actor: ActorRef, feature: string): Promise<{ allowed: boolean; reason?: string }> => {
    if (!KNOWN.has(feature)) return { allowed: false, reason: 'unknown feature' }
    try {
      const res = await smartvideoFor(actor).request({ method: 'GET', path: ENTITLEMENT_PATH })
      if (res.status === 200 && (res.body as { entitled?: unknown } | null)?.entitled === true) return { allowed: true }
      if (res.status === 401 || res.status === 403) return { allowed: false, reason: 'not entitled' }
      return { allowed: false, reason: 'entitlement could not be checked' }
    } catch {
      return { allowed: false, reason: 'entitlement could not be checked' }
    }
  }
}
