/**
 * Mountable host for the agent spend screen (AgentSpendApprovalPanel) and the browser job runner, for the page that embeds Postmill
 * (SocialPage.js). It builds the host approval client (this app's own endpoint, the customer's own session) and, only when a job is
 * claimed, the existing MuAPI generation adapter on the customer's own key. Nothing here runs without a signed-in customer.
 */
import { useMemo } from 'react'
import { createAgentSpendClient } from '../../../../../services/postmill/host-core/src/client'
import { getApiKey as readStoredApiKey } from '../../lib/authConfig'
import { currentClerkUserId } from '../../../../lib/postmill/channelDiscovery'
import { AgentSpendApprovalPanel } from './AgentSpendApprovalPanel'
import { createAgentJobRunner } from './agentSpendRunner'

export interface AgentSpendHostProps {
  getSessionToken?: () => Promise<string | null | undefined>
  getApiKey?: () => string | null
}

export function AgentSpendHost({ getSessionToken, getApiKey }: AgentSpendHostProps) {
  const { client, runner } = useMemo(() => {
    const key = () => (getApiKey ? getApiKey() : readStoredApiKey()) || null
    const client = createAgentSpendClient({ endpoint: '/.netlify/functions/postmill-approvals', getToken: getSessionToken })
    const runner = createAgentJobRunner({
      client,
      tenantId: () => currentClerkUserId(),
      getApiKey: key,
      // The existing MuAPI generation adapter on the customer's own key. `execute`, not `executePaid`: the host already consumed the authorization when it handed the job over.
      execute: async (plan, authorization) => {
        const { createPostmillHost, currentClerkUserId: uid } = await import('../../../../lib/postmill/postmillHost')
        const userId = uid()
        if (!userId) return { status: 'failed', outputUrls: [], errorCode: 'not_signed_in' }
        const host = createPostmillHost({ userId, mode: 'full', getApiKey: key })
        const res = await host.services.generation!.execute(plan, authorization, { wait: true })
        const row = res.rows[0]
        return { status: row?.status ?? 'failed', outputUrls: row?.outputUrls ?? [], errorCode: res.errors[0]?.code }
      },
    })
    return { client, runner }
  }, [getSessionToken, getApiKey])
  return <AgentSpendApprovalPanel client={client} runner={runner} />
}
