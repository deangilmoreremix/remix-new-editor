/**
 * QA harness for PM-18 / PM-26: drives the REAL bulk path in a browser page, with persistence.
 *   CSV rows -> buildFactoryProjects -> BatchRecord (IndexedDB) -> createBulkRenderQueue -> exportPersonalizedVideo
 *   -> MP4 blobs saved in IndexedDB -> exportBatch (manifest + reports + split ZIPs).
 * No rendering code of its own. Served only by the dev server; not an entry of the production build.
 * The only fault injection is `failOnce` (a row that returns an error on its first attempt), and it is labelled as injected.
 */
import { createBulkRenderQueue, type BulkRenderFn } from '../../src/features/personalization/shared/personalization/bulkRenderQueue'
import { buildFactoryProjects, inferFieldMap } from '../../src/features/personalization/shared/personalization/bulkVideoFactory'
import {
  countBatch, createBatchPersistence, createBatchRecord, createIndexedDbBatchStore, itemsToRender, loadAndRecoverBatch, mergeProjects, queueSnapshotOf,
  type BatchPersistence, type BatchRecord, type BatchStore, type RecoverReport,
} from '../../src/features/personalization/shared/personalization/bulkBatchStore'
import { describeMp4, exportBatch, type BatchExport } from '../../src/features/personalization/shared/personalization/bulkZipExport'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../src/features/personalization/shared/personalization/preview/presets'
import { exportPersonalizedVideo } from '../../src/features/personalization/shared/personalization/webExport'
import type { PreviewAspectRatio, PreviewInputProps } from '../../src/features/personalization/shared/personalization/preview/types'

type Row = Record<string, string>
function parseCsv(text: string): Row[] {
  const rows: string[][] = []; let cur: string[] = []; let cell = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { cur.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(cell); cell = ''; if (cur.length > 1 || cur[0] !== '') rows.push(cur); cur = [] }
    else cell += c
  }
  if (cell || cur.length) { cur.push(cell); rows.push(cur) }
  const head = rows[0]
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, k) => [h, r[k] ?? ''])))
}

const w = window as unknown as Record<string, unknown>
const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null
const heapTotal = () => (performance as unknown as { memory?: { totalJSHeapSize: number } }).memory?.totalJSHeapSize ?? null

// Paid-boundary instrumentation (same as main.ts): any fetch to a MuAPI/OpenAI endpoint from this page is counted.
let paidCalls = 0
const realFetch = window.fetch.bind(window)
const requests: string[] = []
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  requests.push(url)
  if (/muapi|openai\.com|api\.beam\.cloud|\/api\/timeline-ai|\/api\/muapi/i.test(url)) paidCalls++
  return realFetch(input, init)
}) as typeof fetch

interface RenderMetric { label: string; attempt: number; injected: boolean; ok: boolean; ms: number; heapBefore: number | null; heapAfter: number | null; heapTotalAfter: number | null; bytes: number | null; at: number }
const METRICS_KEY = 'batch-harness-metrics'
const metrics: RenderMetric[] = (() => { try { return JSON.parse(localStorage.getItem(METRICS_KEY) ?? '[]') as RenderMetric[] } catch { return [] } })()
const pushMetric = (m: RenderMetric) => { metrics.push(m); try { localStorage.setItem(METRICS_KEY, JSON.stringify(metrics)) } catch { /* ignore */ } }

const OWNER = `tab-${Math.random().toString(36).slice(2, 8)}`
let store: BatchStore | null = null
let persistence: BatchPersistence | null = null
let queue: ReturnType<typeof createBulkRenderQueue> | null = null
let runPromise: Promise<unknown> | null = null
let projects: ReturnType<typeof buildFactoryProjects>['projects'] = []
let batchId = ''
let lastExport: BatchExport | null = null
const failOnce = new Map<string, number>()
const attemptsSeen = new Map<string, number>()

function summarizeProjects(master: PreviewInputProps, rows: Row[], built: ReturnType<typeof buildFactoryProjects>) {
  // "Editable project" here = a complete PreviewInputProps (the editor's own project shape) that is distinct per row, carries
  // that row's own text and colors, and survives a JSON round trip (so it can be saved and reopened). It is NOT proof that the
  // project was opened in the editor UI.
  let editable = 0; const ids = new Set<string>(); const names = new Set<string>(); const problems: string[] = []
  for (const p of built.projects) {
    if (!p.ready) continue
    const row = rows[p.rowIndex]
    const rt = JSON.parse(JSON.stringify(p.inputProps)) as PreviewInputProps
    const ok = rt.brand.businessName === row.business_name && rt.brand.offer === row.offer && rt.settings.brandColors.primary === row.primary_color
      && rt.brand.logoUrl === row.logo_url && rt.videoUrl === master.videoUrl && Array.isArray(rt.settings.layers)
    if (ok) { editable++; ids.add(p.id); names.add(row.business_name) } else problems.push(`row ${p.rowIndex + 1}: fields do not match the row`)
  }
  return { rows: rows.length, counts: built.counts, editableProjects: editable, distinctProjectIds: ids.size, distinctBusinessNames: names.size, problems }
}

