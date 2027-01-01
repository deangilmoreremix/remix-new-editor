/**
 * Does this customer's Clerk Billing subscription grant ONE product feature? Used server side, where the customer's session token (the `fea`
 * claim) is not available: the agent entitlement check (actor token, subject = the verified Clerk user id). Pure: no network and no Clerk
 * client here; each host app fetches the subscription with its OWN Clerk secret (so each app sees only its own Clerk instance's customers and
 * its own product feature) and hands the JSON in. Identical in remix-new-editor and OpenHiggsBolt.
 *
 * Accepts the REST shape (`subscription_items[].plan.features[].slug`, snake_case, from `GET /v1/users/{id}/billing/subscription`) and the
 * SDK shape (`subscriptionItems[].plan.features[].slug`, camelCase, from `clerkClient.billing.getUserBillingSubscription`).
 *
 * Fails closed. Granted only when some subscription item is `active` (a free trial is `active` with `is_free_trial`), has not ended, and its
 * plan lists the exact feature slug. `past_due`, `canceled`, `ended`, `expired`, `incomplete`, `upcoming`, `abandoned`, an unknown status, a
 * missing plan, a different feature and any unexpected shape are all NOT granted. (Clerk keeps a canceled item usable to the end of the
 * period in the session token; this check does not, on purpose: unknown stays denied.)
 */
type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)
const pick = (o: Rec, snake: string, camel: string) => (o[snake] !== undefined ? o[snake] : o[camel])
/** `u:smartvideo_full_access` (the claim form) and the bare slug are the same feature. */
const bare = (slug: unknown) => (typeof slug === 'string' ? slug.trim().replace(/^[a-z]+:/, '') : '')

export function billingGrantsFeature(subscription: unknown, feature: string, nowMs: number): boolean {
  if (!feature || !isRec(subscription)) return false
  const items = pick(subscription, 'subscription_items', 'subscriptionItems')
  if (!Array.isArray(items)) return false
  return items.some((item) => {
    if (!isRec(item)) return false
    if (String(item.status ?? '').toLowerCase() !== 'active') return false
    const endedAt = pick(item, 'ended_at', 'endedAt')
    if (endedAt !== null && endedAt !== undefined) {
      const ended = typeof endedAt === 'number' ? endedAt : Date.parse(String(endedAt))
      // An end in the future is not an end yet; an unreadable end is treated as ended.
      if (!Number.isFinite(ended) || ended <= nowMs) return false
    }
    const plan = item.plan
    if (!isRec(plan) || !Array.isArray(plan.features)) return false
    return plan.features.some((f) => isRec(f) && bare(f.slug) === feature)
  })
}
