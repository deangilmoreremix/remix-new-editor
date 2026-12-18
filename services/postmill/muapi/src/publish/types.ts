/**
 * Publish-side types. `Destination`, `PublishAsset`, `PublishCopy` and `PublishThumbnail` are structural subsets of the host apps'
 * `components/social-publishing/types` shapes, so the host's own objects can be passed straight in.
 */
export type PublishPlatform = 'youtube' | 'instagram' | 'tiktok' | 'facebook' | 'linkedin' | 'pinterest' | 'threads' | 'x'

export interface Destination {
  id: string
  platform: PublishPlatform
  accountId?: string
  accountName?: string
  enabled: boolean
  settings?: Record<string, any>
}

export interface PublishAsset {
  type: 'video' | 'image'
  url: string
  [extra: string]: unknown
}

export interface PublishCopy {
  master: string
  platforms: Record<string, { caption?: string; title?: string; description?: string } | undefined>
  title?: string
  description?: string
  tags?: string
  caption?: string
  tiktokTitle?: string
  [extra: string]: unknown
}

export interface PublishThumbnail {
  imageUrl?: string
  [extra: string]: unknown
}

export interface PublishContent {
  tenantId: string
  postId: string
  asset: PublishAsset
  copy: PublishCopy
  thumbnail?: PublishThumbnail
  destinations: Destination[]
  /** Anything else the caller carries (kept out of the content hash, but scanned for schedule markers). */
  [extra: string]: unknown
}

/**
 * The only thing that lets a post go out: an explicit human "Publish Now" for this exact content.
 * `action` must be `publish_now`; calendar, schedule, auto and agent actions are refused.
 */
export interface PublishApproval {
  postId: string
  platforms: PublishPlatform[]
  contentHash: string
  approvedBy: string
  /** ISO-8601 */
  approvedAt: string
  /** ISO-8601 */
  expiresAt: string
  action: 'publish_now'
  /** Optional proof the host issued this approval (verified by `verifyApproval`). */
  signature?: string
}

/** Who is asking. Only these sources can ever publish; anything else (calendar, schedule, cron, webhook, auto...) is refused. */
export type PublishTriggerSource = 'publish_now_ui' | 'sdk' | 'agent_tool' | 'mcp'
export interface PublishTrigger {
  source: PublishTriggerSource | (string & {})
}

export type PublishState = 'submitting' | 'published' | 'failed' | 'uncertain'

export interface PublishRecord {
  key: string
  tenantId: string
  postId: string
  platform: PublishPlatform
  accountId: string
  contentHash: string
  state: PublishState
  requestId?: string
  url?: string
  externalId?: string
  error?: string
  note?: string
  attempts: number
  approvedBy: string
  createdAt: string
  updatedAt: string
  /** Why the outcome is uncertain, or how a human resolved it. */
  uncertainReason?: 'submit_outcome_unknown' | 'accepted_unconfirmed' | 'interrupted'
  resolvedBy?: string
  events: Array<{ at: string; type: string; detail?: string }>
}

export type PlatformResultStatus = 'published' | 'failed' | 'uncertain' | 'invalid' | 'duplicate' | 'blocked'

export interface PlatformResult {
  platform: PublishPlatform
  accountId: string
  status: PlatformResultStatus
  /** True only when a request to MuAPI was made in this call. */
  attempted: boolean
  idempotencyKey: string
  requestId?: string
  url?: string
  externalId?: string
  error?: string
  errors?: string[]
  note?: string
  attempts: number
}

export interface PublishNowResult {
  postId: string
  results: PlatformResult[]
  summary: Record<PlatformResultStatus, number>
  /** Some destinations went out and some did not. */
  partialFailure: boolean
  /** Approximate MuAPI publish price for the destinations actually attempted. */
  estimatedCostUsd: number | 'unknown'
}

export interface ConnectedAccount {
  id: string
  platform: PublishPlatform
  name?: string
  usable: boolean
}
