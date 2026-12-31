/**
 * Composition root for the SmartVideo agent tools inside Postmill's backend (hook patch 0003).
 *
 *   SMARTVIDEO_AGENT_TOOLS_MODULE=<path to the built entry that calls createHostAgentTools(...)>
 *
 * Postmill `import()`s that module and calls `createSmartVideoTools({ createTool })`. Everything the tools need from the outside is
 * bound HERE and nowhere else, and every binding fails closed:
 *
 *   smartvideoFor   -> the host app's own API as the signed-in customer (fixed routes, per-actor bearer token)     [smartvideoHttp.ts]
 *   entitlements    -> `checkFeature`; with none configured every feature is DENIED
 *   approvals       -> the host approval store (durable, atomic single use): `consume` and `findApprovedSpend`
 *   muapi           -> planner / adapter over the CUSTOMER'S OWN key (`transportFor`); no key = nothing generated    [muapiPort.ts]
 *   projects        -> the host's bulkVideoFactory and saved-project store (passed in: they live in each host app)
 *   postmill        -> Postmill's own services: the in-process `SmartVideoAgentPortService` that patch 0050 passes to `createSmartVideoTools` as
 *                      `postmill` (draft, campaign, draft read; see postmillPort.ts). Without it, `cfg.postmill` (the refusing port in production).
 *   verifyCompletedVideo -> a draft's video must be a file in this customer's library or on one of their Video Pages
 *
 * There is no publishing port and no publishing tool: publishing stays with the host-signed approval gate and MuAPI.
 */
import { createSmartVideoToolBundle, type SmartVideoToolBundle } from '../../agent-tools/registry'
import { DEFAULT_MAX_SPEND_USD_PER_CALL, FEATURES, type ActorRef, type EntitlementsPort, type MuapiPort, type PostmillPort, type ProjectsPort, type SmartVideoToolDeps } from '../../agent-tools/ports'
import type { ApprovalStore, CreateToolFn, SpendAuthorization } from '../../agent-tools/types'
import { createSmartVideoHttpFor, type SmartVideoHttpConfig } from './smartvideoHttp'
import { createPostmillPort, isPostmillServices } from './postmillPort'

/** The slice of host-core's `createApprovalStore(...)` the tools use. */
export interface HostSpendApprovals {
  consume(kind: 'spend', doc: SpendAuthorization): Promise<boolean>
  findApprovedSpend(userId: string, planHash: string): Promise<SpendAuthorization | null>
}

export interface HostAgentToolsConfig {
  smartvideo: Pick<SmartVideoHttpConfig, 'baseUrl' | 'mintActorToken' | 'fetchImpl' | 'timeoutMs' | 'allowInsecureLocalhost'>
  approvals: HostSpendApprovals
  projects: ProjectsPort
  postmill: PostmillPort
  muapi: MuapiPort
  /** Whether this customer may use a feature (one of `FEATURES`). Omitted = every feature denied. */
  checkFeature?(actor: ActorRef, feature: string): Promise<{ allowed: boolean; reason?: string }>
  maxSpendUsdPerCall?: number
  /** Postmill user -> host customer (see SmartVideoToolDeps.resolveActor). Production binds it; omit only where the ids already agree. */
  resolveActor?: SmartVideoToolDeps['resolveActor']
  audit?: SmartVideoToolDeps['audit']
  resolveHost?: SmartVideoToolDeps['resolveHost']
  /** Clock, for tests. Production uses the system clock. */
  now?: () => number
}

const KNOWN_FEATURES = new Set<string>(Object.values(FEATURES))

/** Proof a draft's video is the customer's own: its exact URL is in their asset library or on one of their Video Pages. */
export function createVideoVerifier(smartvideoFor: SmartVideoToolDeps['smartvideoFor']) {
  const strip = (u: unknown) => (typeof u === 'string' ? u.trim() : '')
  return async (actor: ActorRef, videoUrl: string): Promise<boolean> => {
    const http = smartvideoFor(actor)
    const want = strip(videoUrl)
    if (!want) return false
    const lib = await http.request({ method: 'GET', path: '/api/assets/library', query: { kind: 'video', limit: 200 } })
    if (lib.status === 200 && Array.isArray((lib.body as any)?.assets) && (lib.body as any).assets.some((a: any) => strip(a?.url) === want)) return true
    const pages = await http.request({ method: 'GET', path: '/api/landing-pages' })
    return pages.status === 200 && Array.isArray((pages.body as any)?.pages) && (pages.body as any).pages.some((p: any) => strip(p?.video_url) === want)
  }
}

export function buildHostDeps(cfg: HostAgentToolsConfig, createTool?: CreateToolFn, postmillServices?: unknown): SmartVideoToolDeps {
  for (const k of ['approvals', 'projects', 'postmill', 'muapi', 'smartvideo'] as const) if (!cfg?.[k]) throw new Error(`SmartVideo host agent tools: missing "${k}"`)
  const smartvideoFor = createSmartVideoHttpFor(cfg.smartvideo)
  const entitlements: EntitlementsPort = {
    async check(actor, feature) {
      if (!KNOWN_FEATURES.has(feature) || !cfg.checkFeature) return { allowed: false, reason: 'no entitlement check is configured' }
      return cfg.checkFeature(actor, feature)
    },
  }
  const approvals: ApprovalStore = { consume: (kind, doc) => cfg.approvals.consume(kind, doc) }
  const cap = cfg.maxSpendUsdPerCall ?? DEFAULT_MAX_SPEND_USD_PER_CALL
  if (!(cap > 0) || !Number.isFinite(cap)) throw new Error('SmartVideo host agent tools: maxSpendUsdPerCall must be a positive number')
  return {
    smartvideoFor, projects: cfg.projects, postmill: isPostmillServices(postmillServices) ? createPostmillPort(postmillServices) : cfg.postmill, muapi: cfg.muapi, entitlements, approvals,
    findApprovedSpend: (actor, planHash) => cfg.approvals.findApprovedSpend(actor.userId, planHash),
    verifyCompletedVideo: createVideoVerifier(smartvideoFor),
    maxSpendUsdPerCall: cap, resolveActor: cfg.resolveActor, audit: cfg.audit, resolveHost: cfg.resolveHost, now: cfg.now, createTool,
  }
}

/** What Postmill's hook calls: `createSmartVideoTools({ createTool })` returns `{ tools, policies, assignment }`. */
export function createHostAgentTools(cfg: HostAgentToolsConfig): (args: { createTool: CreateToolFn; postmill?: unknown }) => Promise<SmartVideoToolBundle> {
  // Validate once at module load so a bad configuration stops the backend from booting instead of registering half a set.
  buildHostDeps(cfg)
  return async ({ createTool, postmill }) => createSmartVideoToolBundle(buildHostDeps(cfg, createTool, postmill))
}
