'use client'
/**
 * "Prepare many businesses": pick businesses from the Business Finder results, run Deep / Complete discovery for each,
 * and save every one as a reusable client profile. It stops there. No video is made and no AI credit is used; the user
 * opens each saved business afterwards, reviews it, and personalizes it through the normal flow.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { BULK_MAX_BATCH, bulkReadiness, bulkSummary, planBulk, retryFailed, runBulk, type BulkApi, type BulkItem, type BulkTarget } from './bulkDiscovery'
import { CAMPAIGN_TIERS, campaignActive, campaignSummary, cancelCampaign, createCampaign, finishedCount, getCampaign, listCampaigns, type CampaignItemStatus, type CampaignTier, type CampaignView } from './bulkCampaignClient'
import { createClient } from './clientProfile'
import { hostOf, snapshotProfile } from './savedProfile'
import { campaignExceptions, plansToCsv, summarizeBusinessPlan, type BusinessPlanSummary } from './bulkPlans'
import { deriveVideoRoles, type VideoRole } from './roleSuggestions'
import type { BeamBusinessProfile } from './beamProfileContent'
import type { BusinessDiscoveryRecord, ClientProfile, DiscoveryDepth } from './types'

interface Props {
  results: BusinessDiscoveryRecord[]
  clients: ClientProfile[]
  /** Saves/updates a client and refreshes the saved-business list (the provider's own updateClient). */
  saveClient: (client: ClientProfile) => void
  colors: { cyan: string; muted: string; border: string; danger?: string }
  /** Called when businesses finish in a background campaign, so the saved-business list can refresh. */
  onCampaignProgress?: () => void
  /** Test seams. */
  api?: BulkApi
  campaignApi?: CampaignApi
  /** The roles of the approved source video; every business plan is built for them. Defaults to a standard layout. */
  roles?: readonly VideoRole[]
}

export interface CampaignApi {
  create: typeof createCampaign
  get: typeof getCampaign
  list: typeof listCampaigns
  cancel: typeof cancelCampaign
}
const browserCampaignApi: CampaignApi = { create: createCampaign, get: getCampaign, list: listCampaigns, cancel: cancelCampaign }
const CAMPAIGN_POLL_MS = 4000

const json = async (res: Response): Promise<Record<string, any>> => { try { return await res.json() } catch { return {} } }

