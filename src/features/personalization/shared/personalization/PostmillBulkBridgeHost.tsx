/**
 * Host side of the Postmill Bulk Create "Personalized video" output, as a mountable React component.
 *
 * Mount it ONLY on the page that embeds Postmill (SocialPage.js). While mounted it listens for the Postmill dialog's
 * messages (`startHostBridge`, services/postmill/bridge/src/hostAdapters.ts), mints the short-lived render token from this
 * app's own backend, offers the customer's saved videos as masters (postmillMasters.ts), renders rows one at a time with the
 * existing in-browser engine and uploads each finished MP4 through `uploadPersonalizationAsset`, so only https URLs go back
 * to Postmill. On unmount it detaches the listener and releases any blob URLs.
 *
 * It renders one small status line and nothing else. It never starts when the build has no bridge key / origins.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { isSpendAuthorization, isSpendRefusedCode, type ActionApprovalPayload, type ActionRequestPayload, type BridgeAppId, type PublishApprovalPayload, type PublishRequestPayload, type SpendAuthorization, type SpendRefusedCode } from '../../../../../services/postmill/bridge/src/protocol'
import { packNativeActionApproval, unpackNativeActionRequest, type WireActionKind } from '../../../../../services/postmill/muapi/src/publish/nativeActionWire'
import PostmillApprovalDialog from '../../../../../components/modals/PostmillApprovalDialog.jsx'
import type { HostVerifierConfig } from '../../../../../services/postmill/bridge/src/verifier'
import type { startHostBridge as StartHostBridge, HostBridgeOptions } from '../../../../../services/postmill/bridge/src/hostAdapters'
import { getApiKey as readStoredApiKey } from '../../lib/authConfig'
import { isMuapiChannelIdentifier } from '../../../../../services/postmill/muapi/src/publish/muapiPublish'
import { publishMuapiNative, type MuapiNativeDeps } from '../../../../lib/postmill/muapiNativePublish'
import { loadMasterCatalog, type PostmillMasterCatalog } from './postmillMasters'
import { POSTMILL_BRIDGE_APP_ID, POSTMILL_BRIDGE_TOKEN_ENDPOINT, bridgeConfigFromEnv, paidGenerationFromEnv } from './postmillBridgeConfig'
import { createSpendSettler, type SpendSettler } from './bulkSpendSettle'
import { createBulkGenerate, createStorageGenerationCache, type GenerationKind, type GenerationProvider, type ModelCatalogLike } from './bulkGeneration'
import { bulkGenerationApprovals, recordServerAnswer, type ApprovalStore } from './bulkGenerationApproval'
import { BulkGenerationApprovalPanel } from './BulkGenerationApprovalPanel'
import type { DurableBridgeOptions } from './postmillDurableBridge'
import { createDefaultBatchStore, type BatchStore } from './bulkBatchStore'
import { BulkBatchPanel, type BatchPanelEngine } from './BulkBatchPanel'
import { createSaveBulkProjects, openBulkProject } from './bulkProjects'

export type PostmillBridgeStatus = 'starting' | 'ready' | 'no-masters' | 'not-configured' | 'error'

/** localStorage, or null where it is blocked (private mode, sandboxed frame). */
const safeStorage = (): Storage | null => { try { return window.localStorage } catch { return null } }

export interface IssuedBridgeToken { token: string; expiresAt: number; spend?: SpendAuthorization; spendRefused?: SpendRefusedCode }
export interface TokenRequest { appId: BridgeAppId; origin: string; batchId: string }

