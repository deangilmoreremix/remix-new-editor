/**
 * Wording and decisions of the approval dialogs, as pure functions, so both hosts' dialogs say exactly the same thing and the
 * rules (an unknown price is flagged, an unpriced plan needs an explicit tick AND a limit) are tested once, without React.
 * Browser safe.
 */
import type { PlanSummary } from './plan'
import type { PublishSummary } from './content'
import type { NativePublishSummary } from '../../muapi/src/publish/nativeContent'

export const formatUsd = (n: number): string => `$${n.toFixed(2)}`
export const shortHash = (h: string): string => (h.length > 16 ? `${h.slice(0, 8)}...${h.slice(-6)}` : h)

const listOf = (items: string[]): string => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)

/** "Publish now to YouTube and TikTok" */
export const publishButtonLabel = (summary: Pick<PublishSummary, 'platformLabels'>): string => `Publish now to ${listOf(summary.platformLabels)}`

/** "Approve spend up to $0.20 for 2 jobs" */
export const spendButtonLabel = (maxSpendUsd: number, jobs: number): string => `Approve spend up to ${formatUsd(maxSpendUsd)} for ${jobs} job${jobs === 1 ? '' : 's'}`

export interface CostLine {
  model: string
  rows: number
  /** "$0.10" or "Price unknown" */
  price: string
  unknown: boolean
}

export function costLines(plan: PlanSummary): CostLine[] {
  return plan.jobs.map((j) => ({ model: j.model, rows: j.rows, unknown: j.price.status === 'unknown', price: j.price.status === 'listed' ? formatUsd(j.price.usd) : 'Price unknown' }))
}

export function costHeadline(plan: PlanSummary): { text: string; unknown: boolean } {
  if (plan.cost.status === 'known') return { text: `Estimated total ${formatUsd(plan.cost.totalUsd)} for ${plan.jobCount} job${plan.jobCount === 1 ? '' : 's'}`, unknown: false }
  const known = plan.cost.knownSubtotalUsd > 0 ? ` (${formatUsd(plan.cost.knownSubtotalUsd)} of it is priced)` : ''
  return { text: `Price unknown for ${plan.cost.unknownModels.join(', ')}${known}. The limit below cannot be checked against an unknown price; the job count still applies.`, unknown: true }
}

/** The limit to pre-fill: the server estimate rounded up to the cent. Null when the price is unknown (the person must choose). */
export function defaultSpendCap(plan: PlanSummary): number | null {
  return plan.cost.status === 'known' ? Math.ceil(Math.round(plan.cost.totalUsd * 1e8) / 1e6) / 100 : null
}

/** Why the Approve button must stay disabled, or null. The server re-checks all of this. */
export function spendInputProblem(plan: PlanSummary, input: { cap: number | null; acceptUnpriced: boolean }, limit: number): string | null {
  if (plan.blockers.length) return plan.blockers[0]
  if (!plan.jobCount) return 'There is nothing to approve.'
  if (input.cap === null || !Number.isFinite(input.cap) || input.cap <= 0) return 'Enter the most you are willing to spend.'
  if (input.cap > limit) return `One approval can authorize at most ${formatUsd(limit)}.`
  if (plan.cost.status === 'known') return input.cap < plan.cost.totalUsd ? `The estimate is ${formatUsd(plan.cost.totalUsd)}; the limit must be at least that.` : null
  return input.acceptUnpriced ? null : 'Tick the box to accept jobs with an unknown price.'
}

/** Rows for the "exactly what you are approving" list of the publish dialog. */
export function publishFacts(s: PublishSummary): Array<{ label: string; value: string }> {
  const labelOf = (platform: string) => s.platformLabels[s.platforms.indexOf(platform as never)] ?? platform
  return [
    { label: 'Post', value: s.postId },
    { label: 'Where', value: s.destinations.map((d) => `${labelOf(d.platform)}${d.accountName ? ` - ${d.accountName}` : ` - account ${d.accountId}`}`).join('; ') },
    { label: s.media.type === 'video' ? 'Video' : 'Image', value: s.media.url },
    ...(s.thumbnailUrl ? [{ label: 'Thumbnail', value: s.thumbnailUrl }] : []),
    { label: 'Text', value: s.textPreview || '(none)' },
    { label: 'Fingerprint', value: shortHash(s.contentHash) },
    { label: 'Estimated platform fee', value: s.estimatedPublishCostUsd === 'unknown' ? 'Price unknown' : formatUsd(s.estimatedPublishCostUsd) },
  ]
}

/** A reply approval (Telegram, patch 0021) is the same document with `postId` = `reply:<comment id>` (see muapi/src/publish/nativeContent.ts). */
const isReplySummary = (s: Pick<NativePublishSummary, 'postId'>): boolean => s.postId.startsWith('reply:')

/** "Publish now to Bluesky" / "Publish now to Telegram" (PUB-02 / patch 0021, native providers); "Send reply on Telegram" for a reply. */
export const nativePublishButtonLabel = (s: Pick<NativePublishSummary, 'providerLabel'> & Partial<Pick<NativePublishSummary, 'postId'>>): string =>
  s.postId && isReplySummary({ postId: s.postId }) ? `Send reply on ${s.providerLabel}` : `Publish now to ${s.providerLabel}`

/** Rows for the "exactly what you are approving" list of the native publish dialog. */
export function nativePublishFacts(s: NativePublishSummary): Array<{ label: string; value: string }> {
  const account = s.accountName ? `${s.accountName}${s.accountHandle ? ` (${s.accountHandle})` : ''}` : s.accountHandle || `account ${s.integrationId}`
  return [
    { label: 'Where', value: `${s.providerLabel} - ${account}` },
    ...(isReplySummary(s) ? [{ label: 'Action', value: 'Reply to a comment (sent once, to that comment only)' }] : []),
    { label: isReplySummary(s) ? 'Reply text' : 'Text', value: s.text || '(none)' },
    ...(s.media.length ? [{ label: 'Media', value: s.media.map((m) => m.path).join('; ') }] : []),
    { label: isReplySummary(s) ? 'Comment' : 'Post', value: isReplySummary(s) ? s.postId.slice('reply:'.length) : s.postId },
    { label: 'Fingerprint', value: shortHash(s.contentHash) },
  ]
}
