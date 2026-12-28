/**
 * Publish adapter service.
 *
 *  - Explicit Publish Now only: every publish needs a valid, current, human PublishApproval for this exact content.
 *    Calendar / schedule / automatic triggers, schedule fields in the content, and SDK / agent-tool / MCP calls without a
 *    host-signed approval are refused before any network call.
 *  - Duplicate prevention: one record per (tenant, post, platform, account), written BEFORE the request is sent.
 *  - Per-platform results (external id / url), partial failure, retry of failed destinations only.
 *  - Uncertain results (submit outcome unknown, or accepted but unconfirmed) are never re-sent: they are reconciled.
 * The actual submit/poll/thumbnail work is delegated to the host's existing orchestrator through `PublishEngine`.
 */
import { MuapiAdapterError, PublishRefusedError } from '../errors'
import { hashOf } from '../hash'
import { estimatePublishCostUsd } from '../pricing'
import { isHumanPrincipal } from '../spend'
import { KeyedMutex, assertTenantId, iso, systemClock, type Clock, type KeyValueStore } from '../store'
import type { MuapiTransport } from '../transport'
import { assertExplicitTrigger, assertValidApproval, computeContentHash, findScheduleMarkers } from './approval'
import { discoverAccounts } from './accounts'
import { validateDestinationCapability } from './capabilities'
import type { PublishEngine } from './engine'
import type {
  ConnectedAccount,
  Destination,
  PlatformResult,
  PlatformResultStatus,
  PublishApproval,
  PublishContent,
  PublishNowResult,
  PublishPlatform,
  PublishRecord,
  PublishTrigger,
} from './types'

export interface PublishServiceOptions {
  store: KeyValueStore
  engine: PublishEngine
  /** Needed for account discovery. */
  transport?: MuapiTransport
  /** The MuAPI `external_user_id` the connected accounts are stored under. */
  externalUserId?: string
  /** Default true: a destination must be a discovered, usable connected account. */
  requireDiscoveredAccounts?: boolean
  clock?: Clock
  /** Host proof for approvals. Required for any trigger other than `publish_now_ui`. */
  verifyApproval?: (approval: PublishApproval) => boolean | Promise<boolean>
  maxApprovalTtlMs?: number
}

export interface PublishRequest {
  content: PublishContent
  approval: PublishApproval | null | undefined
  trigger: PublishTrigger
  signal?: AbortSignal
}

export type ManualResolution =
  | { outcome: 'published'; resolvedBy: string; url?: string; externalId?: string }
  | { outcome: 'not_published'; resolvedBy: string }

const recKey = (tenantId: string, idem: string) => `t/${tenantId}/pub/${idem}`
const recPrefix = (tenantId: string) => `t/${tenantId}/pub/`
export const idempotencyKeyFor = (tenantId: string, postId: string, platform: string, accountId: string): string =>
  `pub_${hashOf({ t: tenantId, p: postId, pl: platform, a: accountId }).slice(0, 40)}`

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300)

export class MuapiPublishService {
  private readonly o: Required<Pick<PublishServiceOptions, 'store' | 'engine'>> & PublishServiceOptions
  private readonly clock: Clock
  private readonly mutex = new KeyedMutex()
  private readonly requireAccounts: boolean

  constructor(opts: PublishServiceOptions) {
    this.o = opts
    this.clock = opts.clock ?? systemClock
    this.requireAccounts = opts.requireDiscoveredAccounts ?? true
    if (this.requireAccounts && (!opts.transport || !opts.externalUserId)) {
      throw new MuapiAdapterError('config_invalid', 'Account verification is on, so a transport and externalUserId are required (or set requireDiscoveredAccounts: false).')
    }
  }

  // ---- discovery ---------------------------------------------------------------------------------------------------

  async discoverAccounts(signal?: AbortSignal): Promise<{ accounts: ConnectedAccount[]; ignored: number }> {
    if (!this.o.transport || !this.o.externalUserId) throw new MuapiAdapterError('config_invalid', 'A transport and externalUserId are required to list accounts.')
    return discoverAccounts(this.o.transport, this.o.externalUserId, signal)
  }

  // ---- records -----------------------------------------------------------------------------------------------------

  async getRecord(tenantId: string, postId: string, platform: PublishPlatform, accountId: string): Promise<PublishRecord | undefined> {
    const raw = await this.o.store.get(recKey(tenantId, idempotencyKeyFor(tenantId, postId, platform, accountId)))
    return raw ? (JSON.parse(raw) as PublishRecord) : undefined
  }

