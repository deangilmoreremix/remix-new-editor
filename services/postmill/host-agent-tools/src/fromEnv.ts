/**
 * The production composition root, built from the environment of the Postmill backend process. A per-host entry file (remix-new-editor:
 * tools/postmill-agent-tools/entry.ts, OpenHiggsBolt: tools/postmill-agent-tools/entry.ts) supplies the few things that live in each
 * app's own source (its `buildFactoryProjects`, its saved-project row converter, its app id) and the database client; this function
 * binds the rest. A bad or missing setting THROWS at module load, so the Postmill backend does not boot with half a tool set
 * (the hook turns a failed import into a failed boot, patch 0003).
 *
 * Environment (names only; no value in the repo):
 *   SMARTVIDEO_HOST_BASE_URL              https origin of the host app (https://smartvid.app / https://go.smartvid.app)
 *   POSTMILL_AGENT_ACTOR_PRIVATE_KEY      Ed25519 PKCS8 PEM, DEDICATED to this (never the bridge or SSO key). The host holds the public half.
 *   POSTMILL_AGENT_ACTOR_ORIGIN           this Postmill service's own https origin (the origin the actor token is bound to)
 *   DATABASE_URL                          used by the entry to open the pool (runtime role, `postmill` schema); not read here
 *   POSTMILL_AGENT_PAID_GENERATION=1      allow agents to PROPOSE paid generations (the host also needs the ledger caps, see host-core config.ts)
 *   POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL hard ceiling per paid request (default 5)
 *   POSTMILL_AGENT_PROJECT_STORE=1        bind saveFactoryProjects / existingProjectIds over the host's saved-project routes; set ONLY once the host
 *                                         accepts the actor token on `GET` and `POST /api/personalization/project` (it does not yet)
 * No MuAPI key, no Clerk secret, no Supabase service key and no approval signing key is read or needed here.
 */
import { createActorTokenMinter, hostUserFromProviderId } from '../../host-core/src/actorToken'
import type { BridgeAppId } from '../../bridge/src/protocol'
import type { BuildFactoryProjectsFn } from '../../agent-tools/ports'
import { DEFAULT_MAX_SPEND_USD_PER_CALL } from '../../agent-tools/ports'
import type { SpendAuthorization } from '../../agent-tools/types'
import { createHostAgentTools, type HostAgentToolsConfig } from './module'
import { bindMuapiPort } from './muapiPort'
import { createEntitlementChecker } from './entitlements'
import { createProjectsPort } from './projectsPort'
import { unboundPostmillPort } from './postmillPort'
import { createPgAgentWriters, type SqlClient } from './pgAgentStores'
import { createSmartVideoHttpFor } from './smartvideoHttp'

type Env = Record<string, string | undefined>

export interface EntryDeps {
  env: Env
  appId: BridgeAppId
  /** node-postgres `Pool` (or any `query(text, params)`), connected as the Postmill runtime role. */
  sql: SqlClient
  /** The host app's own `buildFactoryProjects` (bulkVideoFactory.ts). */
  buildFactoryProjects: BuildFactoryProjectsFn
  /** The host app's own `projectToMaster(projectStateFromRow(row))`. */
  rowToMaster(row: unknown): unknown | null
  now?: () => number
  fetchImpl?: HostAgentToolsConfig['smartvideo']['fetchImpl']
}

/** The Postmill user's host identity (`<app>:<Clerk id>`), only for a member of that organization. */
export function createHostUserResolver(sql: SqlClient, appId: BridgeAppId) {
  return async (actor: { orgId: string; userId: string }): Promise<string | null> => {
    const res = await sql.query(
      `SELECT u."providerId" AS provider_id FROM postmill."User" u JOIN postmill."UserOrganization" uo ON uo."userId" = u.id
       WHERE u.id = $1 AND uo."organizationId" = $2 AND uo.disabled = false AND u."providerName" = 'GENERIC' LIMIT 1`,
      [actor.userId, actor.orgId],
    )
    return hostUserFromProviderId(res.rows[0]?.provider_id, appId)
  }
}

