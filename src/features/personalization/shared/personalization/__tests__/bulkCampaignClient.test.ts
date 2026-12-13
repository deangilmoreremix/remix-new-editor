import { afterEach, describe, expect, it, vi } from 'vitest'
import { CAMPAIGN_TIERS as SERVER_TIERS } from '../../../../../../netlify/functions/_personalization/src/server/finderContinuity/bulkCampaign'
import { CAMPAIGN_TIERS, campaignActive, campaignSummary, cancelCampaign, createCampaign, finishedCount, getCampaign, listCampaigns, type CampaignView } from '../bulkCampaignClient'

const view = (counts: CampaignView['counts'], cancelled = false): CampaignView => ({ id: 'c', tier: 30, depth: 'deep', cancelled, createdAt: '2026-12-10T00:00:00Z', counts })

afterEach(() => vi.unstubAllGlobals())

describe('tiers', () => {
  it('match the server exactly', () => { expect([...CAMPAIGN_TIERS]).toEqual([...SERVER_TIERS]) })
})

describe('summary', () => {
  it('counts what is waiting, running and finished', () => {
    const s = campaignSummary(view({ queued: 5, running: 2, done: 2, cached: 1, failed: 1 }))
    expect(s).toMatchObject({ total: 11, waiting: 5, running: 2, saved: 2, alreadySaved: 1, failed: 1, finished: 4, percent: 36 })
  })
  it('is active only while something is waiting or running and not cancelled', () => {
    expect(campaignActive(view({ queued: 1 }))).toBe(true)
    expect(campaignActive(view({ running: 1 }))).toBe(true)
    expect(campaignActive(view({ done: 3 }))).toBe(false)
    expect(campaignActive(view({ queued: 3 }, true))).toBe(false)
  })
  it('has no division by zero for an empty campaign', () => { expect(campaignSummary(view({})).percent).toBe(0) })
  it('counts saved + already-saved as the ones worth refreshing for', () => { expect(finishedCount(view({ done: 2, cached: 3, failed: 4 }))).toBe(5) })
})

describe('network', () => {
  it('creates a campaign and sends only the fields the server reads', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ campaignId: 'abc', queued: 2, skipped: 1 }) })
    vi.stubGlobal('fetch', fetchMock)
    const r = await createCampaign({ tier: 100, depth: 'deep', businesses: [{ id: 'x', name: 'Acme', website: 'acme.example', phone: '1' }] })
    expect(r).toEqual({ ok: true, campaignId: 'abc', queued: 2, skipped: 1 })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.tier).toBe(100)
    expect(body.businesses[0]).not.toHaveProperty('id')
  })
  it('turns a 401 into a sign-in message and a network failure into a plain error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }))
    expect(await createCampaign({ tier: 30, depth: 'deep', businesses: [] })).toEqual({ ok: false, error: 'Sign in to prepare many businesses.' })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect((await getCampaign('x')).ok).toBe(false)
    expect(await listCampaigns()).toEqual([])
    expect((await cancelCampaign('x')).ok).toBe(false)
  })
  it('shows the server\'s own message for a limit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'Wait for one to finish' }) }))
    expect(await createCampaign({ tier: 30, depth: 'deep', businesses: [] })).toEqual({ ok: false, error: 'Wait for one to finish' })
  })
})