  async listRecords(tenantId: string, postId?: string): Promise<PublishRecord[]> {
    const out: PublishRecord[] = []
    for (const k of await this.o.store.list(recPrefix(tenantId))) {
      const raw = await this.o.store.get(k)
      if (!raw) continue
      const r = JSON.parse(raw) as PublishRecord
      if (!postId || r.postId === postId) out.push(r)
    }
    return out
  }

  private async save(rec: PublishRecord, event?: { type: string; detail?: string }): Promise<PublishRecord> {
    const at = iso(this.clock.now())
    const next: PublishRecord = { ...rec, updatedAt: at, events: event ? [...rec.events, { at, ...event }].slice(-30) : rec.events }
    await this.o.store.put(recKey(rec.tenantId, rec.key), JSON.stringify(next))
    return next
  }

  // ---- publish -----------------------------------------------------------------------------------------------------

  /** Publish every enabled destination now. Published destinations are never re-sent; failed ones are re-attempted. */
  publishNow(req: PublishRequest): Promise<PublishNowResult> {
    return this.run(req, false)
  }

  /** Re-attempt only the destinations whose last attempt definitively failed. Needs a fresh approval like any publish. */
  retryFailed(req: PublishRequest): Promise<PublishNowResult> {
    return this.run(req, true)
  }

  private async run(req: PublishRequest, onlyFailed: boolean): Promise<PublishNowResult> {
    const { content, approval, trigger } = req
    assertTenantId(content?.tenantId)
    // 1. refusals that need no network and no approval check
    assertExplicitTrigger(trigger)
    const markers = findScheduleMarkers(content)
    if (markers.length) {
      throw new PublishRefusedError('scheduled_publish_refused', 'Scheduled, calendar or automatic publishing is not allowed. Remove the schedule fields and use Publish Now.', markers)
    }
    // 2. the explicit approval
    await assertValidApproval(approval, content, trigger, { nowMs: this.clock.now(), maxTtlMs: this.o.maxApprovalTtlMs, verifyApproval: this.o.verifyApproval })
    const enabled = content.destinations.filter((d) => d.enabled)
    if (!enabled.length) throw new PublishRefusedError('content_invalid', 'Choose at least one destination.')
    const seen = new Set<string>()
    for (const d of enabled) {
      const k = `${d.platform}:${d.accountId ?? ''}`
      if (seen.has(k)) throw new PublishRefusedError('content_invalid', `The destination ${k} is listed twice.`)
      seen.add(k)
    }

    // 3. accounts, once
    let accounts: ConnectedAccount[] | undefined
    let accountsError: string | undefined
    if (this.requireAccounts) {
      try {
        accounts = (await this.discoverAccounts(req.signal)).accounts
      } catch (err) {
        accountsError = `Connected accounts could not be checked (${msg(err)}). Nothing was published.`
      }
    }

    // 4. one destination at a time
    let targets = enabled
    if (onlyFailed) {
      const failed: Destination[] = []
      for (const d of enabled) {
        const r = await this.getRecord(content.tenantId, content.postId, d.platform, d.accountId ?? '')
        if (r?.state === 'failed') failed.push(d)
      }
      targets = failed
    }
    const results: PlatformResult[] = []
    for (const d of targets) results.push(await this.publishDestination(content, approval!, d, accounts, accountsError))

    const summary = { published: 0, failed: 0, uncertain: 0, invalid: 0, duplicate: 0, blocked: 0 } satisfies Record<PlatformResultStatus, number>
    for (const r of results) summary[r.status]++
    const good = summary.published + summary.duplicate
    const bad = summary.failed + summary.uncertain + summary.invalid + summary.blocked
    return {
      postId: content.postId,
      results,
      summary,
      partialFailure: good > 0 && bad > 0,
      estimatedCostUsd: estimatePublishCostUsd(results.filter((r) => r.attempted).map((r) => r.platform)),
    }
  }