/** `issueToken` for the bridge: asks this app's backend, authenticated as the signed-in customer. Only token + expiry come back. */
export function createTokenIssuer(o: {
  endpoint: string
  getSessionToken?: () => Promise<string | null | undefined>
  fetchImpl?: typeof fetch
  /** Hybrid / Full: the limits the person approved for the next batch. Only a REQUEST: the server clamps it, or refuses, and signs the result. */
  getSpend?: () => { maxJobs: number; maxSpendUsd: number } | null
  /** Called after a token request that carried a spend request, with what the server answered (signed amounts, or why it signed none). Display only. */
  onSpendAnswer?: (answer: { spend?: SpendAuthorization; spendRefused?: SpendRefusedCode }) => void
  /**
   * Run before a token request that asks for paid generation: settles what earlier batches left reserved (bulkSpendSettle.ts), so the reservation
   * of the new one is checked against the real total. Best effort and bounded (4 s); a failure never blocks the token.
   */
  beforeSpendRequest?: () => Promise<void>
}): (req: TokenRequest) => Promise<IssuedBridgeToken> {
  return async (req) => {
    if (o.beforeSpendRequest && o.getSpend?.()) {
      try { await Promise.race([o.beforeSpendRequest(), new Promise<void>((resolve) => setTimeout(resolve, 4000))]) } catch { /* the token must still be issued */ }
    }
    const session = await o.getSessionToken?.()
    const spend = o.getSpend?.() ?? null
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (session) headers.Authorization = `Bearer ${session}`
    const res = await (o.fetchImpl ?? fetch)(o.endpoint, {
      method: 'POST', headers, credentials: 'same-origin',
      // Only what the server needs to bind the token. The customer is whoever the session says, never a field here.
      body: JSON.stringify({ appId: req.appId, origin: req.origin, batchId: req.batchId, ...(spend ? { spend } : {}) }),
    })
    if (!res.ok) throw new Error(`token endpoint answered ${res.status}`)
    const body = await res.json().catch(() => null) as { token?: unknown; expiresAt?: unknown; spend?: unknown; spendRefused?: unknown } | null
    if (!body || typeof body.token !== 'string' || typeof body.expiresAt !== 'number') throw new Error('token endpoint answered with an unexpected body')
    // The spend authorization is what the SERVER signed into the token (it echoes it so the dialog can show the limits); a malformed one is dropped.
    const spendOut = isSpendAuthorization(body.spend) ? body.spend : undefined
    // `spendRefused` is only the reason code for "no authorization" (a spend cap was reached); an unknown code is dropped.
    const refusedOut = !spendOut && isSpendRefusedCode(body.spendRefused) ? body.spendRefused : undefined
    if (spend) o.onSpendAnswer?.({ ...(spendOut ? { spend: spendOut } : {}), ...(refusedOut ? { spendRefused: refusedOut } : {}) })
    return { token: body.token, expiresAt: body.expiresAt, ...(spendOut ? { spend: spendOut } : {}), ...(refusedOut ? { spendRefused: refusedOut } : {}) }
  }
}

export interface PostmillBulkBridgeHostProps {
  /** The signed-in customer's session token (Clerk) for the token endpoint. Omit where a session cookie authenticates instead. */
  getSessionToken?: () => Promise<string | null | undefined>
  appId?: BridgeAppId
  /** Verifier configuration; undefined = from this build's env, null = not configured (bridge stays off). */
  config?: HostVerifierConfig | null
  tokenEndpoint?: string
  loadCatalog?: () => Promise<PostmillMasterCatalog>
  /** The customer's own storage key for uploads (never sent over the bridge). Default: the key saved in Settings. */
  getApiKey?: () => string | null
  /**
   * Opt-in: keep every batch and finished MP4 in the browser batch store and let a reloaded page resume (postmillDurableBridge.ts).
   * Off by default, which keeps the in-memory bridge of hostAdapters.ts. Ignored when `startBridge` is given.
   */
  durable?: boolean | DurableBridgeOptions
  /**
   * One editable SmartVideo project per row, through the app's saved-project store (bulkProjects.ts). Default: the real one. `false` turns
   * it off (the batch then has videos only). Never renders or pays for anything.
   */
  saveProjects?: HostBridgeOptions['saveProjects'] | false
  /** Opens one saved project in the editor from the batch panel (default: the personalization editor, `openBulkProject`). */
  openProject?: (projectId: string) => void
  /**
   * AG-01: answers Postmill's `channels.request` with the customer's connected MuAPI accounts (ids, platforms, names; never the key).
   * Default: the signed-in customer's own key and Clerk id through the `muapi-proxy` route (src/lib/postmill/channelDiscovery.ts), read
   * only when Postmill asks. No key saved = `no_key`, no network call.
   */
  discoverChannels?: HostBridgeOptions['discoverChannels']
  /**
   * PUB-02: answers Postmill's `publish.request` for a native (Bluesky) post. Default: shows the existing approval dialog
   * (kind "native-publish") and, when the person presses the button, returns the approval that this app's approvals endpoint signed
   * for the signed-in customer. Declining or closing the dialog answers `declined`. Nothing is published from here.
   */
  requestNativePublish?: HostBridgeOptions['requestNativePublish']
  /** PORT-FIX-02 phase 2c: answers Postmill's `action.request` (approved remote delete of ONE post). Default: the same approval dialog, kind `native-action`. */
  requestNativeAction?: HostBridgeOptions['requestNativeAction']
  /** Test seam for the default dialog: the approval client and the signed-in user id (default: the real ones, loaded when first needed). */
  nativePublishDeps?: () => Promise<{ client: NativeApprovalClientLike; userId: string | null }>
  /** PORT-FIX-01 test seam: the MuAPI publishing pieces used after the person approves a `muapi-*` post. */
  muapiPublishDeps?: (hostApp: string, userId: string | null, getApiKey?: () => string | null) => Promise<MuapiNativeDeps>
  /**
   * Hybrid / Full AI. `true` binds the real MuAPI client and model catalog (bulkGenerationBinding.ts); an object injects them (tests, QA).
   * Default: `paidGenerationFromEnv()`, which is off unless the build sets it. When on, the host shows the approval panel and offers the
   * paid modes only if the person approved a request AND the server signed a spend authorization into the token. Free mode is unaffected.
   */
  generation?: boolean | { catalog: ModelCatalogLike; provider: GenerationProvider | null; store?: ApprovalStore }
  /** Test seam; default loads the real bridge lazily so the render engine is only fetched on the page that needs it. */
  startBridge?: typeof StartHostBridge
  fetchImpl?: typeof fetch
  onStatus?: (status: PostmillBridgeStatus) => void
}

