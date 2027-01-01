/**
 * One batch of personalized videos, start to finish: the queue (pause / resume / cancel / retry, duplicates skipped), the lanes that keep
 * memory low, the speech cache, the saved checkpoint (so finished MP4s survive a reload and only the rest is made after Resume), and the
 * downloads (each MP4, one ZIP, a recipient -> video manifest).
 */
import type { PreviewInputProps } from '../../preview/types'
import { BatchPersonalizationQueue, idbQueueStore, type BatchJob, type QueueStore } from './BatchPersonalizationQueue'
import { idbBlobStore, memoryBlobStore, type AudioBlobStore } from './speechBatch'
import { SpeechCache } from './speechIsolationCache'
import { Lane, analyzeTemplate, browserDeps, personalizedVideoProcessor, type BatchDeps, type VideoBatchConfig, type VideoJobResult } from './personalizedVideoBatch'
import { toBatchRecord, type Recipient } from './recipients'
import { toCsv } from './csvSafe'
import { blobSink, writeZip, zipNames, type ZipFile, type ZipSink } from './zipStore'

export const VIDEO_BLOBS_PREFIX = 'personalization-batch-video-mp4:'
const META_PREFIX = 'personalization-batch-video-meta:'
export const LAST_RUN_KEY = 'personalization.batch.video.v1'

export interface PersistedRun {
  version: 1
  batchId: string
  config: VideoBatchConfig
  recipients: Recipient[]
  template: PreviewInputProps
  templateSignature: string
  approvedSignature: string
  createdAt: string
  concurrency: number
}

const memMeta = new Map<string, PersistedRun>()
async function kv() { return typeof indexedDB === 'undefined' ? null : await import('idb-keyval') }
export async function saveRun(run: PersistedRun): Promise<void> { memMeta.set(run.batchId, run); try { await (await kv())?.set(META_PREFIX + run.batchId, run) } catch { /* memory copy only */ } }
export async function loadRun(batchId: string): Promise<PersistedRun | null> { try { const v = await (await kv())?.get<PersistedRun>(META_PREFIX + batchId); if (v) return v } catch { /* fall through */ } return memMeta.get(batchId) ?? null }
export async function deleteRun(batchId: string): Promise<void> { memMeta.delete(batchId); try { await (await kv())?.del(META_PREFIX + batchId) } catch { /* ignore */ } }

export const rememberLastRun = (batchId: string | null) => { try { if (batchId) localStorage.setItem(LAST_RUN_KEY, JSON.stringify({ batchId })); else localStorage.removeItem(LAST_RUN_KEY) } catch { /* not remembered */ } }
export const lastRunId = (): string | null => { try { const v = JSON.parse(localStorage.getItem(LAST_RUN_KEY) || 'null'); return v?.batchId ? String(v.batchId) : null } catch { return null } }

const stripBlob = (u: string | null | undefined) => (u && /^blob:/i.test(u) ? null : u ?? null)
/** Same approved design = same signature. Blob URLs and the audio mix are left out (they change on every load). */
export function templateSignature(t: PreviewInputProps): string {
  const s = JSON.stringify({ v: stripBlob(t.videoUrl), brand: { ...t.brand, logoUrl: stripBlob(t.brand.logoUrl), productUrl: stripBlob(t.brand.productUrl), serviceUrl: stripBlob(t.brand.serviceUrl) }, settings: { ...t.settings, audioTracks: undefined, audio: undefined, captions: undefined } })
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0).toString(36)
}
const hasDeadUrls = (t: PreviewInputProps) => /^blob:/i.test(t.videoUrl ?? '') || /^blob:/i.test(t.brand.logoUrl ?? '')

export interface RunServices {
  deps?: BatchDeps
  blobs?: AudioBlobStore
  store?: QueueStore<VideoJobResult>
  cache?: SpeechCache
  now?: () => number
}