  private async publishDestination(content: PublishContent, approval: PublishApproval, d: Destination, accounts: ConnectedAccount[] | undefined, accountsError?: string): Promise<PlatformResult> {
    const accountId = d.accountId ?? ''
    const key = idempotencyKeyFor(content.tenantId, content.postId, d.platform, accountId)
    const blank = { platform: d.platform, accountId, idempotencyKey: key, attempted: false, attempts: 0 }
    const invalid = (errors: string[]): PlatformResult => ({ ...blank, status: 'invalid', errors, error: errors[0] })

    return this.mutex.run(key, async () => {
      const raw = await this.o.store.get(recKey(content.tenantId, key))
      const existing = raw ? (JSON.parse(raw) as PublishRecord) : undefined
      if (existing?.state === 'published') {
        return { ...blank, status: 'duplicate', attempts: existing.attempts, requestId: existing.requestId, url: existing.url, externalId: existing.externalId, note: 'Already published; it was not sent again.' } satisfies PlatformResult
      }
      if (existing && (existing.state === 'submitting' || existing.state === 'uncertain')) {
        return {
          ...blank,
          status: 'blocked',
          attempts: existing.attempts,
          requestId: existing.requestId,
          error: 'An earlier attempt may already be live and its outcome is unknown. Reconcile it before publishing again.',
        } satisfies PlatformResult
      }

      // validation: capability, account, then the host's payload builder
      const errors = validateDestinationCapability(d, content.asset)
      if (accountsError) errors.push(accountsError)
      else if (accounts && d.accountId) {
        const acc = accounts.find((a) => a.id === d.accountId && a.platform === d.platform)
        if (!acc) errors.push(`The ${d.platform} account ${d.accountId} is not one of your connected accounts.`)
        else if (!acc.usable) errors.push(`The ${d.platform} account ${acc.name ?? d.accountId} is disconnected. Reconnect it first.`)
      }
      if (!errors.length) errors.push(...this.o.engine.validate({ destination: d, asset: content.asset, copy: content.copy, thumbnail: content.thumbnail }).errors)
      if (errors.length) return invalid(errors)

      // the record exists BEFORE anything is sent
      const now = iso(this.clock.now())
      let rec: PublishRecord = existing ?? {
        key,
        tenantId: content.tenantId,
        postId: content.postId,
        platform: d.platform,
        accountId,
        contentHash: approval.contentHash,
        state: 'submitting',
        attempts: 0,
        approvedBy: approval.approvedBy,
        createdAt: now,
        updatedAt: now,
        events: [],
      }
      rec = { ...rec, state: 'submitting', attempts: rec.attempts + 1, contentHash: approval.contentHash, approvedBy: approval.approvedBy, error: undefined, requestId: undefined, uncertainReason: undefined }
      if (!existing && !(await this.o.store.putIfAbsent(recKey(content.tenantId, key), JSON.stringify(rec)))) {
        return { ...blank, status: 'blocked', error: 'Another publish of this destination is already in progress.' } satisfies PlatformResult
      }
      rec = await this.save(rec, { type: 'submitting', detail: `attempt ${rec.attempts}` })

      let chain: Promise<unknown> = Promise.resolve()
      let outcome
      try {
        outcome = await this.o.engine.publish({
          destination: d,
          asset: content.asset,
          copy: content.copy,
          thumbnail: content.thumbnail,
          onSubmitted: (requestId) => {
            rec = { ...rec, requestId }
            const snapshot = rec
            chain = chain.then(() => this.save(snapshot, { type: 'accepted', detail: requestId }))
          },
        })
      } catch (err) {
        outcome = { kind: 'indeterminate', error: msg(err) } as const
      }
      await chain
      return this.applyOutcome(rec, outcome, true)
    })
  }

  private async applyOutcome(rec: PublishRecord, outcome: Awaited<ReturnType<PublishEngine['publish']>>, attempted: boolean): Promise<PlatformResult> {
    const common = { platform: rec.platform, accountId: rec.accountId, idempotencyKey: rec.key, attempted }
    switch (outcome.kind) {
      case 'published': {
        const saved = await this.save({ ...rec, state: 'published', requestId: outcome.requestId || rec.requestId, url: outcome.url, externalId: outcome.externalId, note: outcome.note, error: undefined, uncertainReason: undefined }, { type: 'published' })
        return { ...common, status: 'published', attempts: saved.attempts, requestId: saved.requestId, url: saved.url, externalId: saved.externalId, note: saved.note }
      }
      case 'rejected': {
        const saved = await this.save({ ...rec, state: 'failed', error: outcome.error, requestId: outcome.requestId ?? rec.requestId }, { type: 'failed', detail: outcome.error })
        return { ...common, status: 'failed', attempts: saved.attempts, requestId: saved.requestId, error: saved.error }
      }
      case 'accepted_unconfirmed': {
        const saved = await this.save({ ...rec, state: 'uncertain', uncertainReason: 'accepted_unconfirmed', requestId: outcome.requestId, error: outcome.error }, { type: 'uncertain', detail: 'accepted, not confirmed' })
        return { ...common, status: 'uncertain', attempts: saved.attempts, requestId: saved.requestId, error: saved.error }
      }
      case 'indeterminate': {
        const saved = await this.save({ ...rec, state: 'uncertain', uncertainReason: 'submit_outcome_unknown', error: outcome.error }, { type: 'uncertain', detail: 'submit outcome unknown' })
        return { ...common, status: 'uncertain', attempts: saved.attempts, requestId: saved.requestId, error: saved.error }
      }
    }
  }

