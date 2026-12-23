/**
 * Browser-safe, server-authoritative construction of the content a Publish Now approval covers.
 *
 * The SAME function runs in the UI (to show the person exactly what they are approving, with its hash) and on the server (which
 * never trusts the client's hash: it rebuilds the content from the request and hashes it itself). Only whitelisted fields are
 * kept, `tenantId` is always the authenticated user, and any schedule / calendar / automation field refuses the request.
 */
import { computeContentHash, findScheduleMarkers } from '../../muapi/src/publish/approval'
import { PLATFORM_CAPABILITIES, PLATFORM_IDS, isPublicHttpsLike, validateDestinationCapability } from '../../muapi/src/publish/capabilities'
import { estimatePublishCostUsd } from '../../muapi/src/pricing'
import type { Destination, PublishContent, PublishCopy, PublishPlatform } from '../../muapi/src/publish/types'

export interface PublishSummary {
  postId: string
  platforms: PublishPlatform[]
  platformLabels: string[]
  destinations: Array<{ platform: PublishPlatform; accountId: string; accountName?: string }>
  media: { type: 'video' | 'image'; url: string }
  thumbnailUrl?: string
  /** The first part of the post text, for the confirmation dialog. */
  textPreview: string
  contentHash: string
  /** MuAPI's approximate per-publish price for these platforms, or 'unknown'. An estimate, not an invoice. */
  estimatedPublishCostUsd: number | 'unknown'
}

export type BuildContentResult =
  | { ok: true; content: PublishContent; contentHash: string; summary: PublishSummary }
  | { ok: false; code: 'scheduled_publish_refused' | 'content_invalid'; message: string; issues: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined)
const POST_ID = /^[A-Za-z0-9_.:-]{1,120}$/
export const MAX_DESTINATIONS = 20
const MAX_SETTINGS_JSON = 20_000

const fail = (issues: string[], code: 'scheduled_publish_refused' | 'content_invalid' = 'content_invalid'): BuildContentResult => ({
  ok: false,
  code,
  message: code === 'scheduled_publish_refused' ? 'Scheduled, calendar or automatic publishing is not allowed. Remove the schedule fields and use Publish Now.' : `The post is not valid: ${issues[0]}`,
  issues,
})

function cleanCopy(raw: unknown, issues: string[]): PublishCopy {
  const c = isObj(raw) ? raw : {}
  const text = (k: string, max = 20_000): string | undefined => {
    const v = c[k]
    if (v === undefined || v === null) return undefined
    const s = str(v, max)
    if (s === undefined) issues.push(`copy.${k} must be text of at most ${max} characters.`)
    return s
  }
  const platforms: PublishCopy['platforms'] = {}
  if (c.platforms !== undefined && c.platforms !== null) {
    if (!isObj(c.platforms)) issues.push('copy.platforms must be an object.')
    else {
      for (const [p, v] of Object.entries(c.platforms)) {
        if (v === undefined || v === null) continue
        if (!isObj(v)) { issues.push(`copy.platforms.${p} must be an object.`); continue }
        const entry: { caption?: string; title?: string; description?: string } = {}
        for (const k of ['caption', 'title', 'description'] as const) {
          if (v[k] === undefined || v[k] === null) continue
          const s = str(v[k], 20_000)
          if (s === undefined) issues.push(`copy.platforms.${p}.${k} must be text.`)
          else entry[k] = s
        }
        platforms[p] = entry
      }
    }
  }
  return {
    master: text('master') ?? '',
    platforms,
    title: text('title', 500),
    description: text('description'),
    tags: text('tags', 2000),
    caption: text('caption'),
    tiktokTitle: text('tiktokTitle', 500),
  }
}