/** PORT-FIX-01: the host's MuAPI publishing pieces (default: the real adapter with the customer's own key; tests inject fakes). */
async function loadMuapiPublishDeps(hostApp: string, userId: string | null, getApiKey?: () => string | null): Promise<MuapiNativeDeps> {
  const host = await import('../../../../lib/postmill/postmillHost')
  const key = () => (getApiKey ? getApiKey() : readStoredApiKey()) || null
  const h = host.createPostmillHost({ userId: userId ?? '', getApiKey: key })
  return {
    hostApp,
    userId,
    discoverChannels: (signal) => h.discoverChannels(signal),
    approvePublish: (content) => h.approvals.approvePublish(content),
    publishApproved: (content, approval, signal) => h.publishApproved(content, approval, signal),
  }
}

export interface NativeApprovalClientLike {
  approveNativePublish(content: Record<string, unknown>, extra?: { contentHash?: string; display?: { accountName?: string; accountHandle?: string } }): Promise<{ approval: Record<string, unknown> & { contentHash?: string }; summary?: unknown }>
  approveNativeDelete?(content: Record<string, unknown>, extra?: { contentHash?: string; display?: { accountName?: string; accountHandle?: string } }): Promise<{ approval: Record<string, unknown> & { contentHash?: string }; summary?: unknown }>
}

interface PendingNativeAction {
  req: ActionRequestPayload
  client: NativeApprovalClientLike
  userId: string | null
  finish: (answer: ActionApprovalPayload) => void
}

/** PORT-FIX-02 phase 2a (patch 0071): one reply or one like on a comment of a native channel (merged into the interface above). */
export interface NativeApprovalClientLike {
  approveNativeReply?(content: Record<string, unknown>, extra?: { contentHash?: string; display?: { accountName?: string; accountHandle?: string } }): Promise<{ approval: Record<string, unknown> & { contentHash?: string }; summary?: unknown }>
  approveNativeLike?(content: Record<string, unknown>, extra?: { contentHash?: string; display?: { accountName?: string; accountHandle?: string } }): Promise<{ approval: Record<string, unknown> & { contentHash?: string }; summary?: unknown }>
}

interface PendingNativePublish {
  /** Set when the `publish.request` is a packed reply or like (nativeActionWire.ts): the dialog shows that action, not a post. */
  wire?: { kind: WireActionKind; content: Record<string, unknown> }
  req: PublishRequestPayload
  client: NativeApprovalClientLike
  userId: string | null
  finish: (answer: PublishApprovalPayload) => void
}

async function loadNativePublishDeps(): Promise<{ client: NativeApprovalClientLike; userId: string | null }> {
  const host = await import('../../../../lib/postmill/postmillHost')
  return { client: host.createApprovalClient({ endpoint: host.APPROVALS_ENDPOINT, getToken: host.clerkToken }) as unknown as NativeApprovalClientLike, userId: host.currentClerkUserId() }
}