export interface RunSummary {
  state: string
  total: number
  done: number
  failed: number
  cancelled: number
  queued: number
  running: number
  duplicate: number
  /** Videos made in this page session. */
  madeThisSession: number
  wallMs: number
  avgVideoMs: number | null
  avgRenderMs: number | null
  avgSpeechMs: number | null
  speechCacheHits: number
  speechCacheMisses: number
  speechCacheHitRate: number | null
  peakHeapMB: number | null
}

export class VideoBatchRun {
  readonly queue: BatchPersonalizationQueue<VideoJobResult>
  readonly blobs: AudioBlobStore
  readonly cache: SpeechCache
  readonly recipients = new Map<string, Recipient>()
  private cacheStats = { cacheHits: 0, cacheMisses: 0 }
  private startedAt = 0
  private endedAt = 0
  private heapTimer: ReturnType<typeof setInterval> | null = null
  private peakHeap = 0
  private sessionIds = new Set<string>()
  /** How many times the approved design was analysed for this run (the one analysis is shared by every recipient; recorded in the manifest). */
  private analysisRuns = 0

  private constructor(readonly persisted: PersistedRun, private svc: RunServices) {
    this.blobs = svc.blobs ?? idbBlobStore(VIDEO_BLOBS_PREFIX)
    this.cache = svc.cache ?? new SpeechCache()
    for (const r of persisted.recipients) this.recipients.set(r.id, r)
    const analysis = analyzeTemplate(persisted.template, persisted.config.outputHeight)
    this.analysisRuns += 1
    const deps = svc.deps ?? browserDeps()
    const processor = personalizedVideoProcessor({
      config: persisted.config, analysis, recipients: this.recipients, blobs: this.blobs, cache: this.cache, deps,
      speechLane: new Lane(), renderLane: new Lane(), stats: this.cacheStats,
    })
    this.queue = new BatchPersonalizationQueue<VideoJobResult>({
      store: svc.store ?? idbQueueStore<VideoJobResult>(`video-${persisted.batchId}`),
      processor: async (rec, ctx) => { const r = await processor(rec, ctx); this.sessionIds.add(rec.id); return r },
      resolveRecord: (id) => { const r = this.recipients.get(id); return r ? toBatchRecord(r) : undefined },
      concurrency: persisted.concurrency, maxRetries: 1,
    })
  }

  /** A new run from approved recipients and the approved composition. */
  static async create(args: { config: VideoBatchConfig; recipients: Recipient[]; template: PreviewInputProps; approvedSignature: string; concurrency: number }, svc: RunServices = {}): Promise<{ run: VideoBatchRun; queued: number; duplicates: Array<{ id: string; of: string }> }> {
    const persisted: PersistedRun = { version: 1, batchId: args.config.batchId, config: args.config, recipients: args.recipients, template: analyzeTemplate(args.template).template, templateSignature: templateSignature(args.template), approvedSignature: args.approvedSignature, createdAt: new Date().toISOString(), concurrency: Math.max(1, Math.min(3, args.concurrency)) }
    await saveRun(persisted)
    const run = new VideoBatchRun(persisted, svc)
    const { queued, duplicates } = run.queue.add(args.recipients.map(toBatchRecord))
    rememberLastRun(persisted.batchId)
    return { run, queued, duplicates }
  }

  /** Bring back a saved run. Finished videos stay; anything unfinished is queued again. Returns why it cannot continue, when it cannot. */
  static async restore(batchId: string, currentTemplate: PreviewInputProps | null, svc: RunServices = {}): Promise<{ run: VideoBatchRun | null; problem?: string }> {
    const saved = await loadRun(batchId)
    if (!saved) return { run: null, problem: 'The saved batch could not be found in this browser.' }
    let persisted = saved
    if (hasDeadUrls(saved.template)) {
      // The source was a local file or a generated image: its address died with the page. The same design, opened again, can stand in.
      if (currentTemplate && templateSignature(currentTemplate) === saved.templateSignature) persisted = { ...saved, template: analyzeTemplate(currentTemplate).template }
      else persisted = { ...saved, template: { ...saved.template } }
    }
    const run = new VideoBatchRun(persisted, svc)
    const ok = await run.queue.restore()
    if (!ok) return { run: null, problem: 'The saved progress for this batch could not be read.' }
    const unfinished = run.queue.counts().queued
    if (unfinished && hasDeadUrls(persisted.template)) return { run, problem: 'The video this batch was made from was a local file that is no longer open. Finished videos are kept and can be downloaded; open the same video again and approve it to make the rest.' }
    return { run }
  }

