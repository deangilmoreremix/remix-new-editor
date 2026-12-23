/**
 * PM-18 QA host page (100 businesses through the Postmill Bulk Create dialog). Mounts the REAL host engine (postmillHostEngine.ts: bridge runner + buildFactoryProjects + createBulkRenderQueue +
 * exportPersonalizedVideo + the durable bulkBatchStore in IndexedDB). The ONLY substitutes, all named here and in the README:
 *   - `upload`: a LOCAL same-origin sink (PUT /pm18/sink/<file>) instead of uploadPersonalizationAsset (needs a MuAPI key + live storage);
 *   - the bridge token is signed by a throwaway in-memory Ed25519 key held by the dev server (/pm18/token);
 *   - `extraAllowedOrigins` (the existing QA-only option) lets media URLs on THIS origin through the media-URL policy;
 *   - `exportVideo` wraps the real renderer to (a) record timings and (b) inject ONE labelled failure on the first attempt of the rows
 *     named in `?failOnce=` (fault injection so "retry one row" can be exercised; it is recorded as injected, never as a renderer failure).
 */
import { createPostmillHostEngine } from '../../src/features/personalization/shared/personalization/postmillHostEngine'
import { createIndexedDbBatchStore, countBatch, type BatchRecord } from '../../src/features/personalization/shared/personalization/bulkBatchStore'
import { exportBatch, type BatchExport } from '../../src/features/personalization/shared/personalization/bulkZipExport'
import { buildFactoryProjects } from '../../src/features/personalization/shared/personalization/bulkVideoFactory'
import { exportPersonalizedVideo } from '../../src/features/personalization/shared/personalization/webExport'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../src/features/personalization/shared/personalization/preview/presets'
import type { PreviewInputProps } from '../../src/features/personalization/shared/personalization/preview/types'

const w = window as unknown as Record<string, unknown>
const params = new URLSearchParams(location.search)
const POSTMILL_WINDOW_NAME = 'pm18-postmill'
const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null

// Paid-boundary instrumentation: any fetch from this page to a MuAPI / OpenAI / Beam endpoint is counted (the driver also counts at the network level).
let paidCalls = 0
const requests: string[] = []
const realFetch = window.fetch.bind(window)
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (requests.length < 2000) requests.push(url.slice(0, 200))
  if (/muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi/i.test(url)) paidCalls++
  return realFetch(input, init)
}) as typeof fetch

// Bridge traffic seen by this page (types and sizes only; no payload bodies).
const traffic: Array<{ t: number; dir: 'in' | 'out'; type: string; origin: string; state?: string; status?: string; row?: number }> = []
window.addEventListener('message', (e) => {
  const d = e.data as { type?: string; v?: number; payload?: { rowIndex?: number } } | null
  if (d && typeof d === 'object' && typeof d.type === 'string' && 'v' in d) traffic.push({ t: Date.now(), dir: 'in', type: d.type, origin: e.origin, row: d.payload?.rowIndex })
})

interface Metric { label: string; attempt: number; injected: boolean; ok: boolean; ms: number; heapAfter: number | null; bytes: number | null; at: number }
const METRICS_KEY = 'pm18-metrics'
const metrics: Metric[] = (() => { try { return JSON.parse(localStorage.getItem(METRICS_KEY) ?? '[]') as Metric[] } catch { return [] } })()
const pushMetric = (m: Metric) => { metrics.push(m); try { localStorage.setItem(METRICS_KEY, JSON.stringify(metrics)) } catch { /* ignore */ } }
const failOnce = new Set((params.get('failOnce') ?? '').split('|').filter(Boolean))
const attempts = new Map<string, number>()
let lastExport: BatchExport | null = null

const OWNER = `tab-${Math.random().toString(36).slice(2, 8)}`
const DB = 'pm18-remix-batches'
const store = createIndexedDbBatchStore({ dbName: DB })

