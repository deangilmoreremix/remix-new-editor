/**
 * The `postmill` port.
 *
 * Bound (slice H) to the IN-PROCESS Postmill services that patch 0050 hands to the hook module (`createSmartVideoTools({ createTool, postmill })`).
 * Those services (`SmartVideoAgentPortService`, in the Postmill backend) take the organization id first and pass it to Postmill's own posts and
 * campaigns services, which scope every query to it. This file adds nothing of its own to Postmill: it maps the guard's actor to that
 * organization id, passes ONLY the fields a draft may carry, and turns the service's refusals into tool errors.
 *
 *   createDraft  -> a channel-less Postmill DRAFT (type "draft", no date), idempotent by the request's key. Nothing here can schedule or publish:
 *                   the port has no such method and the Postmill service refuses any field that would.
 *   getDraft     -> a draft of this organization only; null for another organization's, a missing one, or a post that is not a draft.
 *   createCampaign -> a campaign for this organization (planning metadata only).
 *   addPlanningEntry -> NOT bound: a campaign note needs a Postmill user as its author, and the guard has already replaced the Postmill user
 *                   with the host customer's id. It still answers `postmill_not_connected`.
 *
 * Without the services (an older Postmill build without patch 0050, or a test) `unboundPostmillPort` refuses every method, as before.
 */
import { ToolUserError } from '../../agent-tools/permissions'
import type { PostmillPort } from '../../agent-tools/ports'

const nope = (): never => { throw new ToolUserError('postmill_not_connected', 'Creating or reading SmartSocial drafts and campaigns from the agent is not connected on this deployment yet.') }
export const unboundPostmillPort: PostmillPort = {
  createDraft: async () => nope(),
  createCampaign: async () => nope(),
  addPlanningEntry: async () => nope(),
  getDraft: async () => nope(),
}

/** What patch 0050's `SmartVideoAgentPortService` offers (organization id first). */
export interface PostmillInProcessServices {
  createDraft(orgId: string, req: unknown): Promise<{ draftId: string; groupId?: string; existing?: boolean }>
  getDraft(orgId: string, draftId: string): Promise<{ id: string; caption: string; videoUrl?: string; status: string } | null>
  createCampaign(orgId: string, req: unknown): Promise<{ id: string; name: string }>
}

export function isPostmillServices(x: unknown): x is PostmillInProcessServices {
  const s = x as Record<string, unknown> | null
  return !!s && typeof s === 'object' && typeof s.createDraft === 'function' && typeof s.getDraft === 'function' && typeof s.createCampaign === 'function'
}

/** Codes the Postmill service uses for a refusal a person can act on. Anything else is reported generically (no internals reach the model). */
const REFUSAL = new Set(['draft_only', 'unknown_field', 'invalid_video_url', 'invalid_caption', 'invalid_title', 'invalid_idempotency_key', 'invalid_integration_ids', 'invalid_campaignId', 'invalid_projectId', 'invalid_date', 'invalid_request', 'invalid_organization'])
const DRAFT_FIELDS = ['videoUrl', 'caption', 'title', 'integrationIds', 'campaignId', 'projectId', 'idempotencyKey'] as const

function mapError(e: unknown, what: string): never {
  const code = (e as { code?: unknown } | null)?.code
  const msg = String((e as { message?: unknown } | null)?.message ?? '')
  if (typeof code === 'string' && REFUSAL.has(code)) throw new ToolUserError(code, msg.slice(0, 300))
  if (/campaign not found/i.test(msg)) throw new ToolUserError('campaign_not_found', 'No campaign with that id for this customer.')
  throw new ToolUserError('postmill_error', `SmartSocial could not ${what}. Nothing was published.`)
}

export function createPostmillPort(svc: PostmillInProcessServices): PostmillPort {
  const org = (actor: { orgId: string }) => {
    if (typeof actor?.orgId !== 'string' || !actor.orgId) throw new ToolUserError('no_auth_context', 'No organization.')
    return actor.orgId
  }
  return {
    async createDraft(actor, req) {
      const orgId = org(actor)
      // Pass the allow-listed fields and nothing else: an extra key (a date, a type) is dropped here and would be refused there.
      const picked: Record<string, unknown> = {}
      for (const k of DRAFT_FIELDS) if ((req as unknown as Record<string, unknown>)[k] !== undefined) picked[k] = (req as unknown as Record<string, unknown>)[k]
      try {
        const out = await svc.createDraft(orgId, picked)
        return { draftId: out.draftId, ...(out.groupId ? { groupId: out.groupId } : {}) }
      } catch (e) { return mapError(e, 'create the draft') }
    },
    async getDraft(actor, draftId) {
      const orgId = org(actor)
      try { return await svc.getDraft(orgId, draftId) } catch (e) { return mapError(e, 'read the draft') }
    },
    async createCampaign(actor, req) {
      const orgId = org(actor)
      try { return await svc.createCampaign(orgId, req) } catch (e) { return mapError(e, 'create the campaign') }
    },
    addPlanningEntry: async () => nope(),
  }
}