const render: BulkRenderFn = async (o) => {
  const label = o.inputProps.brand.businessName
  const attempt = (attemptsSeen.get(label) ?? 0) + 1
  attemptsSeen.set(label, attempt)
  const heapBefore = heap(); const t0 = performance.now()
  const left = failOnce.get(label) ?? 0
  if (left > 0) {
    failOnce.set(label, left - 1)
    await new Promise((r) => setTimeout(r, 200))
    pushMetric({ label, attempt, injected: true, ok: false, ms: Math.round(performance.now() - t0), heapBefore, heapAfter: heap(), heapTotalAfter: heapTotal(), bytes: null, at: Date.now() })
    return { ok: false, reason: 'error', error: 'INJECTED FAULT (QA harness): this row was told to fail on its first attempt.' } as never
  }
  const r = await exportPersonalizedVideo(o)
  pushMetric({ label, attempt, injected: false, ok: r.ok, ms: Math.round(performance.now() - t0), heapBefore, heapAfter: heap(), heapTotalAfter: heapTotal(), bytes: r.ok ? r.blob.size : null, at: Date.now() })
  return r
}

const status = () => ({
  owner: OWNER, running: queue?.isRunning() ?? false, queue: queue?.counts() ?? null,
  batch: persistence ? countBatch(persistence.current()) : null, statuses: persistence?.current().items.map((i) => i.status) ?? [],
  errors: persistence?.errors() ?? [], heap: heap(), paidCalls,
})

