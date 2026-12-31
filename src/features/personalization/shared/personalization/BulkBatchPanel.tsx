/**
 * Batch history for Postmill Bulk Create "Personalized video" (SmartSocial strip): what each batch holds right now, kept across a reload.
 *
 * The dialog lives in Postmill's frame and is gone after a reload; the batch is not. It is read from the durable batch store
 * (bulkBatchStore.ts), so after a reload this panel still shows every project (an editable SmartVideo project per row), the videos that
 * finished (with their links) and the rows that still wait, and offers the same controls as the dialog: Cancel, Retry, and Render for
 * rows that only have a project so far. Projects created and videos completed are counted separately.
 *
 * It renders and saves nothing itself: the buttons call the host engine's controls (postmillHostEngine.ts), which use the same queue.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { BatchItemRecord, BatchRecord, BatchStore } from './bulkBatchStore'

export interface BatchPanelEngine {
  control: {
    has(batchId: string): boolean
    cancel(batchId: string): { ok: boolean; error?: string }
    retry(batchId: string, p: { all: true } | { rowIndex: number; aspect?: '16:9' | '9:16' | '1:1' }): { ok: boolean; error?: string }
    renderRows(batchId: string, p: { next: number } | { rowIndexes: number[] }): { ok: boolean; error?: string }
  }
  adopt(batchId: string): Promise<boolean>
  /** True while any batch is rendering (one renders at a time). */
  busy?(): boolean
  /** True while this batch is rendering or saving its projects (false for one whose stored rows still say "rendering" after a reload). */
  running?(batchId: string): boolean
  /** Resume a batch that is not running: starts now, or `queued` until the batch that is rendering has finished. */
  resume?(batchId: string): Promise<{ ok: boolean; queued?: boolean; error?: string }>
  /** True while this batch waits for the one in front of it. */
  queued?(batchId: string): boolean
  unqueue?(batchId: string): void
  /** Plain-language reason a stored batch could not be re-opened (for example its master video was deleted), or null. */
  problem?(batchId: string): string | null
}

export interface BulkBatchPanelProps {
  store: BatchStore
  engine: BatchPanelEngine | null
  /** Opens one saved project in the personalization editor. */
  onOpenProject: (projectId: string) => void
  pollMs?: number
  /** At most this many of the newest batches are listed. */
  maxBatches?: number
}

export type RowView = 'rendered' | 'rendering' | 'waiting' | 'awaiting' | 'failed' | 'cancelled' | 'invalid'
export interface BatchRowView { rowIndex: number; label: string; state: RowView; error: string | null; projectId: string | null; videoUrl: string | null }
export interface BatchView {
  batchId: string
  createdAt: number
  /** Written before "Render next N" existed (no `renderAll`): every unrendered row counts as waiting, and can be rendered next like a new batch's rows. */
  legacy: boolean
  projects: number
  rendered: number
  rendering: number
  waiting: number
  awaiting: number
  failed: number
  cancelled: number
  rows: BatchRowView[]
}

/** Pure: a stored batch as the panel shows it (one line per row; a row with several aspects shows its least finished state). */
export function viewOfBatch(b: BatchRecord): BatchView {
  const itemState = (i: BatchItemRecord): RowView => {
    if (i.status === 'done') return 'rendered'
    if (i.status === 'rendering') return 'rendering'
    if (i.status === 'failed') return 'failed'
    if (i.status === 'cancelled') return 'cancelled'
    return b.renderAll === false && !i.approved ? 'awaiting' : 'waiting'
  }
  const order: RowView[] = ['failed', 'cancelled', 'rendering', 'waiting', 'awaiting', 'rendered']
  const rows: BatchRowView[] = []
  for (const p of b.projects) {
    if (!p.ready || p.duplicateOf) { rows.push({ rowIndex: p.rowIndex, label: p.label, state: 'invalid', error: p.issues[0] ?? null, projectId: null, videoUrl: null }); continue }
    const items = b.items.filter((i) => i.rowIndex === p.rowIndex)
    const states = items.map(itemState)
    const state = order.find((s) => states.includes(s)) ?? 'awaiting'
    const videoItem = items.find((i) => i.status === 'done' && i.delivery)
    rows.push({ rowIndex: p.rowIndex, label: p.label, state, error: items.find((i) => i.error)?.error ?? null, projectId: p.savedId ?? null, videoUrl: videoItem?.delivery?.url ?? null })
  }
  rows.sort((a, c) => a.rowIndex - c.rowIndex)
  const items = b.items
  return {
    batchId: b.batchId, createdAt: b.createdAt, legacy: b.renderAll === undefined,
    projects: b.projects.filter((p) => !!p.savedId).length,
    rendered: items.filter((i) => i.status === 'done').length,
    rendering: items.filter((i) => i.status === 'rendering').length,
    waiting: items.filter((i) => itemState(i) === 'waiting').length,
    awaiting: items.filter((i) => itemState(i) === 'awaiting').length,
    failed: items.filter((i) => i.status === 'failed').length,
    cancelled: items.filter((i) => i.status === 'cancelled').length,
    rows,
  }
}