interface PaidGeneration { catalog: ModelCatalogLike; provider: GenerationProvider | null; store: ApprovalStore; modelIds?: Record<GenerationKind, string[]> }

/** Null = this build does not offer Hybrid / Full AI (the default). */
async function resolvePaidGeneration(option: PostmillBulkBridgeHostProps['generation'], getKey: () => string | null): Promise<PaidGeneration | null> {
  if (!(option === undefined ? paidGenerationFromEnv() : !!option)) return null
  if (typeof option === 'object') return { catalog: option.catalog, provider: option.provider, store: option.store ?? bulkGenerationApprovals }
  const binding = await import('./bulkGenerationBinding')
  return { catalog: binding.muapiCatalog, provider: binding.createMuapiProvider(getKey), store: bulkGenerationApprovals, modelIds: binding.muapiModelIds }
}

const LINES: Record<PostmillBridgeStatus, string> = {
  starting: 'Getting video rendering ready for Bulk Create…',
  ready: 'Bulk Create can render personalized videos here. Keep this tab open while a batch runs; if you reload it, a batch you started carries on from where it stopped.',
  'no-masters': 'Bulk Create video output needs a saved personalized video to copy. Make one in Personalizer first, then reload.',
  'not-configured': 'Personalized video output for Bulk Create is not set up on this site yet.',
  error: 'Could not get video rendering ready for Bulk Create.',
}