w.__batch = {
  capabilities: () => ({ videoEncoder: typeof VideoEncoder, audioEncoder: typeof AudioEncoder, secure: window.isSecureContext, indexedDB: typeof indexedDB, memory: heap() !== null }),
  async init(o: { csvUrl: string, masterUrl: string, aspect: PreviewAspectRatio, base: string, batchId: string, limit?: number, dbName?: string, reset?: boolean, mode?: 'free' }) {
    const rows = parseCsv(await (await realFetch(o.csvUrl)).text()).slice(0, o.limit ?? 1000)
      .map((r) => ({ ...r, logo_url: r.logo_url.replace('__BASE__', o.base), product_image_url: r.product_image_url.replace('__BASE__', o.base) }))
    const settings = applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: o.aspect, durationInFrames: 150 }), 'product-showcase')
    const master: PreviewInputProps = {
      videoUrl: o.masterUrl, posterUrl: null, isImageSource: false, settings,
      brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }, audioUrl: null,
    }
    const map = inferFieldMap(Object.keys(rows[0]))
    const t0 = performance.now()
    const built = buildFactoryProjects('qa-master', master, rows, map, { extraAllowedOrigins: [new URL(o.base).origin] })
    const buildMs = Math.round(performance.now() - t0)
    projects = built.projects
    batchId = o.batchId
    store = createIndexedDbBatchStore({ dbName: o.dbName ?? 'qa-batch-harness' })
    if (o.reset) { await store.deleteBatch(batchId); localStorage.removeItem(METRICS_KEY); metrics.length = 0 }
    let recovery: RecoverReport | null = null; let resumed = false; let reimport: { added: number, skippedDuplicates: number } | null = null
    let batch: BatchRecord
    const existing = await store.loadBatch(batchId)
    if (existing) {
      resumed = true
      const rec = (await loadAndRecoverBatch(store, batchId, { ownerId: OWNER, staleAfterMs: 0 }))!
      recovery = rec.report
      // Duplicate prevention: importing the same rows again must add nothing.
      const merged = mergeProjects(rec.batch, built.projects, Date.now())
      reimport = { added: merged.added, skippedDuplicates: merged.skippedDuplicates }
      batch = merged.batch
    } else {
      batch = createBatchRecord({ batchId, masterId: 'qa-master', mode: o.mode ?? 'free', aspect: o.aspect, durationSec: settings.durationInFrames / 30, fieldMap: map, rows, projects: built.projects }).batch
    }
    await store.saveBatch(batch)
    const holder: { q?: ReturnType<typeof createBulkRenderQueue> } = {}
    persistence = createBatchPersistence({ store, batch, ownerId: OWNER, getBlob: (id) => holder.q!.getBlob(id), getMeta: (id) => { const s = holder.q!.items().find((i) => i.id === id); return { mimeType: s?.mimeType ?? null, extension: s?.extension ?? null } }, describeOutput: describeMp4, heartbeatMs: 3000 })
    queue = createBulkRenderQueue({ render, onChange: (items) => persistence!.onChange(items) })
    holder.q = queue
    const byId = new Map(built.projects.map((p) => [p.id, p]))
    queue.add(itemsToRender(batch).map((i) => ({ id: i.id, label: i.label, inputProps: byId.get(i.id)!.inputProps })))
    queue.restoreStatuses(queueSnapshotOf(batch))
    await persistence.flush()
    return { owner: OWNER, resumed, recovery, reimport, buildMs, projects: summarizeProjects(master, rows, built), batch: countBatch(persistence.current()), queued: queue.counts() }
  },
  /** Starts rendering in the background and returns at once; poll status(). `failOnceLabels` are labels that fail their first attempt (injected). */
  start(o: { limit?: number, failOnceLabels?: string[] } = {}) {
    for (const l of o.failOnceLabels ?? []) if (!attemptsSeen.has(l) && !metrics.some((m) => m.label === l)) failOnce.set(l, 1)
    runPromise = queue!.start({ limit: o.limit }).catch((e) => { console.error('queue.start failed', String(e)) })
    return true
  },
  cancel() { queue!.cancel() },
  retry(labels?: string[]) {
    const ids = labels ? projects.filter((p) => labels.includes(p.label)).map((p) => p.id) : undefined
    queue!.retry(ids)
    return queue!.counts()
  },
  /** Resume after a cancel: re-queue only the cancelled items (a failed row stays failed until it is retried on purpose). */
  retryCancelled() {
    const ids = persistence!.current().items.filter((i) => i.status === 'cancelled').map((i) => i.id)
    queue!.retry(ids)
    return queue!.counts()
  },
  async settle() { await runPromise; await persistence!.flush(); return status() },
  status,
  metrics: () => metrics.slice(),
  failedItems: () => persistence!.current().items.filter((i) => i.status === 'failed').map((i) => ({ label: i.label, error: i.error, attempts: i.attempts })),
  async exportZip(o: { capBytes: number }) {
    await persistence!.flush()
    lastExport = await exportBatch(store!, persistence!.current(), { capBytes: o.capBytes, paidGenerationRequests: paidCalls, generatedAt: new Date() })
    return { archives: lastExport.archives.map((a) => ({ name: a.name, bytes: a.bytes, sha256: a.sha256, files: a.files.length })), manifest: lastExport.manifest, usage: lastExport.usage, errorReport: lastExport.errorReport, unreadable: lastExport.unreadable, oversize: lastExport.oversize }
  },
  /** Uploads in 8 MB chunks (`<url>.0`, `<url>.1`, ...) so no single message to the driver is huge. Returns the chunk count. */
  async uploadArchive(i: number, url: string) {
    const a = lastExport!.archives[i]; const size = 8 * 1024 * 1024; let n = 0
    for (let off = 0; off < a.blob.size; off += size, n++) {
      const r = await realFetch(`${url}.${n}`, { method: 'PUT', body: await a.blob.slice(off, off + size).arrayBuffer() })
      if (!r.ok) throw new Error('upload failed')
    }
    return n
  },
  /** Reads every saved output back from IndexedDB and re-hashes it against the hash recorded when it was saved. */
  async verifyStore() {
    const out: Array<{ row: number, ok: boolean, error?: string }> = []
    for (const it of persistence!.current().items) {
      if (!it.output) continue
      try {
        const blob = await store!.getOutput(it.output.key)
        if (!blob) { out.push({ row: it.rowIndex + 1, ok: false, error: 'missing' }); continue }
        const ab = await blob.arrayBuffer()
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', ab))].map((b) => b.toString(16).padStart(2, '0')).join('')
        out.push({ row: it.rowIndex + 1, ok: digest === it.output.sha256 && ab.byteLength === it.output.bytes, error: digest === it.output.sha256 ? undefined : 'hash differs' })
      } catch (e) { out.push({ row: it.rowIndex + 1, ok: false, error: String(e) }) }
    }
    return out
  },
  async uploadOutput(label: string, url: string) {
    const it = persistence!.current().items.find((x) => x.label === label)
    if (!it?.output) return null
    const blob = await store!.getOutput(it.output.key)
    if (!blob) return null
    const r = await realFetch(url, { method: 'PUT', body: await blob.arrayBuffer() })
    return r.ok ? { ref: it.output, row: it.rowIndex + 1 } : null
  },
  items: () => persistence!.current().items.map((i) => ({ row: i.rowIndex + 1, label: i.label, status: i.status, attempts: i.attempts, interruptions: i.interruptions, error: i.error, hasOutput: !!i.output, renderMs: i.renderMs })),
  paidCalls: () => paidCalls,
  requests: () => requests.filter((u) => !u.startsWith('data:')).slice(-60),
}
document.getElementById('log')!.textContent = 'ready'
