/**
 * Sequential bulk renderer for personalized videos.
 *
 * The in-browser renderer (`exportPersonalizedVideo`) runs ONE render at a time and answers `busy` while another is
 * running or still unwinding after a cancel. This queue sits on top of it: it renders items one after another, waits
 * out `busy`, supports cancel and retrying only the failures, and reports completed MP4 files separately from
 * projects so a batch of 100 projects never reads as 100 videos until they really exist.
 *
 * It never starts two renders at once, never falls back to a paid or cloud renderer, and holds no paid-generation code.
 */
import type { PreviewInputProps } from './preview/types'
import { exportPersonalizedVideo, cancelActiveExport, type WebExportResult } from './webExport'
import { getExportPrefs, resolveExportOptions } from './exportPrefs'

export type BulkItemStatus = 'queued' | 'rendering' | 'done' | 'failed' | 'cancelled'

export interface BulkRenderItem {
  /** Stable id of the personalized project (a business profile, a Bulk Create row, ...). */
  id: string
  label: string
  inputProps: PreviewInputProps
}

export interface BulkItemState {
  id: string
  label: string
  status: BulkItemStatus
  /** 0..1 of the current render. */
  progress: number
  attempts: number
  error: string | null
  /** Set when the file was produced. Never persisted: a reload re-queues the item. */
  mimeType: string | null
  extension: string | null
}

export interface BulkCounts {
  /** Projects in the batch, whatever their render state. */
  projects: number
  /** Real MP4/WebM files produced in this session (a blob exists). */
  videosRendered: number
  queued: number
  rendering: number
  failed: number
  cancelled: number
}

export type BulkRenderFn = (options: { inputProps: PreviewInputProps, signal: AbortSignal, onProgress: (p: number) => void }) => Promise<WebExportResult>

export interface BulkRenderQueueOptions {
  render?: BulkRenderFn
  /** How many times to wait out a `busy` answer before failing the item. */
  maxBusyRetries?: number
  busyDelayMs?: number
  /** Replaceable for tests. */
  sleep?: (ms: number) => Promise<void>
  onChange?: (snapshot: BulkItemState[], counts: BulkCounts) => void
}

/** What survives a reload. Blobs are not stored, so rendered items go back to queued. */
export interface BulkQueueSnapshot {
  items: Array<Pick<BulkItemState, 'id' | 'label' | 'status' | 'attempts' | 'error'>>
}

