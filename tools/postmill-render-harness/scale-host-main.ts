/**
 * Scale-100 QA host page (derived from paid-host-main.ts; adds fixture saved profiles, the project-count/editable checks and an edited re-render). Mounts the REAL durable host engine (postmillHostEngine.ts: bridge runner + verifier + token check +
 * buildFactoryProjects + createBulkRenderQueue + exportPersonalizedVideo (@remotion/web-renderer) + the bulkBatchStore in IndexedDB) AND the REAL
 * paid-generation hook (bulkGeneration.ts: validation, estimate, limits, ledger, dedupe, cache). Substitutes, all local and labelled:
 *   - the "Postmill window" is a same-origin iframe (/paid/dialog) that this page drives with real bridge envelopes: this is NOT the
 *     Postmill dialog and proves nothing about its UI;
 *   - the bridge token comes from /paid/token (a stand-in for the Netlify function; it grants spend only when asked and within a ceiling);
 *   - the provider is a STAND-IN (/paid/provider): it records the request and returns a local picture. It is NOT a MuAPI model.
 *   - `upload` stores the MP4 through /paid/sink instead of the production uploader.
 * `?resume=1` resumes an unfinished batch after a reload (reattaching to the iframe).
 */
import { createPostmillHostEngine } from '../../src/features/personalization/shared/personalization/postmillHostEngine'
import { createIndexedDbBatchStore, countBatch, type BatchRecord } from '../../src/features/personalization/shared/personalization/bulkBatchStore'
import { exportPersonalizedVideo } from '../../src/features/personalization/shared/personalization/webExport'
import { createBulkGenerate, type ApprovedGeneration, type GenerationProvider, type ModelCatalogLike } from '../../src/features/personalization/shared/personalization/bulkGeneration'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../src/features/personalization/shared/personalization/preview/presets'
import type { PreviewInputProps } from '../../src/features/personalization/shared/personalization/preview/types'
import { buildFactoryProjects } from '../../src/features/personalization/shared/personalization/bulkVideoFactory'
import { saveFixtureClients, rowsFromSavedClients, type FixtureBusiness } from './scale-fixtures'
import { buildEnvelope, type BridgeMessageType } from '../../services/postmill/bridge/src/protocol'

const w = window as unknown as Record<string, unknown>
const params = new URLSearchParams(location.search)
const realFetch = window.fetch.bind(window)

// Every outbound request that could be a paid or cloud call is counted at the fetch boundary.
const providerRequests: string[] = []
const otherPaidLike: string[] = []
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url.includes('/paid/provider') && !url.includes('provider-log')) providerRequests.push(url)
  else if (/muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi|supabase|anthropic/i.test(url)) otherPaidLike.push(url)
  return realFetch(input, init)
}) as typeof fetch

interface Metric { label: string; ok: boolean; ms: number; at: number; aspect: string }
const metrics: Metric[] = []
const OWNER = `tab-${Math.random().toString(36).slice(2, 8)}`
const store = createIndexedDbBatchStore() /* the app's own default database (smartvideo-bulk-batches) */
const catalog: ModelCatalogLike = { find: (id, kind) => (kind === 'image' && id === 'qa-standin-image' ? { id, inputs: { prompt: {}, aspect_ratio: { enum: ['16:9', '9:16', '1:1'] } } } : null) }
let approved: ApprovedGeneration | null = null
let spendRequest: { maxJobs: number; maxSpendUsd: number } | null = null
const usages: unknown[] = []

// Counted once, at the fetch boundary above (this uses window.fetch).
const countedProvider: GenerationProvider = async (request) => {
  const r = await fetch('/paid/provider', { method: 'POST', body: JSON.stringify(request) })
  if (!r.ok) throw new Error(`stand-in provider answered ${r.status}`)
  return await r.json() as { url: string }
}

type Posted = { type: string; payload: Record<string, unknown> }
const inbox: Posted[] = []
let frame: HTMLIFrameElement
const bc = new BroadcastChannel('paid-dialog')
bc.onmessage = (e) => { if (e.data?.kind === 'in' && e.data.data?.type) inbox.push({ type: e.data.data.type, payload: e.data.data.payload ?? {} }) }