async function main() {
  const cfg = await (await realFetch('/pm18/config')).json() as { publicKeyPem: string; postmillOrigin: string }
  const origin = location.origin
  const master: PreviewInputProps = {
    videoUrl: `${origin}/pm18-assets/master-16x9.mp4`, posterUrl: null, isImageSource: false, audioUrl: null,
    settings: applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: '16:9', durationInFrames: 150 }), 'product-showcase'),
    brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
  }

  const engine = createPostmillHostEngine({
    verifier: { apps: { smartvid: { origins: [cfg.postmillOrigin], key: { alg: 'EdDSA', publicKey: cfg.publicKeyPem } } } },
    issueToken: async (req) => {
      const r = await realFetch('/pm18/token', { method: 'POST', body: JSON.stringify(req) })
      if (!r.ok) throw new Error(`token endpoint ${r.status}`)
      return await r.json() as { token: string; expiresAt: number }
    },
    masters: [{ id: 'qa-master', label: 'QA master (product showcase, 16:9)' }],
    resolveMaster: async (id) => (id === 'qa-master' ? master : null),
    store, ownerId: OWNER, extraAllowedOrigins: [origin],
    exportVideo: async (o) => {
      const label = o.inputProps.brand.businessName
      const attempt = (attempts.get(label) ?? 0) + 1
      attempts.set(label, attempt)
      const t0 = performance.now()
      if (failOnce.has(label) && !metrics.some((m) => m.label === label)) {
        await new Promise((r) => setTimeout(r, 200))
        pushMetric({ label, attempt, injected: true, ok: false, ms: Math.round(performance.now() - t0), heapAfter: heap(), bytes: null, at: Date.now() })
        return { ok: false, reason: 'render-failed', error: 'INJECTED FAULT (QA harness): this row was told to fail on its first attempt.' }
      }
      const r = await exportPersonalizedVideo(o)
      pushMetric({ label, attempt, injected: false, ok: r.ok, ms: Math.round(performance.now() - t0), heapAfter: heap(), bytes: r.ok ? r.blob.size : null, at: Date.now() })
      return r
    },
    // LOCAL SINK (stands in for uploadPersonalizationAsset): stores the bytes next to this dev server and returns a same-origin https URL.
    upload: async (blob, meta) => {
      const name = `${meta.batchId}-row${String(meta.rowIndex + 1).padStart(3, '0')}-${meta.aspect.replace(':', 'x')}.${meta.extension}`
      const r = await realFetch(`/pm18/sink/${name}`, { method: 'PUT', body: blob })
      if (!r.ok) throw new Error(`sink answered ${r.status}`)
      return { url: `${origin}/storage/v1/object/public/personalization-assets/${name}` }
    },
    postTo: (source, message, to) => {
      const m = message as unknown as { type: string; payload?: { state?: string; status?: string; rowIndex?: number } }
      traffic.push({ t: Date.now(), dir: 'out', type: m.type, origin: to, state: m.payload?.state, status: m.payload?.status, row: m.payload?.rowIndex })
      ;(source as Window).postMessage(message, to)
    },
    onEvent: (e) => { (w.__events ||= []) as unknown[]; (w.__events as unknown[]).push(e) },
    onStoreError: (m) => { (w.__storeErrors ||= []) as string[]; (w.__storeErrors as string[]).push(m) },
    heartbeatMs: 3000,
  })
  engine.attach(window)

  let batchIdSeen = ''
  const batchIds = async () => (await store.listBatches()).sort((a, b) => a.createdAt - b.createdAt)

  w.__pm18 = {
    owner: OWNER, origin,
    capabilities: () => ({ videoEncoder: typeof VideoEncoder, audioEncoder: typeof AudioEncoder, secure: window.isSecureContext, indexedDB: typeof indexedDB }),
    openPostmill(url: string) { const p = window.open(url, POSTMILL_WINDOW_NAME); return !!p },
    /** After a reload: recover the newest unfinished batch and keep reporting to the Postmill window that is still open. */
    async resume() {
      const report = await engine.resumeUnfinished({
        reattach: () => { const win = window.open('', POSTMILL_WINDOW_NAME); return win ? { source: win, origin: cfg.postmillOrigin } : null },
      })
      return report
    },
    async batches() {
      const out: Array<{ batchId: string; counts: ReturnType<typeof countBatch>; items: Array<{ row: number; label: string; status: string; attempts: number; interruptions: number; error: string | null; hasOutput: boolean; sha256: string | null; bytes: number | null; durationSec: number | null; renderMs: number | null }> }> = []
      for (const s of await batchIds()) {
        const b = await store.loadBatch(s.batchId) as BatchRecord
        out.push({ batchId: b.batchId, counts: countBatch(b), items: b.items.map((i) => ({ row: i.rowIndex + 1, label: i.label, status: i.status, attempts: i.attempts, interruptions: i.interruptions, error: i.error, hasOutput: !!i.output, sha256: i.output?.sha256 ?? null, bytes: i.output?.bytes ?? null, durationSec: i.output?.durationSec ?? null, renderMs: i.renderMs })) })
        batchIdSeen = b.batchId
      }
      return out
    },
    async flush() { await engine.flush(); return engine.persistenceErrors() },
    /** Reads every saved output back from IndexedDB and returns its sha256 (so it can be compared with the sink and the served file). */
    async verifyStore(batchId: string) {
      const b = await store.loadBatch(batchId); if (!b) return []
      const res: Array<{ row: number; label: string; ok: boolean; sha256: string | null; bytes: number | null; error?: string }> = []
      for (const it of b.items) {
        if (!it.output) continue
        try {
          const blob = await store.getOutput(it.output.key)
          if (!blob) { res.push({ row: it.rowIndex + 1, label: it.label, ok: false, sha256: null, bytes: null, error: 'missing' }); continue }
          const ab = await blob.arrayBuffer()
          const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', ab))].map((x) => x.toString(16).padStart(2, '0')).join('')
          res.push({ row: it.rowIndex + 1, label: it.label, ok: sha === it.output.sha256 && ab.byteLength === it.output.bytes, sha256: sha, bytes: ab.byteLength })
        } catch (e) { res.push({ row: it.rowIndex + 1, label: it.label, ok: false, sha256: null, bytes: null, error: String(e) }) }
      }
      return res
    },
    /**
     * "Editable" check: rebuild every project of the stored batch from its stored rows + master (the same factory the engine used),
     * round-trip each inputProps through JSON, and compare with the row. Optionally re-render ONE project after changing its text.
     */
    async editable(batchId: string) {
      const b = await store.loadBatch(batchId); if (!b) return null
      const built = buildFactoryProjects('qa-master', master, b.rows, b.fieldMap, { extraAllowedOrigins: [origin] })
      const rows = b.rows
      const problems: string[] = []
      const ids = new Set<string>(); const names = new Set<string>(); let ok = 0
      for (const p of built.projects) {
        if (!p.ready) continue
        const rt = JSON.parse(JSON.stringify(p.inputProps)) as PreviewInputProps
        const row = rows[p.rowIndex]
        const same = JSON.stringify(rt) === JSON.stringify(p.inputProps) && rt.brand.businessName === row.businessName && rt.brand.offer === row.offer
          && rt.brand.headline === row.headline && rt.brand.cta === row.cta && rt.brand.logoUrl === row.logoUrl && rt.settings.brandColors.primary === row.primaryColor && rt.videoUrl === master.videoUrl
        if (same) { ok++; ids.add(p.id); names.add(row.businessName) } else problems.push(`row ${p.rowIndex + 1}: stored row and rebuilt project differ`)
      }
      return { rows: rows.length, ready: built.counts.ready, roundTripOk: ok, distinctIds: ids.size, distinctNames: names.size, problems }
    },
    /** Re-render ONE stored row after editing its text (real renderer), upload to the local sink and return the URL. */
    async reRender(batchId: string, rowIndex: number, edits: { businessName?: string; headline?: string; offer?: string; cta?: string }) {
      const b = await store.loadBatch(batchId); if (!b) throw new Error('no such batch')
      const built = buildFactoryProjects('qa-master', master, b.rows, b.fieldMap, { extraAllowedOrigins: [origin] })
      const project = built.projects[rowIndex]
      const edited = JSON.parse(JSON.stringify(project.inputProps)) as PreviewInputProps
      edited.brand = { ...edited.brand, ...edits }
      const t0 = performance.now()
      const r = await exportPersonalizedVideo({ inputProps: edited, signal: new AbortController().signal, onProgress: () => {} })
      if (!r.ok) throw new Error(`re-render failed: ${r.error}`)
      const name = `edited-row${String(rowIndex + 1).padStart(2, '0')}.mp4`
      const up = await realFetch(`/pm18/sink/${name}`, { method: 'PUT', body: r.blob })
      return { name, url: `${origin}/pm18/sink/${name}`, bytes: r.blob.size, ms: Math.round(performance.now() - t0), edits, from: project.inputProps.brand, ok: up.ok }
    },
    memory: () => { const m = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory; return m ? { used: m.usedJSHeapSize, total: m.totalJSHeapSize, limit: m.jsHeapSizeLimit } : null },
    /** IndexedDB / origin storage usage and quota (what the browser says), plus whether the origin is persistent. */
    async storage() {
      const est = await navigator.storage.estimate() as { usage?: number; quota?: number; usageDetails?: Record<string, number> }
      return { usage: est.usage ?? null, quota: est.quota ?? null, indexedDB: est.usageDetails?.indexedDB ?? null, persisted: await navigator.storage.persisted?.() }
    },
    /** Export the stored batch with the real bulkZipExport (manifest.json, error-report.csv, usage-report.json in every archive). */
    async exportZip(batchId: string, o: { capBytes: number; paidGenerationRequests: number }) {
      const b = await store.loadBatch(batchId); if (!b) throw new Error('no such batch')
      lastExport = await exportBatch(store, b, { capBytes: o.capBytes, paidGenerationRequests: o.paidGenerationRequests, generatedAt: new Date(), namePrefix: `batch-pm18-remix-${batchId}` })
      return { archives: lastExport.archives.map((a) => ({ name: a.name, bytes: a.bytes, sha256: a.sha256, files: a.files.length })), manifest: lastExport.manifest, usage: lastExport.usage, errorReport: lastExport.errorReport, unreadable: lastExport.unreadable, oversize: lastExport.oversize }
    },
    /** Uploads archive i in 8 MB chunks (`<url>.0`, `<url>.1`, ...) so no single message to the driver is huge. */
    async uploadArchive(i: number, url: string) {
      const a = lastExport!.archives[i]; const size = 8 * 1024 * 1024; let n = 0
      for (let off = 0; off < a.blob.size; off += size, n++) {
        const r = await realFetch(`${url}.${n}`, { method: 'PUT', body: await a.blob.slice(off, off + size).arrayBuffer() })
        if (!r.ok) throw new Error('upload failed')
      }
      return n
    },
    /** The persisted rows and the master turned back into projects (what "editable" is checked against): ids, names and the first inputProps. */
    async projectSummaries(batchId: string) {
      const b = await store.loadBatch(batchId); if (!b) return null
      const built = buildFactoryProjects('qa-master', master, b.rows, b.fieldMap, { extraAllowedOrigins: [origin] })
      return built.projects.map((p) => ({ row: p.rowIndex + 1, id: p.id, ready: p.ready, name: p.inputProps.brand.businessName, keys: Object.keys(p.inputProps).sort() }))
    },
    paidCalls: () => paidCalls,
    metrics: () => metrics.slice(),
    traffic: () => traffic.slice(),
    requests: () => requests.slice(),
    heap,
    events: () => (w.__events as unknown[]) ?? [],
    storeErrors: () => (w.__storeErrors as string[]) ?? [],
    lastBatchId: () => batchIdSeen,
  }
  if (params.get('resume') === '1') (w.__pm18 as { resume: () => Promise<unknown> }).resume().then((r) => { w.__resumeReport = r }).catch((e) => { w.__resumeReport = { error: String(e) } })
  document.getElementById('log')!.textContent = 'ready'
}
main().catch((e) => { document.getElementById('log')!.textContent = `FAILED ${String(e)}` })