/** The real calls, through the same routes the single-business flow uses. */
export const browserBulkApi: BulkApi = {
  async start(websiteUrl, depth) {
    const res = await fetch('/api/personalization/discover-assets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ websiteUrl, depth }), credentials: 'same-origin' })
    const data = await json(res)
    if (!res.ok) throw new Error(res.status === 401 ? 'Sign in to prepare businesses' : typeof data.error === 'string' ? data.error : `Discovery failed (HTTP ${res.status})`)
    return typeof data.jobId === 'string' && (data.status === 'processing' || data.status === 'pending' || data.browserQueued)
      ? { jobId: data.jobId }
      : { profile: (data.businessProfile ?? null) as BeamBusinessProfile | null, assetCount: Array.isArray(data.discoveredAssets) ? data.discoveredAssets.length : 0 }
  },
  async poll(jobId) {
    const res = await fetch(`/api/personalization/discover-assets/status?jobId=${encodeURIComponent(jobId)}`, { credentials: 'same-origin' })
    const data = await json(res)
    if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : `Status lookup failed (HTTP ${res.status})`)
    const pages = typeof data.pagesCrawled === 'number' ? data.pagesCrawled : undefined
    if (data.status === 'complete') return { status: 'complete', pages, profile: (data.result?.businessProfile ?? null) as BeamBusinessProfile | null, assetCount: Array.isArray(data.result?.discoveredAssets) ? data.result.discoveredAssets.length : 0 }
    if (data.status === 'error') return { status: 'error', error: typeof data.errorMessage === 'string' ? data.errorMessage : 'Discovery failed', pages }
    return { status: 'running', pages }
  },
  async cancel(jobId) {
    await fetch('/api/personalization/discover-assets/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId }), credentials: 'same-origin' })
  },
}

const SERVER_LABEL: Record<CampaignItemStatus, string> = { queued: 'Waiting', running: 'Reading website…', done: 'Saved', cached: 'Already saved', failed: 'Failed', cancelled: 'Cancelled' }
const LABEL: Record<BulkItem['status'], string> = { queued: 'Waiting', running: 'Reading website…', done: 'Saved', cached: 'Already saved', failed: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped' }

export function BulkDiscoveryPanel({ results, clients, saveClient, colors, onCampaignProgress, api = browserBulkApi, campaignApi = browserCampaignApi, roles }: Props) {
  const withSite = useMemo(() => results.filter((r) => hostOf(r.website)).slice(0, 500), [results])
  const planRoles = useMemo(() => roles ?? deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false }), [roles])
  // One plan per business that has a saved profile, built from that business's own profile only.
  const plans = useMemo<BusinessPlanSummary[]>(() => withSite.flatMap((r) => {
    const c = clients.find((x) => hostOf(x.website) === hostOf(r.website) && x.savedProfile?.profile)
    return c?.savedProfile ? [summarizeBusinessPlan({ name: r.name, website: r.website }, c.savedProfile.profile, planRoles)] : []
  }), [withSite, clients, planRoles])
  const [tier, setTier] = useState<CampaignTier>(30)
  // Up to 30 can run in this page (it must stay open); the larger sizes always run in the background.
  const [background, setBackground] = useState(false)
  const useServer = tier > BULK_MAX_BATCH || background
  const [campaign, setCampaign] = useState<CampaignView | null>(null)
  const [campaignNote, setCampaignNote] = useState<string | null>(null)
  const lastFinished = useRef(0)
  const progressRef = useRef(onCampaignProgress)
  progressRef.current = onCampaignProgress
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [depth, setDepth] = useState<Exclude<DiscoveryDepth, 'quick'>>('deep')
  const [items, setItems] = useState<BulkItem[]>([])
  const [running, setRunning] = useState(false)
  const signal = useRef({ cancelled: false })

  // A campaign keeps running without this page. Reopening it picks the newest unfinished one back up.
  useEffect(() => {
    let alive = true
    void campaignApi.list().then(async (list) => {
      const open = list.find((c) => campaignActive(c))
      if (!open || !alive) return
      const full = await campaignApi.get(open.id)
      if (alive && full.ok) setCampaign(full.campaign)
    })
    return () => { alive = false }
  }, [campaignApi])

  const campaignId = campaign?.id
  const keepPolling = campaign ? campaignActive(campaign) : false
  useEffect(() => {
    if (!campaignId || !keepPolling) return
    let alive = true
    const timer = setInterval(() => {
      void campaignApi.get(campaignId).then((r) => {
        if (!alive || !r.ok) return
        setCampaign(r.campaign)
        const done = finishedCount(r.campaign)
        if (done !== lastFinished.current) { lastFinished.current = done; progressRef.current?.() }
      })
    }, CAMPAIGN_POLL_MS)
    return () => { alive = false; clearInterval(timer) }
  }, [campaignId, keepPolling, campaignApi])

  if (withSite.length < 2) return null

  const targets = (): BulkTarget[] => withSite.filter((r) => picked.has(r.id)).map((r) => ({ id: r.id, name: r.name, website: r.website || '', category: r.category, location: [r.address, r.city].filter(Boolean).join(', '), phone: r.phone }))

  const persist = (item: BulkItem) => {
    const snap = snapshotProfile(item.profile, depth, item.target.website)
    if (!snap) throw new Error('Nothing was found on the website')
    const existing = clients.find((c) => hostOf(c.website) === item.host)
    if (existing) { saveClient({ ...existing, savedProfile: snap }); return }
    const created = createClient({ audience: 'customer', businessName: item.target.name, name: '', industry: item.target.category || '', location: item.target.location || '', phone: item.target.phone || '', website: item.target.website, savedProfile: snap })
    saveClient(created)
  }

  const run = async (start: BulkItem[]) => {
    signal.current = { cancelled: false }
    setRunning(true)
    try {
      const out = await runBulk({ items: start, depth, api, signal: signal.current, onUpdate: setItems, onFinish: persist })
      setItems(out)
    } finally { setRunning(false) }
  }

  const startCampaign = async () => {
    setCampaignNote(null)
    const r = await campaignApi.create({ tier, depth, businesses: targets() })
    if (!r.ok) { setCampaignNote(r.error); return }
    lastFinished.current = 0
    const full = await campaignApi.get(r.campaignId)
    if (full.ok) setCampaign(full.campaign)
    setCampaignNote(r.skipped ? `${r.queued} queued, ${r.skipped} skipped (no website, or the same site twice).` : `${r.queued} queued.`)
  }

  const stopCampaign = async () => {
    if (!campaign) return
    const r = await campaignApi.cancel(campaign.id)
    if (!r.ok) { setCampaignNote(r.error); return }
    const full = await campaignApi.get(campaign.id)
    if (full.ok) setCampaign(full.campaign)
    progressRef.current?.()
  }

  const begin = (refresh: boolean) => {
    if (useServer) { void startCampaign(); return }
    const { items: planned } = planBulk(targets(), clients, { refresh })
    setItems(planned)
    void run(planned)
  }

  const sum = bulkSummary(items)
  const serverItems = new Map((campaign?.items ?? []).map((i) => [i.host, i]))
  const csum = campaign ? campaignSummary(campaign) : null
  const btn = (extra: object = {}) => ({ border: `1px solid ${colors.border}`, borderRadius: 8, padding: '4px 12px', fontSize: 11, background: 'transparent', color: colors.cyan, ...extra })

  return (
    <details data-testid="bulk-panel" style={{ marginTop: 12, border: `1px solid ${colors.border}`, borderRadius: 10, padding: 10 }}>
      <summary style={{ fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>Prepare many businesses</summary>
      <p style={{ margin: '6px 0', fontSize: 10, color: colors.muted }}>
        Reads each website and saves it as a business you can open later. This only gathers information: no videos are made and no AI credits are used.
        {' '}Sizes are the most a run may hold, not a promise of speed.
      </p>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
        <label style={{ fontSize: 11 }}>Depth{' '}
          <select aria-label="Bulk depth" value={depth} disabled={running} onChange={(e) => setDepth(e.target.value as 'deep' | 'complete_profile')} style={{ fontSize: 11 }}>
            <option value="deep">Deep</option><option value="complete_profile">Complete profile</option>
          </select>
        </label>
        <label style={{ fontSize: 11 }}>Size{' '}
          <select aria-label="Bulk size" data-testid="bulk-tier" value={tier} disabled={running || keepPolling} onChange={(e) => { setTier(Number(e.target.value) as CampaignTier); setPicked(new Set()) }} style={{ fontSize: 11 }}>
            {CAMPAIGN_TIERS.map((t) => <option key={t} value={t}>Up to {t}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }} title={tier > BULK_MAX_BATCH ? 'Larger sizes always run in the background' : undefined}>
          <input type="checkbox" data-testid="bulk-background" checked={useServer} disabled={running || keepPolling || tier > BULK_MAX_BATCH} onChange={(e) => setBackground(e.target.checked)} />
          Keep going if I close this page
        </label>
        <button type="button" data-testid="bulk-select-all" disabled={running || keepPolling} onClick={() => setPicked(new Set(withSite.slice(0, tier).map((r) => r.id)))} style={btn({ color: colors.muted })}>Select first {Math.min(tier, withSite.length)}</button>
        <button type="button" disabled={running || picked.size === 0} onClick={() => setPicked(new Set())} style={btn({ color: colors.muted })}>Clear</button>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 160, overflowY: 'auto' }}>
        {withSite.map((r) => {
          const it = items.find((i) => i.target.id === r.id)
          const sv = serverItems.get(hostOf(r.website))
          return (
            <li key={r.id} style={{ display: 'flex', gap: 8, fontSize: 12, padding: '2px 0', alignItems: 'baseline' }}>
              <label style={{ display: 'flex', gap: 6, flex: 1, minWidth: 0 }}>
                <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.has(r.id)} disabled={running || keepPolling || (!picked.has(r.id) && picked.size >= tier)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(r.id)) n.delete(r.id); else if (n.size < tier) n.add(r.id); return n })} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
              </label>
              {sv && !it && <span data-status={sv.status} style={{ fontSize: 10, color: sv.status === 'failed' ? colors.danger || '#f87171' : colors.muted }} title={sv.error ?? undefined}>{SERVER_LABEL[sv.status]}{sv.pages ? ` · ${sv.pages} pages` : ''}{sv.error && sv.status !== 'done' ? ` — ${sv.error}` : ''}</span>}
              {it && <span data-status={it.status} style={{ fontSize: 10, color: it.status === 'failed' ? colors.danger || '#f87171' : colors.muted }} title={it.error}>{LABEL[it.status]}{it.pages ? ` · ${it.pages} pages` : ''}{it.error && it.status !== 'done' ? ` — ${it.error}` : ''}</span>}
              {it?.profile && (() => { const rd = bulkReadiness(it.profile); return <span data-testid={`ready-${it.target.id}`} title={rd.missing.length ? `Not found on the website: ${rd.missing.join(', ')}` : 'Everything checked was found'} style={{ fontSize: 10, color: colors.muted }}>{rd.found}/{rd.of} details found</span> })()}
            </li>
          )
        })}
      </ul>
      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-testid="bulk-start" disabled={running || keepPolling || picked.size === 0} onClick={() => begin(false)} style={btn()}>Prepare {picked.size || ''} selected</button>
        {csum && campaign && (
          <>
            <span role="status" data-testid="campaign-status" style={{ fontSize: 10, color: colors.muted }}>
              {campaign.cancelled ? 'Cancelled · ' : keepPolling ? 'Running in the background · ' : 'Finished · '}
              {csum.saved} saved · {csum.alreadySaved} already saved · {csum.failed} failed · {csum.waiting + csum.running} waiting · {csum.percent}%
            </span>
            {keepPolling && <button type="button" data-testid="campaign-cancel" onClick={() => void stopCampaign()} style={btn({ color: colors.muted })}>Cancel campaign</button>}
          </>
        )}
        {campaignNote && <span role="status" data-testid="campaign-note" style={{ fontSize: 10, color: colors.muted }}>{campaignNote}</span>}
        {running && <button type="button" data-testid="bulk-cancel" onClick={() => { signal.current.cancelled = true }} style={btn({ color: colors.muted })}>Cancel</button>}
        {!running && sum.failed + items.filter((i) => i.status === 'cancelled').length > 0 && (
          <button type="button" data-testid="bulk-retry" onClick={() => { const next = retryFailed(items); setItems(next); void run(next) }} style={btn()}>Retry failed</button>
        )}
        {!running && items.some((i) => i.status === 'cached') && <button type="button" data-testid="bulk-refresh" onClick={() => begin(true)} style={btn({ color: colors.muted })}>Refresh saved ones</button>}
        {items.length > 0 && <span role="status" style={{ fontSize: 10, color: colors.muted }}>{sum.done} saved · {sum.cached} already saved · {sum.failed} failed · {sum.skipped} skipped{sum.running ? ` · ${sum.running} in progress` : ''}</span>}
      </div>
      {plans.length > 0 && (
        <details data-testid="bulk-plans" style={{ marginTop: 8 }}>
          <summary style={{ fontSize: 11, cursor: 'pointer', color: colors.cyan }}>Review personalization plans ({plans.length})</summary>
          <p style={{ fontSize: 10, color: colors.muted, margin: '4px 0' }}>
            One plan per business from its own saved profile, for the video you chose, with the photos that business&apos;s own pages name. Nothing is applied and no video is made here. Open a business to check its photos and approve.
          </p>
          {campaignExceptions(plans).length > 0 && (
            <p data-testid="bulk-exceptions" style={{ fontSize: 10, color: colors.muted, margin: '4px 0' }}>
              {campaignExceptions(plans).length} of {plans.length} businesses need attention before their video is prepared.
            </p>
          )}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 200, overflow: 'auto' }}>
            {plans.map((p) => (
              <li key={p.website} style={{ fontSize: 11, padding: '3px 0', borderTop: `1px solid ${colors.border}` }}>
                <strong>{p.name}</strong> <span style={{ fontSize: 10, color: colors.muted }} title={p.readiness.missing.length ? `Not found: ${p.readiness.missing.join(', ')}` : undefined}>{p.readiness.found}/{p.readiness.of} details found</span>
                {p.picks.length > 0 && (
                  <div data-testid="bulk-picks" style={{ display: 'flex', gap: 4, margin: '3px 0', flexWrap: 'wrap' }}>
                    {p.picks.map((k, i) => (
                      <img key={`${k.role}${i}`} src={k.url} alt={`${k.label} (${k.role})`} title={`${k.label} — from ${k.sourceUrl}`} loading="lazy" style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 6, border: `1px solid ${colors.border}` }} />
                    ))}
                  </div>
                )}
                {p.problems.length > 0 && <div data-testid="bulk-problems" style={{ fontSize: 10, color: colors.muted }}>Needs attention: {p.problems.join(' · ')}</div>}
                <div data-testid="bulk-landing" style={{ fontSize: 10, color: colors.muted }}>Landing page: {p.landingPage.ready ? `can start with ${p.landingPage.includes.join(', ')}` : 'not enough published detail yet'}{p.landingPage.heldBack.length > 0 ? `. Held back until you confirm: ${p.landingPage.heldBack.join('; ')}` : ''}</div>
                <div style={{ color: colors.muted, overflowWrap: 'anywhere' }}>
                  {[p.headline && `Headline: ${p.headline}`, p.cta && `CTA: ${p.cta}`, p.offer && `Offer: ${p.offer}`, p.phone && `Phone: ${p.phone}`].filter(Boolean).join(' · ') || 'Nothing sourced to propose yet.'}
                </div>
              </li>
            ))}
          </ul>
          <a data-testid="bulk-plans-csv" download="personalization-plans.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(plansToCsv(plans))}`} style={{ fontSize: 11, color: colors.cyan }}>Download plans (CSV)</a>
        </details>
      )}
    </details>
  )
}
