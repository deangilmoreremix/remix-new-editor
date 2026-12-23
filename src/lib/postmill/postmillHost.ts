/**
 * Composition root of the Postmill / MuAPI layer in this host (smartvid.app, remix-new-editor).
 *
 * The shared adapters (services/postmill/muapi, services/postmill/host-core) are identical in both apps; this file is where THIS app's
 * real pieces are plugged in:
 *   publishOne / buildPublishPayload                                   the app's existing publish orchestrator and payload builder (unchanged)
 *   submit / poll / thumbnail deps                                     built on muapi.proxyJson, the route the Social Publish modal already uses
 *   getApiKey                                                          the signed-in person's own MuAPI key (apiKeyManager)
 *   transport                                                          the existing `muapi-proxy` edge function (proxy wire format)
 *   approvals                                                          netlify/functions/postmill-approvals.js (server-signed, single use)
 *   store                                                              localStorage (publish records must survive a reload: duplicate prevention)
 * There is no stub or fake here. Nothing in this module publishes or spends by itself: `publishApproved` needs a server-signed Publish
 * Now approval for the exact content, and `executePaid` needs a server-signed spend authorization for the exact plan.
 *
 * Nothing here was verified against live MuAPI or a live Clerk session (see the change notes).
 */
import { createMuapiServices } from '../../../services/postmill/muapi/src/services'
import type { RunMode } from '../../../services/postmill/muapi/src/planner'
import type { GenerationPlan } from '../../../services/postmill/muapi/src/planner'
import type { KeyValueStore } from '../../../services/postmill/muapi/src/store'
import type { PublishApproval, PublishContent, PublishNowResult } from '../../../services/postmill/muapi/src/publish/types'
import type { SpendAuthorization } from '../../../services/postmill/muapi/src/spend'
import { createApprovalClient, createRemoteRedeemVerifier, type ApprovalClient } from '../../../services/postmill/host-core/src/client'
import { createStorageKeyValueStore } from '../../../services/postmill/host-core/src/browserStore'
import { publishOne } from '../../features/personalization/shared/api/publishOrchestrator'
import { buildPublishPayload } from '../../features/personalization/shared/api/socialPayloads'
import { muapi } from '../muapi'
import { apiKeyManager } from '../apiKeyManager.js'
import { createProxyPublishDeps } from './proxyPublishDeps'
import { currentClerkUserId, readCustomerChannels } from './channelDiscovery'

export const APPROVALS_ENDPOINT = '/.netlify/functions/postmill-approvals'

export { isPostmillApprovalFlowEnabled } from './approvalFlag'
export { createApprovalClient }

export const clerkToken = async (): Promise<string | null> => {
  const clerk = (globalThis as { window?: { Clerk?: { session?: { getToken?: () => Promise<string | null> } } } }).window?.Clerk
  return (await clerk?.session?.getToken?.()) ?? null
}

/** The signed-in Clerk user id: the tenant of every Postmill record and the `approvedBy` of every approval. */
export { currentClerkUserId }

export interface PostmillHostOptions {
  /** Clerk user id (see currentClerkUserId). */
  userId: string
  /** Default `free`: no generation at all. Hybrid / Full only ever run with a spend authorization. */
  mode?: RunMode
  /** MuAPI `external_user_id` the connected social accounts are stored under. Default: the Clerk user id. */
  externalUserId?: string
  getApiKey?: () => string | null | undefined
  approvals?: ApprovalClient
  store?: KeyValueStore
  /** Verify that every destination is a discovered, usable connected account before publishing (unverified against live MuAPI; default off). */
  requireDiscoveredAccounts?: boolean
}


export function createPostmillHost(opts: PostmillHostOptions) {
  const getApiKey = opts.getApiKey ?? (() => apiKeyManager.getMuapiKey())
  const approvals = opts.approvals ?? createApprovalClient({ endpoint: APPROVALS_ENDPOINT, getToken: clerkToken })
  const store = opts.store ?? createStorageKeyValueStore(window.localStorage, `postmill:${opts.userId}:`)
  const verifyApproval = createRemoteRedeemVerifier(approvals)

  const services = createMuapiServices({
    tenantId: opts.userId,
    mode: opts.mode ?? 'free',
    store,
    transport: { kind: 'proxy', getApiKey, proxyUrl: muapi.proxyUrl as string },
    publish: {
      existing: {
        publishOne: publishOne as never,
        buildPublishPayload: buildPublishPayload as never,
        // Submit / poll through the working `muapi-proxy` route (see proxyPublishDeps.ts), not the personalization axios client.
        deps: createProxyPublishDeps({ proxyJson: (endpoint, o, signal) => muapi.proxyJson(endpoint, o, signal) }),
        getApiKey,
      },
      externalUserId: opts.externalUserId ?? opts.userId,
      verifyApproval,
      requireDiscoveredAccounts: opts.requireDiscoveredAccounts ?? false,
    },
  })

  return {
    tenantId: opts.userId,
    /** generation / publish / socialProviders / transport / mediaCapability, exactly as createMuapiServices returns them. */
    services,
    approvals,
    verifyApproval,
    /**
     * AG-01: the customer's connected MuAPI accounts as the `channels.snapshot` the Postmill bridge sends (ids, platforms, names;
     * never the key). Built on THIS host's `services.transport`, the same `external_user_id` the publish adapter uses and the same
     * `getApiKey`. No key = `no_key` with no network call. Read-only: it lists, it never connects, publishes or spends.
     */
    discoverChannels(signal?: AbortSignal) {
      return readCustomerChannels({ transport: services.transport, externalUserId: opts.externalUserId ?? opts.userId, getApiKey, signal })
    },
    /**
     * Publish Now with a server-signed approval. MuAPI checks the approval against THIS content (human, window, exact hash,
     * platforms) and then asks the server to verify the signature and consume it, so it works once. The trigger is always
     * `publish_now_ui`; nothing here can be reached by a calendar, schedule or timer.
     */
    publishApproved(content: PublishContent, approval: PublishApproval, signal?: AbortSignal): Promise<PublishNowResult> {
      if (!services.publish) throw new Error('Publishing is not configured.')
      return services.publish.publishNow({ content, approval, trigger: { source: 'publish_now_ui' }, signal })
    },
    /** Run a paid plan under a server-signed spend authorization: the server consumes it (once), then the adapter validates it again. */
    async executePaid(plan: GenerationPlan, authorization: SpendAuthorization, opts2: Parameters<typeof services.generation.execute>[2] = {}) {
      if (!(await approvals.redeem('spend', authorization))) throw new Error('The spend authorization was already used, expired, or was not issued to you. Approve it again.')
      return services.generation.execute(plan, authorization, opts2)
    },
  }
}
export type PostmillHost = ReturnType<typeof createPostmillHost>