/** Re-check before signing: this Clerk id is an enabled member of this organization under THIS app's identity prefix. */
export function createCustomerConfirmer(sql: SqlClient, appId: BridgeAppId) {
  return async (a: { orgId: string; hostUserId: string }): Promise<boolean> => {
    const res = await sql.query(
      `SELECT 1 FROM postmill."User" u JOIN postmill."UserOrganization" uo ON uo."userId" = u.id
       WHERE u."providerId" = $1 AND uo."organizationId" = $2 AND uo.disabled = false AND u."providerName" = 'GENERIC' LIMIT 1`,
      [`${appId}:${a.hostUserId}`, a.orgId],
    )
    return res.rows.length === 1
  }
}

/**
 * Postmill user ids are not Clerk ids: every host-facing id (approvals, ledger, requests, jobs, the actor token's `sub`) is the Clerk id. The guard
 * translates the actor ONCE (`resolveActor`) before any port sees it; an actor that is not a customer of this app has no translation and is refused.
 */
export function createFromEnv(d: EntryDeps) {
  const env = d.env
  const missing = ['SMARTVIDEO_HOST_BASE_URL', 'POSTMILL_AGENT_ACTOR_PRIVATE_KEY', 'POSTMILL_AGENT_ACTOR_ORIGIN'].filter((k) => !String(env[k] ?? '').trim())
  if (missing.length) throw new Error(`SmartVideo agent tools: missing ${missing.join(', ')}`)
  const baseUrl = String(env.SMARTVIDEO_HOST_BASE_URL ?? '').trim()
  const resolveHostUser = createHostUserResolver(d.sql, d.appId)
  const mint = createActorTokenMinter({ privateKeyPem: String(env.POSTMILL_AGENT_ACTOR_PRIVATE_KEY), appId: d.appId, origin: String(env.POSTMILL_AGENT_ACTOR_ORIGIN), confirmCustomer: createCustomerConfirmer(d.sql, d.appId), now: d.now })
  const { requests, jobs } = createPgAgentWriters(d.sql)
  const paidGeneration = String(env.POSTMILL_AGENT_PAID_GENERATION ?? '').trim() === '1'
  const cap = Number(env.POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL ?? DEFAULT_MAX_SPEND_USD_PER_CALL)
  const smartvideoFor = createSmartVideoHttpFor({ baseUrl, mintActorToken: mint, fetchImpl: d.fetchImpl })

  // The guard maps the Postmill actor to the Clerk id ONCE (`resolveActor`); every port below then sees the host customer's id only.
  const muapi = bindMuapiPort({ requests, jobs, paidGeneration, now: d.now })

  const approvals: HostAgentToolsConfig['approvals'] = {
    async consume(_kind: 'spend', doc: SpendAuthorization) {
      return requests.consume(doc.approvedBy, doc.planHash, doc, new Date((d.now ?? Date.now)()).toISOString())
    },
    async findApprovedSpend(userId, planHash) {
      return requests.findApproved(userId, planHash, new Date((d.now ?? Date.now)()).toISOString())
    },
  }
  const cfg: HostAgentToolsConfig = {
    smartvideo: { baseUrl, mintActorToken: mint, fetchImpl: d.fetchImpl },
    approvals,
    projects: createProjectsPort({ smartvideoFor, buildFactoryProjects: d.buildFactoryProjects, rowToMaster: d.rowToMaster, withStore: String(env.POSTMILL_AGENT_PROJECT_STORE ?? '').trim() === '1' }),
    postmill: unboundPostmillPort,
    muapi,
    checkFeature: createEntitlementChecker(smartvideoFor),
    maxSpendUsdPerCall: Number.isFinite(cap) && cap > 0 ? cap : DEFAULT_MAX_SPEND_USD_PER_CALL,
    now: d.now,
    resolveActor: async (a) => { const id = await resolveHostUser(a); return id ? { orgId: a.orgId, userId: id } : null },
  }
  return createHostAgentTools(cfg)
}