  start() { this.begin(); this.queue.start() }
  resume() { this.begin(); this.queue.resume() }
  pause() { this.queue.pause() }
  cancel() { this.queue.cancel(); this.stopHeap() }
  retryFailed() { const n = this.queue.retryFailed(); if (n) this.resume(); return n }

  private begin() {
    if (!this.startedAt) this.startedAt = (this.svc.now ?? Date.now)()
    this.endedAt = 0
    if (!this.heapTimer && typeof performance !== 'undefined') {
      const sample = () => { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; if (m) this.peakHeap = Math.max(this.peakHeap, m.usedJSHeapSize) }
      sample(); this.heapTimer = setInterval(sample, 1000)
    }
    const off = this.queue.subscribe(() => { if (this.queue.getState() === 'finished' || this.queue.getState() === 'cancelled') { this.endedAt ||= (this.svc.now ?? Date.now)(); this.stopHeap(); off() } })
  }
  private stopHeap() { if (this.heapTimer) { clearInterval(this.heapTimer); this.heapTimer = null } }

  async clear(): Promise<void> {
    this.cancel()
    await this.queue.flush()
    await idbQueueStore(`video-${this.persisted.batchId}`).clear()
    await this.blobs.clearPrefix(`${this.persisted.batchId}/`)
    // the spoken lines (and their audio) cached for these recipients carry their names: they go with the batch
    await this.cache.purgeRecipients(new Set(this.recipients.keys())).catch(() => 0)
    await deleteRun(this.persisted.batchId)
    if (lastRunId() === this.persisted.batchId) rememberLastRun(null)
  }

  summary(): RunSummary {
    const c = this.queue.counts()
    const done = this.queue.getJobs().filter((j) => j.status === 'done' && j.result && this.sessionIds.has(j.recordId))
    const avg = (f: (r: VideoJobResult) => number) => (done.length ? Math.round(done.reduce((a, j) => a + f(j.result as VideoJobResult), 0) / done.length) : null)
    const now = (this.svc.now ?? Date.now)()
    const total = this.cacheStats.cacheHits + this.cacheStats.cacheMisses
    return {
      state: this.queue.getState(), total: c.total - c.duplicate, done: c.done, failed: c.failed, cancelled: c.cancelled, queued: c.queued, running: c.running, duplicate: c.duplicate,
      madeThisSession: done.length, wallMs: this.startedAt ? (this.endedAt || now) - this.startedAt : 0,
      avgVideoMs: avg((r) => r.ms.total), avgRenderMs: avg((r) => r.ms.render), avgSpeechMs: avg((r) => r.ms.speech),
      speechCacheHits: this.cacheStats.cacheHits, speechCacheMisses: this.cacheStats.cacheMisses, speechCacheHitRate: total ? this.cacheStats.cacheHits / total : null,
      peakHeapMB: this.peakHeap ? Math.round(this.peakHeap / 1048576) : null,
    }
  }

  jobs(): ReadonlyArray<BatchJob<VideoJobResult>> { return this.queue.getJobs() }

  /** The finished video of one job, or undefined when it is not stored any more. */
  async videoOf(job: BatchJob<VideoJobResult>): Promise<Blob | undefined> { return job.result ? this.blobs.get(job.result.videoKey) : undefined }

