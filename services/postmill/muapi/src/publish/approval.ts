/**
 * Publish approval: content hashing, validation, and the refusal rules for scheduled / automatic / calendar-triggered publishes.
 * Calendar dates are planning data only. Nothing in this module can make a post go out later or by itself.
 */
import { PublishRefusedError } from '../errors'
import { hashOf } from '../hash'
import { isHumanPrincipal } from '../spend'
import type { PublishApproval, PublishContent, PublishPlatform, PublishTrigger } from './types'

export const DEFAULT_MAX_APPROVAL_TTL_MS = 60 * 60 * 1000
const CLOCK_SKEW_MS = 60_000

/** Hash of exactly what would go out. Any change to the media, text, destinations or their settings changes it. */
export function computeContentHash(content: PublishContent): string {
  const { copy } = content
  return hashOf({
    tenantId: content.tenantId,
    postId: content.postId,
    asset: { type: content.asset.type, url: content.asset.url },
    copy: {
      master: copy.master ?? '',
      platforms: copy.platforms ?? {},
      title: copy.title ?? '',
      description: copy.description ?? '',
      tags: copy.tags ?? '',
      caption: copy.caption ?? '',
      tiktokTitle: copy.tiktokTitle ?? '',
    },
    thumbnailUrl: content.thumbnail?.imageUrl ?? '',
    destinations: content.destinations
      .filter((d) => d.enabled)
      .map((d) => ({ platform: d.platform, accountId: d.accountId ?? '', settings: d.settings ?? {} }))
      .sort((a, b) => (a.platform + a.accountId < b.platform + b.accountId ? -1 : 1)),
  })
}

/** Build the approval for content. Call this ONLY from the explicit "Publish Now" confirmation. */
export function createPublishNowApproval(
  content: PublishContent,
  who: { approvedBy: string; nowMs: number; ttlMs?: number; signature?: string },
): PublishApproval {
  return {
    postId: content.postId,
    platforms: [...new Set(content.destinations.filter((d) => d.enabled).map((d) => d.platform))],
    contentHash: computeContentHash(content),
    approvedBy: who.approvedBy,
    approvedAt: new Date(who.nowMs).toISOString(),
    expiresAt: new Date(who.nowMs + (who.ttlMs ?? 5 * 60_000)).toISOString(),
    action: 'publish_now',
    signature: who.signature,
  }
}

const NORMALIZE = (k: string) => k.toLowerCase().replace(/[^a-z]/g, '')
const SCHEDULE_KEYS = new Set([
  'scheduledat',
  'scheduleddate',
  'scheduledtime',
  'scheduledfor',
  'schedule',
  'scheduled',
  'scheduleat',
  'scheduledate',
  'scheduletime',
  'publishat',
  'publishdate',
  'publishtime',
  'publishon',
  'postat',
  'postdate',
  'sendat',
  'runat',
  'calendar',
  'calendardate',
  'calendarslot',
  'calendarevent',
  'calendarid',
  'autopost',
  'autopublish',
  'recurring',
  'recurrence',
  'cron',
])

/** Paths of any schedule / calendar / automation field that carries a value anywhere in the content. */
export function findScheduleMarkers(value: unknown, path = '$', depth = 0): string[] {
  if (depth > 6 || value === null || typeof value !== 'object') return []
  const found: string[] = []
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const p = `${path}.${k}`
    const set = v !== undefined && v !== null && v !== '' && v !== false && !(Array.isArray(v) && v.length === 0)
    if (SCHEDULE_KEYS.has(NORMALIZE(k)) && set) found.push(p)
    else if (v && typeof v === 'object') found.push(...findScheduleMarkers(v, p, depth + 1))
  }
  return found
}

const ALLOWED_SOURCES = new Set(['publish_now_ui', 'sdk', 'agent_tool', 'mcp'])
const SCHEDULED_SOURCES = /^(calendar|schedule|scheduled|scheduler|cron|autopost|auto|autopublish|webhook|queue|missing_post_finder|recurring|timer)/i