export function buildPublishContent(raw: unknown, tenantId: string): BuildContentResult {
  if (!isObj(raw)) return fail(['The post must be an object.'])
  const markers = findScheduleMarkers(raw)
  if (markers.length) return { ...fail(markers, 'scheduled_publish_refused') }
  const issues: string[] = []

  const postId = typeof raw.postId === 'string' && POST_ID.test(raw.postId) ? raw.postId : undefined
  if (!postId) issues.push('postId must be 1-120 characters of letters, digits and _ . : -')

  const a = isObj(raw.asset) ? raw.asset : {}
  const assetType = a.type === 'video' || a.type === 'image' ? a.type : undefined
  const assetUrl = str(a.url, 2000)
  if (!assetType) issues.push('asset.type must be video or image.')
  if (!assetUrl || !isPublicHttpsLike(assetUrl)) issues.push('asset.url must be a public https link.')

  const copy = cleanCopy(raw.copy, issues)

  let thumbnailUrl: string | undefined
  if (raw.thumbnail !== undefined && raw.thumbnail !== null) {
    const t = isObj(raw.thumbnail) ? raw.thumbnail : {}
    if (t.imageUrl !== undefined && t.imageUrl !== null && t.imageUrl !== '') {
      const u = str(t.imageUrl, 2000)
      if (!u || !isPublicHttpsLike(u)) issues.push('thumbnail.imageUrl must be a public https link (upload it first).')
      else thumbnailUrl = u
    }
  }

  const destinations: Destination[] = []
  if (!Array.isArray(raw.destinations) || raw.destinations.length === 0) issues.push('Choose at least one destination.')
  else if (raw.destinations.length > MAX_DESTINATIONS) issues.push(`At most ${MAX_DESTINATIONS} destinations.`)
  else {
    const seen = new Set<string>()
    for (const [i, d0] of raw.destinations.entries()) {
      if (!isObj(d0)) { issues.push(`destinations[${i}] must be an object.`); continue }
      const platform = typeof d0.platform === 'string' && (PLATFORM_IDS as string[]).includes(d0.platform) ? (d0.platform as PublishPlatform) : undefined
      if (!platform) { issues.push(`destinations[${i}].platform is not a known platform.`); continue }
      const enabled = d0.enabled === true
      const accountId = d0.accountId === undefined || d0.accountId === null ? '' : String(d0.accountId)
      if (enabled && !accountId) issues.push(`${PLATFORM_CAPABILITIES[platform].label}: choose the account to publish to.`)
      if (accountId.length > 100) issues.push(`destinations[${i}].accountId is too long.`)
      const settings = d0.settings === undefined || d0.settings === null ? undefined : isObj(d0.settings) ? d0.settings : null
      if (settings === null) issues.push(`destinations[${i}].settings must be an object.`)
      else if (settings && JSON.stringify(settings).length > MAX_SETTINGS_JSON) issues.push(`destinations[${i}].settings is too large.`)
      if (enabled) {
        const k = `${platform}:${accountId}`
        if (seen.has(k)) issues.push(`${PLATFORM_CAPABILITIES[platform].label} account ${accountId} is listed twice.`)
        seen.add(k)
      }
      destinations.push({
        id: str(d0.id, 200) ?? `${platform}:${accountId}`,
        platform,
        accountId: accountId || undefined,
        accountName: str(d0.accountName, 200),
        enabled,
        settings: settings ?? undefined,
      })
    }
    if (!destinations.some((d) => d.enabled)) issues.push('Choose at least one destination.')
  }

  if (issues.length || !postId || !assetType || !assetUrl) return fail(issues.length ? issues : ['The post is not valid.'])
  for (const d of destinations.filter((x) => x.enabled)) issues.push(...validateDestinationCapability(d, { type: assetType }))
  if (issues.length) return fail(issues)

  const content: PublishContent = {
    tenantId,
    postId,
    asset: { type: assetType, url: assetUrl },
    copy,
    thumbnail: thumbnailUrl ? { imageUrl: thumbnailUrl } : undefined,
    destinations,
  }
  let contentHash: string
  try {
    contentHash = computeContentHash(content)
  } catch (e) {
    return fail([`The post cannot be hashed: ${e instanceof Error ? e.message : 'invalid value'}.`])
  }
  const enabled = destinations.filter((d) => d.enabled)
  const platforms = [...new Set(enabled.map((d) => d.platform))]
  return {
    ok: true,
    content,
    contentHash,
    summary: {
      postId,
      platforms,
      platformLabels: platforms.map((p) => PLATFORM_CAPABILITIES[p].label),
      destinations: enabled.map((d) => ({ platform: d.platform, accountId: d.accountId as string, accountName: d.accountName })),
      media: { type: assetType, url: assetUrl },
      thumbnailUrl,
      textPreview: (copy.master || copy.caption || copy.title || '').slice(0, 280),
      contentHash,
      estimatedPublishCostUsd: estimatePublishCostUsd(enabled.map((d) => d.platform)),
    },
  }
}
