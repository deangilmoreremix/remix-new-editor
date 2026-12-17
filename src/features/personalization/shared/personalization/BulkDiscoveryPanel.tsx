'use client'
/**
 * "Prepare many businesses": pick businesses from the Business Finder results, run Deep / Complete discovery for each,
 * and save every one as a reusable client profile. It stops there. No video is made and no AI credit is used; the user
 * opens each saved business afterwards, reviews it, and personalizes it through the normal flow.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { BULK_MAX_BATCH, RateLimitedError, bulkReadiness, bulkSummary, planBulk, retryFailed, runBulk, type BulkApi, type BulkItem, type BulkTarget } from './bulkDiscovery'
import { CAMPAIGN_TIERS, campaignActive, campaignSummary, cancelCampaign, createCampaign, finishedCount, getCampaign, listCampaigns, type CampaignItemStatus, type CampaignTier, type CampaignView } from './bulkCampaignClient'
import { createClient } from './clientProfile'
import { assetsFromRefs, hostOf, refsFromAssets, restoreAssetRefs, snapshotProfile, type SavedAssetRef } from './savedProfile'
import { libraryTemplateCandidates } from './guided/libraryCandidates'
import { approvePrep, chooseForSlot, matchesFilter, prepareBusiness, STATUS_LABEL, STRATEGIES, type BusinessPrep, type BusinessReview, type CampaignStrategy, type PhotoView, type PrepareInput, type PrepFilter, type SlotKey } from './bulkPrep'
import { reviewKey } from './bulkReviewStore'
import { planSnapshot, sourceVideoRef, type ApprovalsApi } from './bulkApprovalsSync'
import { useBulkApprovals } from './useBulkApprovals'
import { ApprovalSyncStatus } from './ApprovalSyncStatus'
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
  approvalsApi?: ApprovalsApi
  /** The roles of the approved source video; every business plan is built for them. Defaults to a standard layout. */
  roles?: readonly VideoRole[]
  /** The approved source video (its address and title), so each saved approval says which video it was made for. */
  video?: { url?: string | null; title?: string | null } | null
  /** Open one saved business in the normal flow, with its own photos loaded and the ones you chose preferred. */
  onOpenBusiness?: (clientId: string, opts: { preferred: string[] }) => void
  /** Draws one business on the approved source video. Passed by the modal (it needs the preview provider); absent in tests and standalone use. */
  renderPreview?: (args: { host: string; name: string; plan: BusinessPlanSummary | null; prep: BusinessPrep }) => React.ReactNode
}

export interface CampaignApi {
  create: typeof createCampaign
  get: typeof getCampaign
  list: typeof listCampaigns
  cancel: typeof cancelCampaign
}
const browserCampaignApi: CampaignApi = { create: createCampaign, get: getCampaign, list: listCampaigns, cancel: cancelCampaign }
const CAMPAIGN_POLL_MS = 4000

/** The photos in a discovery answer, as the small references a saved business keeps. */
const refsOf = (assets: unknown): SavedAssetRef[] => refsFromAssets(Array.isArray(assets) ? (assets as never) : [])

const json = async (res: Response): Promise<Record<string, any>> => { try { return await res.json() } catch { return {} } }