async function main() {
  const cfg = await (await realFetch('/paid/config')).json() as { publicKeyPem: string; origin: string; ceiling: { maxJobs: number; maxSpendUsd: number } }
  const origin = location.origin
  const master: PreviewInputProps = {
    videoUrl: `${origin}/paid/assets/master-16x9.mp4`, posterUrl: null, isImageSource: false, audioUrl: null,
    settings: applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: '16:9', durationInFrames: 150 }), 'product-showcase'),
    brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
  }
  frame = document.createElement('iframe'); frame.src = '/paid/dialog'; document.body.appendChild(frame)
  await new Promise((r) => frame.addEventListener('load', r, { once: true }))

  const engine = createPostmillHostEngine({
    verifier: { apps: { smartvid: { origins: [cfg.origin], key: { alg: 'EdDSA', publicKey: cfg.publicKeyPem } } } },
    issueToken: async (req) => {
      const r = await realFetch('/paid/token', { method: 'POST', body: JSON.stringify({ ...req, ...(spendRequest ? { spend: spendRequest } : {}) }) })
      if (!r.ok) throw new Error(`token endpoint ${r.status}`)
      return await r.json() as { token: string; expiresAt: number; spend?: { approved: true; maxJobs: number; maxSpendUsd: number } }
    },
    masters: [{ id: 'qa-master', label: 'QA master (product showcase, 16:9)' }],
    resolveMaster: async (id) => (id === 'qa-master' ? master : null),
    store, ownerId: OWNER, extraAllowedOrigins: [origin],
    generate: createBulkGenerate({ getApproved: () => approved, catalog, provider: countedProvider, media: { extraAllowedOrigins: [origin] }, onUsage: (u) => usages.push(u) }),
    exportVideo: async (o) => {
      const label = o.inputProps.brand.businessName
      const t0 = performance.now()
      const r = await exportPersonalizedVideo(o)
      metrics.push({ label, aspect: o.inputProps.settings.aspectRatio, ok: r.ok, ms: Math.round(performance.now() - t0), at: Date.now() })
      return r
    },
    upload: async (blob, meta) => {
      const name = `${meta.batchId}-row${String(meta.rowIndex + 1).padStart(2, '0')}-${meta.aspect.replace(':', 'x')}.${meta.extension}`
      const r = await realFetch(`/paid/sink/${name}`, { method: 'PUT', body: blob })
      if (!r.ok) throw new Error(`sink answered ${r.status}`)
      return { url: `${origin}/paid/sink/${name}` }
    },
    postTo: (source, message, to) => { (source as Window).postMessage(message, to) },
    onStoreError: (m) => { (w.__storeErrors ||= []) as string[]; (w.__storeErrors as string[]).push(m) },
    heartbeatMs: 3000,
  })
  engine.attach(window)

  const sendToHost = (env: unknown) => bc.postMessage({ kind: 'out', env })
  const waitFor = async (pred: () => boolean, ms: number, what: string) => { const t0 = Date.now(); while (!pred()) { if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`); await new Promise((r) => setTimeout(r, 100)) } }
  const tokens = new Map<string, string>()
  const tokenFor = async (batchId: string) => {
    if (tokens.has(batchId)) return tokens.get(batchId)!
    const before = inbox.length
    sendToHost(buildEnvelope('hello', 'smartvid', batchId, { client: 'postmill-bulk-create', protocol: 1 } as never))
    await waitFor(() => inbox.slice(before).some((m) => m.type === 'capabilities' || m.type === 'error'), 10_000, 'capabilities')
    const caps = inbox.slice(before).find((m) => m.type === 'capabilities')
    if (!caps) throw new Error(`no capabilities: ${JSON.stringify(inbox.slice(before))}`)
    w.__lastCaps = caps.payload
    tokens.set(batchId, caps.payload.token as string)
    return caps.payload.token as string
  }
  const send = async (type: BridgeMessageType, payload: unknown, batchId: string) =>
    sendToHost(buildEnvelope(type, 'smartvid', batchId, payload as never, { token: await tokenFor(batchId) }))
  const finished = (since: number) => inbox.slice(since).some((m) => (m.type === 'progress' && ['finished', 'cancelled'].includes(String((m.payload as { state?: string }).state))) || m.type === 'error')

  w.__paid = {
    origin, owner: OWNER, ceiling: cfg.ceiling,
    async start(o: { batchId: string; mode: 'free' | 'hybrid' | 'full'; rows: Array<Record<string, string>>; fieldMap: Record<string, string>; aspects?: string[]; approved?: ApprovedGeneration | null; spend?: { maxJobs: number; maxSpendUsd: number } | null; wait?: boolean; timeoutMs?: number }) {
      approved = o.approved ?? null; spendRequest = o.spend ?? null; tokens.delete(o.batchId)
      const since = inbox.length
      await send('start-batch', { masterId: 'qa-master', mode: o.mode, aspectRatios: o.aspects ?? ['16:9'], fieldMap: o.fieldMap, rows: o.rows }, o.batchId)
      if (o.wait !== false) await waitFor(() => finished(since), o.timeoutMs ?? 600_000, 'batch finished')
      return inbox.slice(since).length
    },
    async cancel(batchId: string) { await send('cancel', {}, batchId) },
    async retryRow(batchId: string, rowIndex: number) { const since = inbox.length; await send('retry-row', { rowIndex }, batchId); await waitFor(() => finished(since), 600_000, 'retry finished') },
    async waitFinished(sinceIndex: number, ms = 600_000) { await waitFor(() => finished(sinceIndex), ms, 'finished') },

    /** FIXTURE business profiles saved through the app's own saveClient/snapshotProfile path, then read back and turned into Bulk Create rows. */
    saveFixtures(list: FixtureBusiness[]) { return saveFixtureClients(list, origin) },
    rowsFromSaved() { return rowsFromSavedClients() },
    /** Rebuild every project of the stored batch from its stored rows + master, round-trip each through JSON and compare with its row. */
    async editable(batchId: string) {
      const b = await store.loadBatch(batchId); if (!b) return null
      const built = buildFactoryProjects('qa-master', master, b.rows, b.fieldMap, { extraAllowedOrigins: [origin] })
      const problems: string[] = []; const ids = new Set<string>(); const names = new Set<string>(); let ok = 0
      for (const p of built.projects) {
        if (!p.ready) { problems.push(`row ${p.rowIndex + 1}: not ready ${p.issues.join(';')}`); continue }
        const rt = JSON.parse(JSON.stringify(p.inputProps)) as PreviewInputProps
        const row = b.rows[p.rowIndex]
        const same = JSON.stringify(rt) === JSON.stringify(p.inputProps) && rt.brand.businessName === row.businessName && rt.brand.offer === row.offer && rt.brand.headline === row.headline
          && rt.brand.cta === row.cta && rt.brand.logoUrl === row.logoUrl && rt.brand.productUrl === row.productUrl && rt.settings.brandColors.primary === row.primaryColor && rt.settings.brandColors.accent === row.accentColor
        if (same) { ok++; ids.add(p.id); names.add(row.businessName) } else problems.push(`row ${p.rowIndex + 1}: stored row and rebuilt project differ`)
      }
      return { rows: b.rows.length, storedProjects: b.projects.length, storedItems: b.items.length, ready: built.counts.ready, invalid: built.counts.invalid, duplicates: built.counts.duplicates, roundTripOk: ok, distinctIds: ids.size, distinctNames: names.size, problems }
    },
    /** Re-render ONE stored project after editing its text (real renderer) and put it in the sink: proves the stored project can be opened, edited and rendered. */
    async reRender(batchId: string, rowIndex: number, edits: { businessName?: string; headline?: string; offer?: string; cta?: string }) {
      const b = await store.loadBatch(batchId); if (!b) throw new Error('no such batch')
      const built = buildFactoryProjects('qa-master', master, b.rows, b.fieldMap, { extraAllowedOrigins: [origin] })
      const edited = JSON.parse(JSON.stringify(built.projects[rowIndex].inputProps)) as PreviewInputProps
      edited.brand = { ...edited.brand, ...edits }
      const r = await exportPersonalizedVideo({ inputProps: edited, signal: new AbortController().signal, onProgress: () => {} })
      if (!r.ok) throw new Error(`re-render failed: ${r.error}`)
      const name = `edited-row${String(rowIndex + 1).padStart(3, '0')}.mp4`
      const up = await realFetch(`/paid/sink/${name}`, { method: 'PUT', body: r.blob })
      return { name, bytes: r.blob.size, ok: up.ok, edits }
    },
    memory: () => { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; return m ? m.usedJSHeapSize : null },
    caps: () => w.__lastCaps,
    inbox: () => inbox.slice(), inboxLength: () => inbox.length,
    async resume() {
      return engine.resumeUnfinished({ reattach: () => ({ source: frame.contentWindow as Window, origin }) })
    },
    async batches() {
      const out: Array<{ batchId: string; mode: string; generation: unknown; counts: ReturnType<typeof countBatch>; items: Array<{ row: number; label: string; aspect: string; status: string; attempts: number; interruptions: number; hasOutput: boolean; sha256: string | null; bytes: number | null }> }> = []
      for (const s of (await store.listBatches()).sort((a, b) => a.createdAt - b.createdAt)) {
        const b = await store.loadBatch(s.batchId) as BatchRecord
        out.push({
          batchId: b.batchId, mode: b.mode, generation: b.generation ?? null, counts: countBatch(b),
          items: b.items.map((i) => ({ row: i.rowIndex + 1, label: i.label, aspect: i.id.split('@')[1] ?? '', status: i.status, attempts: i.attempts, interruptions: i.interruptions, hasOutput: !!i.output, sha256: i.output?.sha256 ?? null, bytes: i.output?.bytes ?? null })),
        })
      }
      return out
    },
    async flush() { await engine.flush(); return engine.persistenceErrors() },
    providerCalls: () => providerRequests.length,
    otherPaidLike: () => otherPaidLike.slice(),
    usages: () => usages.slice(),
    metrics: () => metrics.slice(),
    storeErrors: () => (w.__storeErrors as string[]) ?? [],
  }
  if (params.get('resume') === '1') (w.__paid as { resume: () => Promise<unknown> }).resume().then((r) => { w.__resumeReport = r }).catch((e) => { w.__resumeReport = { error: String(e) } })
  document.getElementById('log')!.textContent = 'ready'
}
main().catch((e) => { document.getElementById('log')!.textContent = `FAILED ${String(e)}`; console.error(e) })