  async buildManifest(opts: { hashes?: boolean } = {}): Promise<Record<string, unknown>> {
    const p = this.persisted
    const items: Array<Record<string, unknown>> = []
    for (const j of this.queue.getJobs()) {
      const r = this.recipients.get(j.recordId)
      const base: Record<string, unknown> = { recipientId: j.recordId, label: j.label, email: r?.variables.email ?? null, status: j.status }
      if (j.status === 'duplicate') items.push({ ...base, duplicateOf: j.duplicateOf })
      else if (j.status === 'done' && j.result) {
        let sha256: string | undefined
        if (opts.hashes && globalThis.crypto?.subtle) { const b = await this.blobs.get(j.result.videoKey); if (b) sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())), (x) => x.toString(16).padStart(2, '0')).join('') }
        const x = j.result
        items.push({ ...base, file: x.fileName, bytes: x.bytes, ...(sha256 ? { sha256 } : {}), spokenText: x.spokenText, onScreen: x.onScreen, language: x.language, ...(x.translation ? { translation: x.translation } : {}), voice: x.voice, provider: x.provider, speed: x.speed, modelRevision: x.modelRevision, speechKey: x.speechKey, speechCacheHit: x.speechCacheHit, speechSec: x.speechSec, qa: x.qa, timing: { source: x.timingSource, verified: x.timingVerified }, output: x.output, ms: x.ms, warnings: x.warnings })
      } else items.push({ ...base, error: j.error ?? null, attempts: j.attempts })
    }
    return {
      manifestVersion: 1, batchId: p.batchId, createdAt: p.createdAt, exportedAt: new Date().toISOString(),
      note: 'One MP4 per recipient, made in the browser with a free local voice. Spoken text and recipient fields are the data you supplied.',
      config: { provider: p.config.provider, voice: p.config.voice, language: p.config.language, speed: p.config.speed, script: p.config.script, visual: p.config.visual, startSec: p.config.startSec },
      analysis: { runsThisSession: this.analysisRuns, sharedByRecipients: this.recipients.size },
      summary: this.summary(), items,
    }
  }

  private manifestCsv(manifest: { items: Array<Record<string, unknown>> }): string {
    const rows: unknown[][] = [['recipient_id', 'label', 'email', 'status', 'file', 'duration_s', 'spoken_text', 'error', 'qa', 'qa_first_problem']]
    for (const it of manifest.items as Array<{ recipientId: string; label: string; email: string | null; status: string; file?: string; output?: { durationSec: number }; spokenText?: string; error?: string; qa?: { ok: boolean; firstProblem?: string } }>) rows.push([it.recipientId, it.label, it.email ?? '', it.status, it.file ?? '', it.output?.durationSec ?? '', it.spokenText ?? '', it.error ?? '', it.qa ? (it.qa.ok ? 'ok' : 'to fix') : '', it.qa?.firstProblem ?? ''])
    return toCsv(rows)
  }

  /** ZIP of every finished MP4 plus manifest.json and manifest.csv. Streams to `sink` (a file on disk where the browser allows it). */
  async downloadZip(sink?: ZipSink, onProgress?: (done: number, total: number) => void): Promise<{ blob?: Blob; files: number; bytes: number }> {
    const manifest = await this.buildManifest({ hashes: true }) as { items: Array<Record<string, unknown>> }
    const files: ZipFile[] = []
    for (const j of this.queue.getJobs()) { if (j.status !== 'done' || !j.result) continue; const b = await this.blobs.get(j.result.videoKey); if (b) files.push({ name: j.result.fileName, blob: b }) }
    if (!files.length) throw new Error('There are no finished videos to download yet.')
    const names = zipNames(files.map((f) => f.name))
    files.forEach((f, i) => { f.name = names[i] })
    files.push({ name: 'manifest.json', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }) })
    files.push({ name: 'manifest.csv', blob: new Blob([this.manifestCsv(manifest)], { type: 'text/csv' }) })
    const out = sink ?? blobSink()
    const r = await writeZip(files, out, onProgress)
    return { ...(sink ? {} : { blob: (out as ReturnType<typeof blobSink>).blob() }), files: r.files, bytes: r.bytes }
  }
}

export { memoryBlobStore }