/** The real calls, through the same routes the single-business flow uses. */
export const browserBulkApi: BulkApi = {
  async start(websiteUrl, depth) {
    const res = await fetch('/api/personalization/discover-assets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ websiteUrl, depth }), credentials: 'same-origin' })
    const data = await json(res)
    if (res.status === 429) { const secs = Number(res.headers.get('Retry-After')); throw new RateLimitedError((Number.isFinite(secs) && secs > 0 ? secs : 30) * 1000) }
    if (!res.ok) throw new Error(res.status === 401 ? 'Sign in to prepare businesses' : typeof data.error === 'string' ? data.error : `Discovery failed (HTTP ${res.status})`)
    return typeof data.jobId === 'string' && (data.status === 'processing' || data.status === 'pending' || data.browserQueued)
      ? { jobId: data.jobId }
      : { profile: (data.businessProfile ?? null) as BeamBusinessProfile | null, assetCount: Array.isArray(data.discoveredAssets) ? data.discoveredAssets.length : 0, assets: refsOf(data.discoveredAssets) }
  },
  async poll(jobId) {
    const res = await fetch(`/api/personalization/discover-assets/status?jobId=${encodeURIComponent(jobId)}`, { credentials: 'same-origin' })
    const data = await json(res)
    if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : `Status lookup failed (HTTP ${res.status})`)
    const pages = typeof data.pagesCrawled === 'number' ? data.pagesCrawled : undefined
    if (data.status === 'complete') return { status: 'complete', pages, profile: (data.result?.businessProfile ?? null) as BeamBusinessProfile | null, assetCount: Array.isArray(data.result?.discoveredAssets) ? data.result.discoveredAssets.length : 0, assets: refsOf(data.result?.discoveredAssets) }
    if (data.status === 'error') return { status: 'error', error: typeof data.errorMessage === 'string' ? data.errorMessage : 'Discovery failed', pages }
    return { status: 'running', pages }
  },
  async cancel(jobId) {
    await fetch('/api/personalization/discover-assets/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId }), credentials: 'same-origin' })
  },
}

const SERVER_LABEL: Record<CampaignItemStatus, string> = { queued: 'Waiting', running: 'Reading website…', done: 'Saved', cached: 'Already saved', failed: 'Failed', cancelled: 'Cancelled' }
const LABEL: Record<BulkItem['status'], string> = { queued: 'Waiting', running: 'Reading website…', done: 'Saved', cached: 'Already saved', failed: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped' }

/** Why refreshing saved businesses is not offered for a background run. */
const REFRESH_IN_PAGE_NOTE = 'Refreshing saved businesses runs in this page. Choose 30 or fewer and turn off "Keep going if I close this page" to refresh.'

export function BulkDiscoveryPanel({ results, clients, saveClient, colors, onCampaignProgress, api = browserBulkApi, campaignApi = browserCampaignApi, approvalsApi, roles, video, onOpenBusiness, renderPreview }: Props) {
  const [previewing, setPreviewing] = useState<Record<string, boolean>>({})
  const withSite = useMemo(() => results.filter((r) => hostOf(r.website)).slice(0, 500), [results])
  const planRoles = useMemo(() => roles ?? deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false }), [roles])
  const [tier, setTier] = useState<CampaignTier>(30)
  // How the photos are chosen for every business, how the list is filtered, and what a person decided (kept in this browser).
  const [strategy, setStrategy] = useState<CampaignStrategy>('best_product')
  const [filter, setFilter] = useState<PrepFilter>('all')
  const [toApprove, setToApprove] = useState<Set<string>>(new Set())
  // Up to 30 can run in this page (it must stay open); the larger sizes always run in the background.
  const [background, setBackground] = useState(false)
  const useServer = tier > BULK_MAX_BATCH || background
  const [campaign, setCampaign] = useState<CampaignView | null>(null)
  const [campaignNote, setCampaignNote] = useState<string | null>(null)
  // Decisions are kept in this browser and, when signed in, on the account: they follow you to another device or tab.
  // A write made from an out-of-date copy is refused and shown as a conflict; it is never sent again on its own.
  const plansRef = useRef<Record<string, Record<string, unknown> | null>>({})
  const sourceVideo = useMemo(() => sourceVideoRef(video, planRoles), [video, planRoles])
  const approvals = useBulkApprovals({ campaignId: campaign?.id ?? '', sourceVideo, plansRef, api: approvalsApi })
  const reviews = approvals.reviews
  const changeReview = approvals.change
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

  const serverStatus = new Map((campaign?.items ?? []).map((i) => [i.host, i.status]))
  // One row per business that has been read, is being read, or is picked. Each is prepared from ITS OWN saved profile and photos only.
  const rows = withSite.flatMap((r) => {
    const host = reviewKey(r.website)
    const client = clients.find((x) => hostOf(x.website) === host)
    const sp = client?.savedProfile
    const it = items.find((i) => i.target.id === r.id)
    const sv = serverStatus.get(host)
    if (!sp && !it && !sv && !picked.has(r.id)) return []
    const runStatus: PrepareInput['runStatus'] =
      it ? it.status : sv === 'queued' ? 'queued' : sv === 'running' ? 'running' : sv === 'failed' ? 'failed' : sv === 'cancelled' ? 'cancelled' : sp ? 'done' : undefined
    const refs = sp ? restoreAssetRefs(sp, client?.website) : (it?.assets ?? [])
    const prep = prepareBusiness({ host, website: r.website || '', profile: sp?.profile ?? null, refs, roles: planRoles, strategy, review: reviews[host], runStatus, sourceVideoId: sourceVideo?.id ?? null })
    const plan = sp ? summarizeBusinessPlan({ name: r.name, website: r.website ?? '' }, sp.profile, planRoles, new Date(), prep, { candidates: libraryTemplateCandidates(), assets: assetsFromRefs(refs, host), ...(sourceVideo ? { sourceVideo: { title: sourceVideo.title } } : {}) }) : null
    return [{ r, host, client, prep, plan }]
  })
  const plans = rows.flatMap((x) => (x.plan ? [x.plan] : []))
  // What each approval is kept with, so another device can read the approved plan back without re-running discovery.
  plansRef.current = Object.fromEntries(rows.map((x) => [x.host, planSnapshot(x.prep, x.plan, x.client?.savedProfile?.profile)]))
  const shownRows = rows.filter((x) => matchesFilter(x.prep, filter))
  const counts = {
    ready: rows.filter((x) => x.prep.status === 'ready_for_review').length,
    approved: rows.filter((x) => x.prep.status === 'approved').length,
    attention: rows.filter((x) => matchesFilter(x.prep, 'attention')).length,
  }

  if (withSite.length < 2) return null

  const targets = (ids: ReadonlySet<string> = picked): BulkTarget[] => withSite.filter((r) => ids.has(r.id)).map((r) => ({ id: r.id, name: r.name, website: r.website || '', category: r.category, location: [r.address, r.city].filter(Boolean).join(', '), phone: r.phone }))

  const persist = (item: BulkItem) => {
    const snap = snapshotProfile(item.profile, depth, item.target.website, new Date(), item.assets ?? null)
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

  const startCampaign = async (ids?: ReadonlySet<string>) => {
    setCampaignNote(null)
    const r = await campaignApi.create({ tier, depth, businesses: targets(ids) })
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

  const begin = (refresh: boolean, ids?: ReadonlySet<string>) => {
    // A background campaign reuses every saved business that is still fresh and has no way to be told to read it again, so a refresh would quietly
    // do nothing. It is not started from here; the button is off in this mode and says why.
    if (useServer && refresh) { setCampaignNote(REFRESH_IN_PAGE_NOTE); return }
    if (useServer) { void startCampaign(ids); return }
    const { items: planned } = planBulk(targets(ids), clients, { refresh, depth })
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
        <label style={{ fontSize: 11 }}>Feature{' '}
          <select aria-label="Campaign strategy" data-testid="bulk-strategy" value={strategy} onChange={(e) => setStrategy(e.target.value as CampaignStrategy)} style={{ fontSize: 11 }}>
            {STRATEGIES.map((x) => <option key={x.id} value={x.id} title={x.help}>{x.label}</option>)}
          </select>
        </label>
        <button type="button" data-testid="bulk-prepare-all" disabled={running || keepPolling} onClick={() => { const ids = new Set(withSite.slice(0, tier).map((r) => r.id)); setPicked(ids); begin(false, ids) }} style={btn()}>Prepare all (first {Math.min(tier, withSite.length)})</button>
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
        {!running && items.some((i) => i.status === 'cached') && <button type="button" data-testid="bulk-refresh" onClick={() => begin(true)} disabled={useServer} title={useServer ? REFRESH_IN_PAGE_NOTE : undefined} style={btn({ color: colors.muted, ...(useServer ? { opacity: 0.5, cursor: 'not-allowed' } : {}) })}>Refresh saved ones</button>}
        {!running && useServer && items.some((i) => i.status === 'cached') && <span data-testid="bulk-refresh-note" style={{ fontSize: 10, color: colors.muted }}>{REFRESH_IN_PAGE_NOTE}</span>}
        {items.length > 0 && <span role="status" style={{ fontSize: 10, color: colors.muted }}>{sum.done} saved · {sum.cached} already saved · {sum.failed} failed · {sum.skipped} skipped{sum.running ? ` · ${sum.running} in progress` : ''}</span>}
      </div>
      {rows.length > 0 && (
        <details data-testid="bulk-plans" open style={{ marginTop: 8 }}>
          <summary style={{ fontSize: 11, cursor: 'pointer', color: colors.cyan }}>Review personalization plans ({rows.length})</summary>
          <p style={{ fontSize: 10, color: colors.muted, margin: '4px 0' }}>
            One plan per business, built from that business&apos;s own saved profile and its own photos, for the video you chose. Nothing is applied and no video is made here.
            Swap a photo if you disagree, approve what looks right, then open a business to carry on. Choices are kept in this browser and a new run does not overwrite them.
          </p>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '4px 0' }}>
            <label style={{ fontSize: 11 }}>Show{' '}
              <select aria-label="Filter businesses" data-testid="bulk-filter" value={filter} onChange={(e) => setFilter(e.target.value as PrepFilter)} style={{ fontSize: 11 }}>
                <option value="all">All</option>
                <option value="attention">Needs attention</option>
                <option value="missing">Missing required photos</option>
                <option value="low_confidence">Low-confidence photos</option>
                <option value="ready">Ready for review</option>
                <option value="approved">Approved</option>
              </select>
            </label>
            <span data-testid="bulk-counts" role="status" style={{ fontSize: 10, color: colors.muted }}>{counts.ready} ready for review · {counts.approved} approved · {counts.attention} need attention</span>
            <button type="button" data-testid="bulk-approve-selected" disabled={toApprove.size === 0} onClick={() => {
              // One call for the whole campaign: each business is still checked on its own against the revision this device last saw.
              approvals.changeMany(rows.filter((x) => toApprove.has(x.host)).map((x) => [x.host, approvePrep(reviews[x.host], x.prep)] as const))
              setToApprove(new Set())
            }} style={btn()}>Approve selected plans{toApprove.size ? ` (${toApprove.size})` : ''}</button>
          </div>
          <ApprovalSyncStatus approvals={approvals} nameOf={(host) => rows.find((x) => x.host === host)?.r.name ?? host} colors={colors} />
          {campaignExceptions(plans).length > 0 && (
            <p data-testid="bulk-exceptions" style={{ fontSize: 10, color: colors.muted, margin: '4px 0' }}>
              {campaignExceptions(plans).length} of {plans.length} businesses need attention before their video is prepared.
            </p>
          )}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 340, overflow: 'auto' }}>
            {shownRows.map(({ r, host, client, prep, plan }) => (
              <li key={host} data-testid={`bulk-row-${host}`} style={{ fontSize: 11, padding: '4px 0', borderTop: `1px solid ${colors.border}` }}>
                <label style={{ display: 'inline-flex', gap: 6, alignItems: 'baseline' }}>
                  <input type="checkbox" aria-label={`Approve ${r.name}`} checked={toApprove.has(host)} disabled={prep.missing.length > 0 || prep.status === 'approved' || prep.slots.length === 0 || !['ready_for_review', 'needs_approval'].includes(prep.status)} onChange={() => setToApprove((cur) => { const n = new Set(cur); if (n.has(host)) n.delete(host); else n.add(host); return n })} />
                  <strong>{r.name}</strong>
                </label>{' '}
                <span data-testid={`bulk-status-${host}`} data-status={prep.status} title={prep.statusWhy} style={{ fontSize: 10, color: colors.muted }}>{STATUS_LABEL[prep.status]}</span>
                {plan && <span style={{ fontSize: 10, color: colors.muted }} title={plan.readiness.missing.length ? `Not found: ${plan.readiness.missing.join(', ')}` : undefined}> · {plan.readiness.found}/{plan.readiness.of} details found</span>}
                {prep.statusWhy && !['ready_for_review', 'approved'].includes(prep.status) && <div style={{ fontSize: 10, color: colors.muted }}>{prep.statusWhy}</div>}
                {prep.slots.length > 0 && prep.photosFound > 0 ? (
                  <div data-testid="bulk-picks" style={{ display: 'flex', gap: 8, margin: '4px 0', flexWrap: 'wrap' }}>
                    {prep.slots.map((slot) => (
                      <div key={slot.key} data-testid={`slot-${host}-${slot.key}`} style={{ width: 92 }}>
                        {slot.pick ? (
                          <img src={slot.pick.url} alt={`${slot.label}: ${slot.pick.label}`} title={`${slot.pick.label} — from ${slot.pick.sourcePage}${slot.pick.reasons.length ? ` — ${slot.pick.reasons.join('; ')}` : ''}`} loading="lazy" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6, border: `1px solid ${colors.border}` }} />
                        ) : (
                          <div style={{ width: 44, height: 44, borderRadius: 6, border: `1px dashed ${colors.border}` }} aria-label={`${slot.label}: none`} />
                        )}
                        <div style={{ fontSize: 10, color: colors.muted }}>{slot.label}{slot.required && !slot.pick ? ' (needed)' : ''}{slot.pick ? ` · ${slot.fromReview ? 'your choice' : `${slot.confidence} confidence`}` : ''}</div>
                        {(slot.alternatives.length > 0 || slot.pick) && (
                          <select aria-label={`Replace ${slot.label} for ${r.name}`} data-testid={`replace-${host}-${slot.key}`} value="" style={{ fontSize: 10, maxWidth: 92 }} onChange={(e) => {
                            const v = e.target.value
                            if (!v) return
                            const chosen: PhotoView | null = v === '__none' ? null : slot.alternatives.find((a) => a.refId === v) ?? null
                            changeReview(host, chooseForSlot(reviews[host], slot.key as SlotKey, chosen))
                          }}>
                            <option value="">Replace…</option>
                            {slot.alternatives.map((a) => <option key={a.refId} value={a.refId}>{a.label}</option>)}
                            <option value="__none">Use none</option>
                          </select>
                        )}
                      </div>
                    ))}
                  </div>
                ) : plan && plan.picks.length > 0 ? (
                  <div data-testid="bulk-picks" style={{ display: 'flex', gap: 4, margin: '3px 0', flexWrap: 'wrap' }}>
                    {plan.picks.map((k, i) => (
                      <img key={`${k.role}${i}`} src={k.url} alt={`${k.label} (${k.role})`} title={`${k.label} — from ${k.sourceUrl}`} loading="lazy" style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 6, border: `1px solid ${colors.border}` }} />
                    ))}
                  </div>
                ) : null}
                {prep.presenterCandidates.length > 0 && (
                  <div data-testid={`presenters-${host}`} style={{ fontSize: 10, color: colors.muted }}>
                    People found on the site (never chosen for you; a presenter always needs your permission):{' '}
                    {prep.presenterCandidates.map((c) => c.label).join(', ')}
                  </div>
                )}
                {plan && (
                  <div data-testid={`bulk-videos-${host}`} style={{ fontSize: 10, color: colors.muted }}>
                    {plan.videos.length > 0
                      ? <>Videos in the library that suit this business (suggested, none chosen for you): {plan.videos.map((v) => `${v.title} (${v.level === 'general' ? 'general purpose' : v.level})`).join(' · ')}</>
                      : 'No video in the library is made for this kind of business; the source video above is used.'}
                  </div>
                )}
                {plan && plan.problems.length > 0 && <div data-testid="bulk-problems" style={{ fontSize: 10, color: colors.muted }}>Needs attention: {plan.problems.join(' · ')}</div>}
                {plan && <div data-testid="bulk-landing" style={{ fontSize: 10, color: colors.muted }}>Landing page: {plan.landingPage.ready ? `can start with ${plan.landingPage.includes.join(', ')}` : 'not enough published detail yet'}{plan.landingPage.heldBack.length > 0 ? `. Held back until you confirm: ${plan.landingPage.heldBack.join('; ')}` : ''}</div>}
                {plan && (plan.price || plan.link || plan.benefits.length > 0) && (
                  <div data-testid={`bulk-featured-${host}`} style={{ fontSize: 10, color: colors.muted, overflowWrap: 'anywhere' }}>
                    {[`Featured: ${plan.product ?? plan.service ?? ''}`, plan.price && `price ${plan.price}`, plan.link && `link ${plan.link}`, plan.benefits.length > 0 && `benefits ${plan.benefits.join(' · ')}`].filter(Boolean).join(' · ')}
                  </div>
                )}
                {plan && (
                  <div data-testid={`bulk-footage-${host}`} data-status={plan.footage.status} style={{ fontSize: 10, color: colors.muted, overflowWrap: 'anywhere' }}>
                    {plan.footage.status === 'missing' ? `No footage: ${plan.footage.reason}` : plan.footage.status === 'source' ? `Footage: ${plan.footage.reason}` : `Footage (suggested, not downloaded): ${plan.footage.video?.title ?? ''} — ${plan.footage.reason}`}
                  </div>
                )}
                {plan && (plan.brand.colors.length > 0 || plan.brand.headingFont || plan.brand.bodyFont) && (
                  <div data-testid={`bulk-brand-${host}`} style={{ fontSize: 10, color: colors.muted, overflowWrap: 'anywhere' }}>
                    {['Brand', plan.brand.colors.length > 0 && `colors ${plan.brand.colors.join(' ')}`, plan.brand.headingFont && `headings ${plan.brand.headingFont}${plan.brand.headingLook ? ` ${plan.brand.headingLook}` : ''}`, plan.brand.bodyFont && `text ${plan.brand.bodyFont}${plan.brand.bodyLook ? ` ${plan.brand.bodyLook}` : ''}`, plan.brand.tone && `tone (our guess) ${plan.brand.tone}`].filter(Boolean).join(' · ')}
                  </div>
                )}
                {plan && plan.speech.length > 0 && (
                  <div data-testid={`bulk-speech-${host}`} style={{ fontSize: 10, color: colors.muted, overflowWrap: 'anywhere' }}>
                    Spoken details (text only, nothing is generated): {plan.speech.map((v) => `${v.label}: ${v.value}`).join(' · ')}
                  </div>
                )}
                {plan && (
                  <div style={{ color: colors.muted, overflowWrap: 'anywhere' }}>
                    {[plan.headline && `Headline: ${plan.headline}`, plan.cta && `CTA: ${plan.cta}`, plan.offer && `Offer: ${plan.offer}`, plan.phone && `Phone: ${plan.phone}`].filter(Boolean).join(' · ') || 'Nothing sourced to propose yet.'}
                  </div>
                )}
                {renderPreview && previewing[host] && renderPreview({ host, name: r.name, plan: plan ?? null, prep })}
                <div style={{ display: 'flex', gap: 6, marginTop: 3 }}>
                  <button type="button" data-testid={`approve-${host}`} disabled={prep.missing.length > 0 || prep.status === 'approved' || !['ready_for_review', 'needs_approval'].includes(prep.status)} onClick={() => changeReview(host, approvePrep(reviews[host], prep))} style={btn({ padding: '2px 8px' })}>Approve plan</button>
                  {renderPreview && prep.slots.length > 0 && (
                    <button type="button" data-testid={`preview-${host}`} aria-pressed={!!previewing[host]} onClick={() => setPreviewing((cur) => ({ ...cur, [host]: !cur[host] }))} style={btn({ padding: '2px 8px' })}>{previewing[host] ? 'Hide preview' : 'Preview on video'}</button>
                  )}
                  {client && onOpenBusiness && (
                    <button type="button" data-testid={`open-${host}`} onClick={() => onOpenBusiness(client.id, { preferred: prep.slots.flatMap((s) => (s.pick ? [s.pick.refId] : [])) })} style={btn({ padding: '2px 8px', color: colors.muted })}>Open business</button>
                  )}
                </div>
              </li>
            ))}
            {shownRows.length === 0 && <li data-testid="bulk-nothing-shown" style={{ fontSize: 10, color: colors.muted, padding: '4px 0' }}>No business matches this filter.</li>}
          </ul>
          <a data-testid="bulk-plans-csv" download="personalization-plans.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(plansToCsv(plans))}`} style={{ fontSize: 11, color: colors.cyan }}>Download plans (CSV)</a>
        </details>
      )}
    </details>
  )
}
