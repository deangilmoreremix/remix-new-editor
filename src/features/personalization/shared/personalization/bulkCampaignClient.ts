/**
 * Browser side of the server-side bulk queue (/api/personalization/bulk-campaigns): create a campaign of
 * 30 / 100 / 250 / 500 businesses, read its progress, cancel it. Every call is best effort and returns a plain
 * result; nothing here throws into the UI.
 *
 * The sizes are the most a campaign may hold. They are limits, not measured speeds.
 */
import type { BulkTarget } from './bulkDiscovery'

export const CAMPAIGN_TIERS = [30, 100, 250, 500] as const
export type CampaignTier = (typeof CAMPAIGN_TIERS)[number]
export type CampaignDepth = 'deep' | 'complete_profile'

const ENDPOINT = '/api/personalization/bulk-campaigns'

export type CampaignItemStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'cached'
export interface CampaignItemView { id: string; name: string; website: string; host: string; status: CampaignItemStatus; error?: string | null; pages?: number | null; assetCount?: number | null }
export interface CampaignView {
  id: string
  tier: CampaignTier
  depth: CampaignDepth
  cancelled: boolean
  createdAt: string
  counts: Partial<Record<CampaignItemStatus, number>>
  items?: CampaignItemView[]
}

type Outcome<T> = ({ ok: true } & T) | { ok: false; error: string }

async function errorOf(res: Response, fallback: string): Promise<string> {
  if (res.status === 401) return 'Sign in to prepare many businesses.'
  const body = (await res.json().catch(() => null)) as { error?: string } | null
  return typeof body?.error === 'string' && body.error ? body.error : `${fallback} (HTTP ${res.status})`
}

export async function createCampaign(input: { tier: CampaignTier; depth: CampaignDepth; businesses: BulkTarget[] }): Promise<Outcome<{ campaignId: string; queued: number; skipped: number }>> {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({
        tier: input.tier, depth: input.depth,
        businesses: input.businesses.map((b) => ({ name: b.name, website: b.website, category: b.category, location: b.location, phone: b.phone })),
      }),
    })
    if (!res.ok) return { ok: false, error: await errorOf(res, 'Could not start the campaign') }
    const d = (await res.json()) as { campaignId?: string; queued?: number; skipped?: number }
    if (!d.campaignId) return { ok: false, error: 'Could not start the campaign' }
    return { ok: true, campaignId: d.campaignId, queued: d.queued ?? 0, skipped: d.skipped ?? 0 }
  } catch { return { ok: false, error: 'Could not start the campaign. Check your connection.' } }
}

export async function getCampaign(id: string): Promise<Outcome<{ campaign: CampaignView }>> {
  try {
    const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(id)}`, { credentials: 'same-origin' })
    if (!res.ok) return { ok: false, error: await errorOf(res, 'Could not read the campaign') }
    const d = (await res.json()) as { campaign?: CampaignView }
    return d.campaign ? { ok: true, campaign: d.campaign } : { ok: false, error: 'Campaign not found' }
  } catch { return { ok: false, error: 'Could not read the campaign. Check your connection.' } }
}

export async function listCampaigns(): Promise<CampaignView[]> {
  try {
    const res = await fetch(ENDPOINT, { credentials: 'same-origin' })
    if (!res.ok) return []
    const d = (await res.json()) as { campaigns?: CampaignView[] }
    return Array.isArray(d.campaigns) ? d.campaigns : []
  } catch { return [] }
}

export async function cancelCampaign(id: string): Promise<Outcome<Record<string, never>>> {
  try {
    const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' })
    return res.ok ? { ok: true } : { ok: false, error: await errorOf(res, 'Could not cancel') }
  } catch { return { ok: false, error: 'Could not cancel. Check your connection.' } }
}

const n = (c: CampaignView, k: CampaignItemStatus) => c.counts[k] ?? 0

/** Still has work to do: something is waiting or running and the user has not cancelled. */
export const campaignActive = (c: CampaignView): boolean => !c.cancelled && n(c, 'queued') + n(c, 'running') > 0

export function campaignSummary(c: CampaignView) {
  const total = (['queued', 'running', 'done', 'failed', 'cancelled', 'cached'] as const).reduce((sum, k) => sum + n(c, k), 0)
  const finished = n(c, 'done') + n(c, 'cached') + n(c, 'failed') + n(c, 'cancelled')
  return { total, waiting: n(c, 'queued'), running: n(c, 'running'), saved: n(c, 'done'), alreadySaved: n(c, 'cached'), failed: n(c, 'failed'), cancelled: n(c, 'cancelled'), finished, percent: total ? Math.round((finished / total) * 100) : 0 }
}

/** The saved-business list only changes when a business finishes, so refresh on those moments, not on every poll. */
export const finishedCount = (c: CampaignView): number => n(c, 'done') + n(c, 'cached')