export function PostmillBulkBridgeHost(props: PostmillBulkBridgeHostProps) {
  const [status, setStatus] = useState<PostmillBridgeStatus>('starting')
  const latest = useRef(props)
  latest.current = props
  const [pendingPublish, setPendingPublish] = useState<PendingNativePublish | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingNativeAction | null>(null)
  const [paid, setPaid] = useState<PaidGeneration | null>(null)
  // Durable batches: one store shared by the bridge (which writes it) and the batch panel (which reads it).
  const [durableStore, setDurableStore] = useState<BatchStore | null>(null)
  const [engine, setEngine] = useState<BatchPanelEngine | null>(null)
  // One approval dialog at a time (the runner also refuses a second `publish.request` while one is open).
  const requestNativePublish = useCallback<NonNullable<HostBridgeOptions['requestNativePublish']>>(
    async (req, ctx) => {
      const custom = latest.current.requestNativePublish
      if (custom) return custom(req, ctx)
      const deps = await (latest.current.nativePublishDeps ?? loadNativePublishDeps)()
      return new Promise<PublishApprovalPayload>((resolve) => {
        const finish = (answer: PublishApprovalPayload) => { ctx.signal.removeEventListener('abort', onAbort); setPendingPublish(null); resolve(answer) }
        const onAbort = () => finish({ outcome: 'failed', code: 'timeout', message: 'The approval timed out. Nothing was approved.' })
        if (ctx.signal.aborted) return onAbort()
        ctx.signal.addEventListener('abort', onAbort)
        // PORT-FIX-02 phase 2a (patch 0071): a reply or a like arrives in the post-shaped request (no bridge change); the dialog shows ONE comment action.
        const un = unpackNativeActionRequest(req.content)
        setPendingPublish({ req, client: deps.client, userId: deps.userId, finish, ...(un ? { wire: { kind: un.kind, content: un.raw as unknown as Record<string, unknown> } } : {}) })
      })
    },
    []
  )
  // PORT-FIX-02 phase 2c: the same single dialog for the approved remote delete of ONE post (the runner shares its one-open-dialog rule).
  const requestNativeAction = useCallback<NonNullable<HostBridgeOptions['requestNativeAction']>>(
    async (req, ctx) => {
      const custom = latest.current.requestNativeAction
      if (custom) return custom(req, ctx)
      const deps = await (latest.current.nativePublishDeps ?? loadNativePublishDeps)()
      return new Promise<ActionApprovalPayload>((resolve) => {
        const finish = (answer: ActionApprovalPayload) => { ctx.signal.removeEventListener('abort', onAbort); setPendingAction(null); resolve(answer) }
        const onAbort = () => finish({ outcome: 'failed', code: 'timeout', message: 'The approval timed out. Nothing was approved.' })
        if (ctx.signal.aborted) return onAbort()
        ctx.signal.addEventListener('abort', onAbort)
        setPendingAction({ req, client: deps.client, userId: deps.userId, finish })
      })
    },
    []
  )
  const appId = props.appId ?? POSTMILL_BRIDGE_APP_ID

  useEffect(() => {
    let cancelled = false
    let stop: (() => void) | null = null
    let flushTimer: ReturnType<typeof setInterval> | null = null
    const update = (s: PostmillBridgeStatus) => { if (!cancelled) { setStatus(s); latest.current.onStatus?.(s) } }
    ;(async () => {
      const p = latest.current
      const config = p.config === undefined ? bridgeConfigFromEnv(appId) : p.config
      if (!config) return update('not-configured')
      try {
        const catalog = await (p.loadCatalog ?? loadMasterCatalog)()
        if (cancelled) return
        const generation = await resolvePaidGeneration(p.generation, () => (latest.current.getApiKey ? latest.current.getApiKey() : readStoredApiKey()) || null)
        if (cancelled) return
        setPaid(generation)
        // Hybrid / Full: what a batch did not spend is given back to the daily total when the batch's paid step is over (bulkSpendSettle.ts).
        const settler: SpendSettler | null = generation ? createSpendSettler({
          endpoint: p.tokenEndpoint ?? POSTMILL_BRIDGE_TOKEN_ENDPOINT,
          getSessionToken: () => (latest.current.getSessionToken ? latest.current.getSessionToken() : Promise.resolve(null)),
          fetchImpl: p.fetchImpl,
          storage: typeof window !== 'undefined' ? safeStorage() : null,
        }) : null
        if (settler) { void settler.flush(); flushTimer = setInterval(() => { void settler.flush() }, 60_000) }
        const saveProjects = p.saveProjects === false ? undefined : (p.saveProjects ?? createSaveBulkProjects({ fetchImpl: p.fetchImpl }))
        let store: BatchStore | null = null
        const start = p.startBridge ?? (p.durable
          ? await (async () => {
            const { startDurableHostBridge } = await import('./postmillDurableBridge')
            const given = p.durable === true ? {} : p.durable as DurableBridgeOptions
            store = given.store ?? createDefaultBatchStore()
            // A batch that was running when the page was reloaded carries on here (no dialog is needed: the strip below shows it).
            const durable: DurableBridgeOptions = { reattach: (meta) => ({ source: null, origin: meta.origin }), ...given, store }
            return ((opts, win) => startDurableHostBridge(opts, durable, win)) as typeof StartHostBridge
          })()
          : (await import('../../../../../services/postmill/bridge/src/hostAdapters')).startHostBridge)
        if (cancelled) return
        stop = start({
          saveProjects,
          verifier: config,
          issueToken: createTokenIssuer({
            endpoint: p.tokenEndpoint ?? POSTMILL_BRIDGE_TOKEN_ENDPOINT,
            getSessionToken: () => (latest.current.getSessionToken ? latest.current.getSessionToken() : Promise.resolve(null)),
            fetchImpl: p.fetchImpl,
            getSpend: generation ? () => generation.store.get()?.spend ?? null : undefined,
            onSpendAnswer: generation ? (answer) => {
              recordServerAnswer(generation.store, answer)
              if (answer.spend?.authorizationId) settler?.open({ authorizationId: answer.spend.authorizationId, maxSpendUsd: answer.spend.maxSpendUsd })
            } : undefined,
            beforeSpendRequest: settler ? () => settler.flush() : undefined,
          }),
          // Hybrid / Full: the ledger-backed hook. It runs only for a batch whose verified token carries a spend authorization.
          generate: generation ? createBulkGenerate({ getApproved: () => generation.store.get()?.request ?? null, catalog: generation.catalog, provider: generation.provider, cache: createStorageGenerationCache(typeof window !== 'undefined' ? safeStorage() : null), ...(settler ? { settle: settler } : {}) }) : undefined,
          masters: catalog.masters,
          resolveMaster: (masterId) => catalog.resolve(masterId),
          getApiKey: () => (latest.current.getApiKey ? latest.current.getApiKey() : readStoredApiKey()) || null,
          requestNativePublish,
          requestNativeAction,
          discoverChannels: p.discoverChannels ?? (async (signal) => {
            const { createBrowserChannelDiscovery } = await import('../../../../lib/postmill/channelDiscovery')
            return createBrowserChannelDiscovery()(signal)
          }),
        })
        setDurableStore(store)
        setEngine((stop as unknown as { engine?: BatchPanelEngine } | null)?.engine ?? null)
        update(catalog.masters.length > 0 ? 'ready' : 'no-masters')
      } catch {
        update('error')
      }
    })()
    return () => { cancelled = true; if (flushTimer) clearInterval(flushTimer); stop?.(); stop = null; setEngine(null); setDurableStore(null) }
  }, [appId, props.config, requestNativePublish, requestNativeAction])

  // Free videos are stored and delivered without a MuAPI key (the uploader accepts none). A key is needed only for Hybrid and Full, which
  // generate media with AI: say so only when this build offers them.
  const needsKey = status === 'ready' && !!paid && !(props.getApiKey ? props.getApiKey() : readStoredApiKey())
  const openProject = (id: string) => { if (props.openProject) props.openProject(id); else void openBulkProject(id) }
  return (
    <div data-postmill-bridge-status={status} role="status" aria-live="polite" style={{ fontSize: 12.5, color: '#a1a1aa' }}>
      {LINES[status]}
      {needsKey ? ' Free videos need no key. Hybrid and Full AI modes need your MuAPI key: add it in Settings.' : ''}
      {durableStore && <BulkBatchPanel store={durableStore} engine={engine} onOpenProject={openProject} />}
      {paid && <BulkGenerationApprovalPanel catalog={paid.catalog} modelIds={paid.modelIds} store={paid.store} />}
      {pendingAction && (
        <PostmillApprovalDialog
          open
          kind="native-action"
          action={pendingAction.req.action}
          userId={pendingAction.userId}
          content={pendingAction.req.content}
          expectedHash={pendingAction.req.contentHash}
          display={pendingAction.req.display}
          client={pendingAction.client as never}
          onCancel={() => pendingAction.finish({ outcome: 'declined' })}
          onApproved={({ approval }: { approval: unknown }) => pendingAction.finish({ outcome: 'approved', approval: approval as Record<string, unknown> })}
        />
      )}
      {pendingPublish?.wire && (
        <PostmillApprovalDialog
          open
          kind="native-comment-action"
          action={pendingPublish.wire.kind}
          userId={pendingPublish.userId}
          content={pendingPublish.wire.content}
          expectedHash={pendingPublish.req.contentHash}
          display={pendingPublish.req.display}
          client={pendingPublish.client}
          onCancel={() => pendingPublish.finish({ outcome: 'declined' })}
          onApproved={({ approval }: { approval: Record<string, unknown> }) => {
            const packed = packNativeActionApproval(approval)
            pendingPublish.finish(packed ? { outcome: 'approved', approval: packed } : { outcome: 'failed', code: 'approval_malformed', message: 'The approval could not be sent. Nothing was approved.' })
          }}
        />
      )}
      {pendingPublish && !pendingPublish.wire && (
        <PostmillApprovalDialog
          open
          kind="native-publish"
          userId={pendingPublish.userId}
          content={pendingPublish.req.content}
          expectedHash={pendingPublish.req.contentHash}
          display={pendingPublish.req.display}
          client={pendingPublish.client}
          onCancel={() => pendingPublish.finish({ outcome: 'declined' })}
          onApproved={({ approval }: { approval: Record<string, unknown> }) => {
            const answer = { outcome: 'approved' as const, approval }
            const req = pendingPublish.req
            // PORT-FIX-01: a `muapi-*` channel is published here, through the MuAPI adapter, before Postmill is told it may record it.
            if (!isMuapiChannelIdentifier(req.content?.provider)) return pendingPublish.finish(answer)
            void (async () => {
              try {
                const deps = await (latest.current.muapiPublishDeps ?? loadMuapiPublishDeps)(appId, pendingPublish.userId, latest.current.getApiKey)
                const out = await publishMuapiNative(req as never, deps)
                pendingPublish.finish(out.ok ? answer : { outcome: 'failed', code: out.code, message: out.message })
              } catch {
                pendingPublish.finish({ outcome: 'failed', code: 'publish_failed', message: 'MuAPI did not publish the post.' })
              }
            })()
          }}
        />
      )}
    </div>
  )
}

export default PostmillBulkBridgeHost