/** Throws unless the caller is one of the explicit publish sources. Calendar/schedule/auto sources are refused outright. */
export function assertExplicitTrigger(trigger: PublishTrigger | undefined): asserts trigger is PublishTrigger {
  const source = String(trigger?.source ?? '')
  if (!source) throw new PublishRefusedError('automatic_trigger_refused', 'Publishing needs an explicit trigger; none was given.')
  if (SCHEDULED_SOURCES.test(source)) {
    throw new PublishRefusedError('scheduled_publish_refused', `Publishing cannot be triggered by "${source}". Calendar dates are planning only; use an explicit Publish Now.`)
  }
  if (!ALLOWED_SOURCES.has(source)) {
    throw new PublishRefusedError('automatic_trigger_refused', `Publishing cannot be triggered by "${source}". Only an explicit Publish Now is accepted.`)
  }
}

export interface ApprovalCheckOptions {
  nowMs: number
  maxTtlMs?: number
  /** Host-issued proof. When present it is the ONLY way agent / SDK / MCP triggers are accepted. */
  verifyApproval?: (approval: PublishApproval) => boolean | Promise<boolean>
}

/** Throws PublishRefusedError unless `approval` is a valid, current, human Publish Now for exactly this content. */
export async function assertValidApproval(
  approval: PublishApproval | null | undefined,
  content: PublishContent,
  trigger: PublishTrigger,
  opts: ApprovalCheckOptions,
): Promise<void> {
  if (!approval || typeof approval !== 'object') {
    throw new PublishRefusedError('approval_missing', 'Publishing needs an explicit Publish Now approval for this post. None was given.')
  }
  if (approval.action !== 'publish_now') {
    throw new PublishRefusedError('approval_not_publish_now', `The approval is for "${String(approval.action)}", not an explicit Publish Now.`)
  }
  if (!isHumanPrincipal(approval.approvedBy)) {
    throw new PublishRefusedError('approval_not_human', 'The approval must name the person who approved it; automated approvers are not accepted.')
  }
  const approvedAt = Date.parse(approval.approvedAt)
  const expiresAt = Date.parse(approval.expiresAt)
  if (!Number.isFinite(approvedAt) || !Number.isFinite(expiresAt)) throw new PublishRefusedError('approval_invalid', 'The approval dates are not valid.')
  if (approvedAt > opts.nowMs + CLOCK_SKEW_MS) throw new PublishRefusedError('approval_invalid', 'The approval is dated in the future.')
  if (expiresAt <= approvedAt || expiresAt - approvedAt > (opts.maxTtlMs ?? DEFAULT_MAX_APPROVAL_TTL_MS)) {
    throw new PublishRefusedError('approval_invalid', 'The approval window is invalid or longer than allowed.')
  }
  if (expiresAt <= opts.nowMs) throw new PublishRefusedError('approval_expired', 'The approval has expired. Confirm Publish Now again.')
  if (approval.postId !== content.postId) throw new PublishRefusedError('approval_mismatch', 'The approval is for a different post.')
  if (approval.contentHash !== computeContentHash(content)) {
    throw new PublishRefusedError('approval_mismatch', 'The post changed after it was approved. Review it and confirm Publish Now again.')
  }
  const covered = new Set<PublishPlatform>(Array.isArray(approval.platforms) ? approval.platforms : [])
  const missing = content.destinations.filter((d) => d.enabled && !covered.has(d.platform)).map((d) => d.platform)
  if (missing.length) throw new PublishRefusedError('approval_mismatch', `The approval does not cover: ${[...new Set(missing)].join(', ')}.`)

  const source = trigger.source
  if (source !== 'publish_now_ui') {
    // Agent tools, SDK and MCP callers can only ride a host-signed approval; they can never produce one themselves.
    if (!opts.verifyApproval || !approval.signature || !(await opts.verifyApproval(approval))) {
      throw new PublishRefusedError('approval_signature_invalid', `Calls from "${source}" need an approval signed by the host app's Publish Now action.`)
    }
  } else if (opts.verifyApproval && !(await opts.verifyApproval(approval))) {
    throw new PublishRefusedError('approval_signature_invalid', 'The approval could not be verified.')
  }
}