/** The animated picture choice of the export settings (Animated GIF / Animated WebP) also applies to a batch; every other choice keeps the batch as it was (MP4 or WebM). */
export function bulkAnimatedChoice(format: string): { gif?: true; webp?: true } { return format === 'webp' ? { webp: true } : format === 'gif' ? { gif: true } : {} }
const defaultRender: BulkRenderFn = ({ inputProps, signal, onProgress }) => exportPersonalizedVideo({ inputProps, signal, onProgress, ...resolveExportOptions(getExportPrefs(), inputProps.settings) })
const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function createBulkRenderQueue(options: BulkRenderQueueOptions = {}) {
  const render = options.render ?? defaultRender
  const maxBusyRetries = options.maxBusyRetries ?? 20
  const busyDelayMs = options.busyDelayMs ?? 1_000
  const sleep = options.sleep ?? realSleep

  const order: string[] = []
  const states = new Map<string, BulkItemState>()
  const inputs = new Map<string, PreviewInputProps>()
  const blobs = new Map<string, Blob>()
  let running = false
  let cancelled = false
  let controller: AbortController | null = null

  const counts = (): BulkCounts => {
    const all = order.map((id) => states.get(id)!)
    return {
      projects: all.length,
      videosRendered: blobs.size,
      queued: all.filter((s) => s.status === 'queued').length,
      rendering: all.filter((s) => s.status === 'rendering').length,
      failed: all.filter((s) => s.status === 'failed').length,
      cancelled: all.filter((s) => s.status === 'cancelled').length,
    }
  }
  const snapshot = () => order.map((id) => ({ ...states.get(id)! }))
  const emit = () => options.onChange?.(snapshot(), counts())
  const patch = (id: string, change: Partial<BulkItemState>) => {
    states.set(id, { ...states.get(id)!, ...change })
    emit()
  }

  const renderOne = async (id: string): Promise<void> => {
    const state = states.get(id)!
    patch(id, { status: 'rendering', progress: 0, error: null, attempts: state.attempts + 1 })
    for (let wait = 0; ; wait++) {
      if (cancelled) { patch(id, { status: 'cancelled' }); return }
      controller = new AbortController()
      const result = await render({
        inputProps: inputs.get(id)!,
        signal: controller.signal,
        onProgress: (p) => patch(id, { progress: Math.max(0, Math.min(1, p)) }),
      })
      controller = null
      if (result.ok) {
        blobs.set(id, result.blob)
        patch(id, { status: 'done', progress: 1, mimeType: result.mimeType, extension: result.extension })
        return
      }
      if (result.reason === 'cancelled') { patch(id, { status: 'cancelled' }); return }
      if (result.reason === 'busy' && wait < maxBusyRetries) { await sleep(busyDelayMs); continue }
      patch(id, { status: 'failed', error: result.error })
      return
    }
  }

  return {
    /** Add projects. Re-adding an id replaces its inputs and re-queues it (its old file is dropped). */
    add(items: BulkRenderItem[]) {
      for (const item of items) {
        if (!states.has(item.id)) order.push(item.id)
        blobs.delete(item.id)
        inputs.set(item.id, item.inputProps)
        states.set(item.id, { id: item.id, label: item.label, status: 'queued', progress: 0, attempts: 0, error: null, mimeType: null, extension: null })
      }
      emit()
    },

    /**
     * Render queued items one at a time. `ids` renders only those (an approved subset); `limit` caps how many are
     * rendered in this run (verified capacity). Resolves when the run ends; calling it while running is a no-op.
     */
    async start(opts: { ids?: string[], limit?: number } = {}): Promise<BulkCounts> {
      if (running) return counts()
      running = true
      cancelled = false
      try {
        const allowed = opts.ids ? new Set(opts.ids) : null
        let done = 0
        for (const id of [...order]) {
          if (cancelled) break
          if (opts.limit !== undefined && done >= opts.limit) break
          if (states.get(id)!.status !== 'queued' || (allowed && !allowed.has(id))) continue
          await renderOne(id)
          done++
        }
        // Only what this run was asked to render: rows that were never approved (`ids` given) stay queued, they were not cancelled.
        if (cancelled) for (const id of order) if (states.get(id)!.status === 'queued' && (!allowed || allowed.has(id))) patch(id, { status: 'cancelled' })
      } finally {
        running = false
      }
      return counts()
    },

    /** Stop after aborting the render in flight; everything still queued becomes cancelled. */
    cancel() {
      cancelled = true
      controller?.abort()
      if (running) cancelActiveExport()
    },

    /** Re-queue only failed (and cancelled) items; finished videos are kept. Pass ids to narrow it. */
    retry(ids?: string[]) {
      const wanted = ids ? new Set(ids) : null
      for (const id of order) {
        const s = states.get(id)!
        if ((s.status === 'failed' || s.status === 'cancelled') && (!wanted || wanted.has(id))) patch(id, { status: 'queued', progress: 0, error: null })
      }
    },

    isRunning: () => running,
    counts,
    items: snapshot,
    getBlob: (id: string) => blobs.get(id) ?? null,

    /** Serializable recovery state. */
    save(): BulkQueueSnapshot {
      return { items: order.map((id) => { const s = states.get(id)!; return { id, label: s.label, status: s.status, attempts: s.attempts, error: s.error } }) }
    },
    /**
     * Restore after a reload. The caller must re-`add` the inputs (they are rebuilt from the saved projects); items
     * that were rendered or mid-render go back to queued because their files are gone; failures stay failed.
     */
    restoreStatuses(saved: BulkQueueSnapshot) {
      for (const s of saved.items) {
        const cur = states.get(s.id)
        if (!cur) continue
        const status: BulkItemStatus = s.status === 'failed' ? 'failed' : s.status === 'cancelled' ? 'cancelled' : 'queued'
        states.set(s.id, { ...cur, status, attempts: s.attempts, error: status === 'failed' ? s.error : null })
      }
      emit()
    },
  }
}

export type BulkRenderQueue = ReturnType<typeof createBulkRenderQueue>
