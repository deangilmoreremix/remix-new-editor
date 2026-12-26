/**
 * The `postmill` port: NOT bound to a service in this slice. Every method refuses with a clear tool error, so the four Postmill
 * tools (draft, campaign, planning note, draft read) answer "not connected" instead of pretending. Why it is not bound: Postmill's
 * services are reachable from a hook module only through its public API (an organization API key, which this process cannot mint) or
 * through new Postmill code (a numbered patch 0050-0052 with its own build and tests). Neither was done here; see
 * docs/postmill/AGENT_TOOLS_HOOK.md, "Slice D", open item "postmill port".
 */
import { ToolUserError } from '../../agent-tools/permissions'
import type { PostmillPort } from '../../agent-tools/ports'

const nope = (): never => { throw new ToolUserError('postmill_not_connected', 'Creating or reading Postmill drafts and campaigns from the agent is not connected on this deployment yet.') }
export const unboundPostmillPort: PostmillPort = {
  createDraft: async () => nope(),
  createCampaign: async () => nope(),
  addPlanningEntry: async () => nope(),
  getDraft: async () => nope(),
}