const STATE_TEXT: Record<RowView, string> = {
  rendered: 'Rendered', rendering: 'Rendering…', waiting: 'Waiting', awaiting: 'Project only', failed: 'Failed', cancelled: 'Cancelled', invalid: 'Skipped',
}

const btn: React.CSSProperties = { background: '#27272a', color: '#e4e4e7', border: '1px solid #3f3f46', borderRadius: 6, padding: '2px 8px', fontSize: 12, cursor: 'pointer' }
const link: React.CSSProperties = { color: '#93c5fd', textDecoration: 'underline', background: 'none', border: 'none', padding: 0, fontSize: 12, cursor: 'pointer' }

export function BulkBatchPanel({ store, engine, onOpenProject, pollMs = 1500, maxBatches = 3 }: BulkBatchPanelProps) {
  const [views, setViews] = useState<BatchView[]>([])
  const [note, setNote] = useState('')
  const [, setTick] = useState(0)
  const [nextCount, setNextCount] = useState(5)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    try {
      const summaries = (await store.listBatches()).filter((s) => s.projects > 0).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, maxBatches)
      const loaded = await Promise.all(summaries.map((s) => store.loadBatch(s.batchId)))
      if (alive.current) setViews(loaded.filter((b): b is BatchRecord => !!b).filter((b) => !!b.bridge).map(viewOfBatch))
    } catch { /* the store is unavailable (private mode): no history to show */ }
  }, [store, maxBatches])

  useEffect(() => {
    alive.current = true
    void refresh()
    const t = setInterval(() => { void refresh() }, pollMs)
    return () => { alive.current = false; clearInterval(t) }
  }, [refresh, pollMs])

  /** Controls act on a batch the host holds; one that was finished before a reload is loaded back first (nothing renders by itself). */
  const act = async (batchId: string, run: (e: BatchPanelEngine) => { ok: boolean; error?: string }) => {
    if (!engine) return setNote('Batch controls are not available here.')
    if (!engine.control.has(batchId) && !(await engine.adopt(batchId))) return setNote(engine.problem?.(batchId) ?? 'That batch could not be reopened. Another batch may be rendering.')
    const r = run(engine)
    setNote(r.ok ? '' : r.error ?? 'That did not start.')
    void refresh()
  }

  /** Resume: starts now, or waits for the batch that is rendering (it starts by itself afterwards). One batch renders at a time. */
  const resume = async (batchId: string) => {
    if (!engine?.resume) return setNote('Batch controls are not available here.')
    const r = await engine.resume(batchId)
    setNote(r.ok ? '' : r.error ?? 'That did not start.')
    setTick((n) => n + 1)
    void refresh()
  }

  if (views.length === 0) return null
  return (
    <div data-bulk-batch-panel="" style={{ marginTop: 6, borderTop: '1px solid #27272a', paddingTop: 6 }}>
      {views.map((v, index) => {
        // `busy`: THIS batch is rendering now. A stored "rendering" row after a reload is not (nothing runs it until it is resumed).
        const busy = engine?.running ? engine.running(v.batchId) : v.rendering > 0
        const otherBusy = !busy && !!engine?.busy?.()
        const waitingLine = !busy && !!engine?.queued?.(v.batchId)
        const resumable = !busy && v.rendering + v.waiting > 0 && !!engine?.resume
        // Rows that can be rendered next: the ones without a video yet. An older batch (no per-row approval) keeps them as "waiting".
        const nextable = v.awaiting + (v.legacy ? v.waiting : 0)
        // A batch the host could not re-open (its master video was deleted) would otherwise sit at "rendering or waiting" for ever.
        const stuck = v.rendering + v.waiting > 0 && engine && !engine.control.has(v.batchId) ? engine.problem?.(v.batchId) ?? null : null
        return (
          <details key={v.batchId} open={index === 0 || ((resumable || waitingLine) && !stuck)} data-bulk-batch={v.batchId} style={{ marginBottom: 4 }}>
            <summary style={{ cursor: 'pointer', color: '#e4e4e7' }}>
              Bulk Create batch {new Date(v.createdAt).toLocaleString()}: <span data-count="projects">{v.projects} projects created</span> · <span data-count="rendered">{v.rendered} videos rendered</span>
              {v.rendering + v.waiting > 0 ? ` · ${v.rendering + v.waiting} ${stuck ? 'cannot continue' : 'rendering or waiting'}` : ''}{v.awaiting > 0 ? ` · ${v.awaiting} not rendered yet` : ''}
              {v.failed > 0 ? ` · ${v.failed} failed` : ''}{v.cancelled > 0 ? ` · ${v.cancelled} cancelled` : ''}
            </summary>
            {stuck && <div role="alert" data-batch-problem="" style={{ color: '#fca5a5', margin: '4px 0' }}>{stuck}</div>}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '4px 0' }}>
              {busy && <button type="button" style={btn} onClick={() => { void act(v.batchId, (e) => e.control.cancel(v.batchId)) }}>Cancel</button>}
              {resumable && !stuck && !waitingLine && (
                <button type="button" style={btn} data-batch-resume="" onClick={() => { void resume(v.batchId) }}>Resume{v.rendering + v.waiting > 0 ? ` (${v.rendering + v.waiting} left)` : ''}</button>
              )}
              {waitingLine && (
                <span data-batch-queued="" style={{ color: '#fcd34d' }}>
                  Waiting for the other batch to finish, then this one carries on.{' '}
                  <button type="button" style={link} onClick={() => { engine?.unqueue?.(v.batchId); setTick((n) => n + 1) }}>Cancel waiting</button>
                </span>
              )}
              {resumable && !stuck && !waitingLine && otherBusy && <span data-batch-other-busy="" style={{ color: '#a1a1aa' }}>Another batch is rendering; pressing Resume lines this one up behind it.</span>}
              {!busy && nextable > 0 && (
                <>
                  <label style={{ color: '#a1a1aa' }}>Render next{' '}
                    <input type="number" min={1} max={200} value={nextCount} aria-label="How many videos to render next" style={{ width: 56, background: '#18181b', color: '#e4e4e7', border: '1px solid #3f3f46', borderRadius: 4 }}
                      onChange={(e) => setNextCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} />
                  </label>
                  <button type="button" style={btn} onClick={() => { void act(v.batchId, (e) => e.control.renderRows(v.batchId, { next: nextCount })) }}>Render</button>
                </>
              )}
              {!busy && v.failed + v.cancelled > 0 && <button type="button" style={btn} onClick={() => { void act(v.batchId, (e) => e.control.retry(v.batchId, { all: true })) }}>Retry failed or cancelled ({v.failed + v.cancelled})</button>}
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 180, overflowY: 'auto' }}>
              {v.rows.map((r) => (
                <li key={r.rowIndex} data-row={r.rowIndex} data-state={r.state} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '1px 0' }}>
                  <span style={{ minWidth: 64, color: '#71717a' }}>Row {r.rowIndex + 1}</span>
                  <span style={{ flex: '1 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
                  <span style={{ minWidth: 90 }}>{STATE_TEXT[r.state]}{r.state === 'failed' && r.error ? ` (${r.error.slice(0, 60)})` : ''}</span>
                  {r.projectId && <button type="button" style={link} onClick={() => onOpenProject(r.projectId!)}>Open project</button>}
                  {r.videoUrl && <a href={r.videoUrl} target="_blank" rel="noreferrer" style={link}>Open video</a>}
                  {(r.state === 'failed' || r.state === 'cancelled') && !busy && <button type="button" style={link} onClick={() => { void act(v.batchId, (e) => e.control.retry(v.batchId, { rowIndex: r.rowIndex })) }}>Retry</button>}
                  {(r.state === 'awaiting' || (v.legacy && r.state === 'waiting')) && !busy && <button type="button" style={link} onClick={() => { void act(v.batchId, (e) => e.control.renderRows(v.batchId, { rowIndexes: [r.rowIndex] })) }}>Render</button>}
                </li>
              ))}
            </ul>
          </details>
        )
      })}
      {note && <div role="alert" style={{ color: '#fca5a5' }}>{note}</div>}
    </div>
  )
}

export default BulkBatchPanel