  // ---- reconcile ---------------------------------------------------------------------------------------------------

  /**
   * Resolve an uncertain destination. With a request id the result is checked again (nothing is submitted). Without one,
   * MuAPI offers no way to look the post up, so a named human must say whether it is live.
   */
  async reconcile(input: { content: PublishContent; platform: PublishPlatform; accountId: string; resolution?: ManualResolution }): Promise<PlatformResult> {
    const { content, platform, accountId, resolution } = input
    const key = idempotencyKeyFor(content.tenantId, content.postId, platform, accountId)
    return this.mutex.run(key, async () => {
      const raw = await this.o.store.get(recKey(content.tenantId, key))
      if (!raw) throw new PublishRefusedError('content_invalid', 'There is no publish attempt to reconcile for this destination.')
      let rec = JSON.parse(raw) as PublishRecord
      const common = { platform, accountId, idempotencyKey: key, attempted: false }
      if (rec.state === 'published') return { ...common, status: 'duplicate', attempts: rec.attempts, requestId: rec.requestId, url: rec.url, externalId: rec.externalId } satisfies PlatformResult
      if (rec.state === 'failed') return { ...common, status: 'failed', attempts: rec.attempts, error: rec.error, requestId: rec.requestId } satisfies PlatformResult

      if (resolution) {
        if (!isHumanPrincipal(resolution.resolvedBy)) throw new PublishRefusedError('approval_not_human', 'A named person must resolve an uncertain publish.')
        if (resolution.outcome === 'published') {
          rec = await this.save({ ...rec, state: 'published', url: resolution.url ?? rec.url, externalId: resolution.externalId ?? rec.externalId, resolvedBy: resolution.resolvedBy, note: 'Confirmed live by a person.', error: undefined }, { type: 'resolved_published', detail: resolution.resolvedBy })
          return { ...common, status: 'published', attempts: rec.attempts, requestId: rec.requestId, url: rec.url, externalId: rec.externalId, note: rec.note }
        }
        rec = await this.save({ ...rec, state: 'failed', resolvedBy: resolution.resolvedBy, uncertainReason: undefined, error: 'Confirmed not published by a person. It can be retried.' }, { type: 'resolved_not_published', detail: resolution.resolvedBy })
        return { ...common, status: 'failed', attempts: rec.attempts, error: rec.error, requestId: rec.requestId }
      }

      if (!rec.requestId) {
        throw new PublishRefusedError('reconcile_required', 'The outcome is unknown and MuAPI gave no request id to check. Look at the account, then resolve it as published or not published.')
      }
      const dest = content.destinations.find((x) => x.platform === platform && (x.accountId ?? '') === accountId) ?? ({ id: key, platform, accountId, enabled: true } satisfies Destination)
      let outcome
      try {
        // resume: only re-check the existing request, never submit; no thumbnail follow-up
        outcome = await this.o.engine.publish({ destination: dest, asset: content.asset, copy: content.copy, resumeRequestId: rec.requestId })
      } catch (err) {
        outcome = { kind: 'accepted_unconfirmed', requestId: rec.requestId, error: msg(err) } as const
      }
      return this.applyOutcome({ ...rec, attempts: rec.attempts }, outcome, false)
    })
  }

  /** Crash recovery: records left `submitting` may or may not have reached MuAPI, so they become `uncertain` (never auto-retried). */
  async recover(tenantId: string, olderThanMs = 5 * 60_000): Promise<PublishRecord[]> {
    const out: PublishRecord[] = []
    for (const r of await this.listRecords(tenantId)) {
      if (r.state === 'submitting' && this.clock.now() - Date.parse(r.updatedAt) >= olderThanMs) {
        out.push(await this.save({ ...r, state: 'uncertain', uncertainReason: 'interrupted', error: 'Interrupted while publishing; the outcome is unknown.' }, { type: 'recovered_uncertain' }))
      }
    }
    return out
  }
}

export { computeContentHash }
