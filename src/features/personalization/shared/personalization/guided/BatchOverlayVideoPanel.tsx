import { useEffect, useMemo, useRef, useState } from 'react'
import { Clapperboard } from 'lucide-react'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { BatchPersonalizationQueue, idbQueueStore, type BatchJob, type BatchRecord } from '../localAI/batch/BatchPersonalizationQueue'
import { idbBlobStore } from '../localAI/batch/speechBatch'
import { overlayVideoProcessor, prepareRecipientInput, type OverlayJobResult } from '../localAI/batch/overlayVideoBatch'
import { DEFAULT_NAME_PATTERN, batchFileNames } from '../localAI/batch/overlayBatchNaming'
import { batchRecordsFromClients } from '../localAI/batch/clientRecords'
import { loadClients } from '../clientProfile'
import { buildPreviewInput } from './buildPreviewInput'
// @ts-ignore -- untyped JS module: the saved-contact store (Lead Finder + Personalizer)
import { listProfiles } from '../../../../../lib/contactStore.js'

const blobs = idbBlobStore('personalization-batch-overlay:')
const STATUS: Record<BatchJob['status'], string> = { queued: 'Waiting', running: 'Working…', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', duplicate: 'Duplicate (skipped)' }

/** Saved contacts (Lead Finder / Personalizer) plus businesses saved from step 1: one record each. The queue skips repeats. */
export function overlayBatchRecords(): BatchRecord[] {
  const contacts = (listProfiles() as Array<{ id: string; name?: string; variables?: Record<string, unknown> }>)
    .filter((p) => p && p.id)
    .map((p) => ({ id: String(p.id), profile: p as never, label: String(p.name || p.variables?.businessName || p.id) }))
  const businesses = batchRecordsFromClients(loadClients()).map((r) => ({ ...r, id: `business:${r.id}` }))
  return [...contacts, ...businesses]
}

/**
 * Batch branded videos: the video you approved, rendered once per saved contact or business with THEIR name, phone, website, offer and call to action
 * (and any `{{token}}` in your text), one after another in this browser. Free: no AI, no credits, nothing uploaded. A contact with a missing value
 * fails with a clear message instead of getting a video with a gap or a raw token in it. Progress, pause, cancel, retry failed, a naming pattern and
 * downloads (one by one or all) are here; the job list survives a reload, finished files stay in this browser until cleared.
 */
export function BatchOverlayVideoPanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const ctx = useDemoPersonalize()
  const [open, setOpen] = useState(defaultOpen)
  const [pattern, setPattern] = useState(DEFAULT_NAME_PATTERN)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [, tick] = useState(0)
  const queue = useRef<BatchPersonalizationQueue<OverlayJobResult> | null>(null)
  const recordsRef = useRef<BatchRecord[]>([])
  const records = useMemo(() => (open ? overlayBatchRecords() : []), [open])
  recordsRef.current = records

  // The approved project as it is right now (a later edit does not change a batch that has already started).
  const template = () => buildPreviewInput({ source: ctx.source, previewSettings: ctx.previewSettings, previewVideo: ctx.previewVideo, clientForm: ctx.clientForm ?? {}, assets: ctx.assets })
  const hasVideo = Boolean(ctx.previewVideo?.url || ctx.source?.sourceMedia)

  // Recipients that would fail (a missing value) are reported before anything renders.
  const problems = useMemo(() => {
    if (!open || !records.length || !ctx.previewSettings) return 0
    try {
      const t = buildPreviewInput({ source: ctx.source, previewSettings: ctx.previewSettings, previewVideo: ctx.previewVideo, clientForm: ctx.clientForm ?? {}, assets: ctx.assets })
      return records.filter((r) => { try { prepareRecipientInput(t, r); return false } catch { return true } }).length
    } catch { return 0 }
  }, [open, records, ctx.source, ctx.previewSettings, ctx.previewVideo, ctx.clientForm, ctx.assets])

  const attach = (q: BatchPersonalizationQueue<OverlayJobResult>) => { queue.current = q; q.subscribe(() => tick((n) => n + 1)); tick((n) => n + 1) }

  const start = () => {
    setError(null); setNote(null)
    try {
      const batchId = `overlay-${Date.now().toString(36)}`
      const q = new BatchPersonalizationQueue<OverlayJobResult>({
        store: idbQueueStore<OverlayJobResult>(batchId),
        processor: overlayVideoProcessor({ template: template(), batchId, blobs }),
        resolveRecord: (id) => recordsRef.current.find((r) => r.id === id),
        concurrency: 1, maxRetries: 0,
      })
      const { queued, duplicates } = q.add(recordsRef.current)
      setNote(duplicates.length ? `${duplicates.length} duplicate contact${duplicates.length > 1 ? 's' : ''} skipped.` : null)
      attach(q)
      if (queued) q.start()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  const clear = async () => {
    const q = queue.current; q?.cancel(); queue.current = null; setNote(null); tick((n) => n + 1)
    const jobs = q?.getJobs() ?? []
    for (const j of jobs) if (j.result?.videoKey) { try { await blobs.clearPrefix(j.result.videoKey.split('/')[0] + '/') } catch { /* best effort */ } }
  }

  useEffect(() => () => { queue.current?.cancel() }, [])

  const q = queue.current
  const jobs = q?.getJobs() ?? []
  const counts = q?.counts()
  const st = q?.getState()
  const doneJobs = jobs.filter((j) => j.status === 'done' && j.result)
  const names = batchFileNames(pattern, doneJobs.map((j) => recordsRef.current.find((r) => r.id === j.recordId) ?? { id: j.recordId, label: j.label, profile: {} as never }), doneJobs.map((j) => j.result!.extension))
  const nameOf = (j: BatchJob<OverlayJobResult>) => names[doneJobs.indexOf(j)] ?? `${j.label}.mp4`

  const save = async (j: BatchJob<OverlayJobResult>) => {
    const key = j.result?.videoKey; const b = key ? await blobs.get(key) : null
    if (!b) { setError('The video is no longer stored in this browser.'); return }
    const url = URL.createObjectURL(b); const a = document.createElement('a'); a.href = url; a.download = nameOf(j); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000)
  }
  const saveAll = async () => { for (const j of doneJobs) { await save(j); await new Promise((r) => setTimeout(r, 250)) } }
  const pct = counts && counts.total - counts.duplicate > 0 ? Math.round(((counts.done + counts.failed + counts.cancelled) / (counts.total - counts.duplicate)) * 100) : 0

  return (
    <div data-testid="batchoverlay-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Clapperboard size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="batchoverlay-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>Batch branded videos (one per contact)</button>
        <span style={badgeStyle('green')} title="Runs in your browser: no AI, no credits, nothing uploaded">Free local</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!q && (
            <>
              <label style={labelStyle} htmlFor="batchoverlay-pattern">File name for each video</label>
              <input id="batchoverlay-pattern" data-testid="batchoverlay-pattern" value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder={DEFAULT_NAME_PATTERN} style={{ ...inputStyle, minHeight: 30 }} />
              <div style={hintStyle}>Use {'{{business_name}}'}, {'{{name}}'}, {'{{n}}'} (position) or {'{{id}}'}. Same names get -2, -3.</div>
              <span data-testid="batchoverlay-count" style={hintStyle}>
                {records.length} saved contact{records.length === 1 ? '' : 's'}{problems ? ` · ${problems} lack a value this video uses and will fail` : ''}
              </span>
              <button type="button" data-testid="batchoverlay-start" disabled={!records.length || !hasVideo} onClick={start} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 12 }}>
                {`Make ${records.length} video${records.length === 1 ? '' : 's'}`}
              </button>
              {!hasVideo && <div style={hintStyle}>Choose a video first (step 2).</div>}
              {!records.length && <div style={hintStyle}>No saved contacts or businesses yet. Add contacts with Lead Finder or the Personalizer, or save a business in step 1.</div>}
            </>
          )}
          {q && counts && (
            <>
              <div data-testid="batchoverlay-summary" role="status" style={{ fontSize: 11, color: C.text }}>
                {st === 'finished' ? 'Finished' : st === 'paused' ? 'Paused' : st === 'cancelled' ? 'Cancelled' : 'Running'} · {counts.done} of {counts.total - counts.duplicate} done{counts.failed ? ` · ${counts.failed} failed` : ''}{counts.cancelled ? ` · ${counts.cancelled} cancelled` : ''}{counts.duplicate ? ` · ${counts.duplicate} duplicate` : ''}
              </div>
              <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} data-testid="batchoverlay-progress" style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: C.cyan }} />
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {st === 'running' && <button type="button" data-testid="batchoverlay-pause" onClick={() => q.pause()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Pause</button>}
                {st === 'paused' && <button type="button" data-testid="batchoverlay-resume" onClick={() => q.resume()} style={{ ...primaryButtonStyle, minHeight: 26, fontSize: 11 }}>Resume</button>}
                {(st === 'running' || st === 'paused') && <button type="button" data-testid="batchoverlay-cancel" onClick={() => q.cancel()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Cancel</button>}
                {(counts.failed > 0 || counts.cancelled > 0) && st !== 'running' && <button type="button" data-testid="batchoverlay-retry" onClick={() => { q.retryFailed(); q.resume() }} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Retry failed</button>}
                {doneJobs.length > 0 && <button type="button" data-testid="batchoverlay-download-all" onClick={() => void saveAll()} style={{ ...primaryButtonStyle, minHeight: 26, fontSize: 11 }}>Download all ({doneJobs.length})</button>}
                <button type="button" data-testid="batchoverlay-clear" onClick={() => void clear()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Clear</button>
              </div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflow: 'auto' }}>
                {jobs.map((j) => (
                  <li key={j.id} data-testid="batchoverlay-job" data-status={j.status} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: C.text }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong>{j.label}</strong> <span style={{ color: j.status === 'failed' ? '#fca5a5' : C.muted2 }}>{STATUS[j.status]}{j.error ? `: ${j.error}` : ''}{j.status === 'running' && j.progress ? ` ${j.progress}` : ''}</span>
                      {j.result && <div style={hintStyle}>{nameOf(j)} · {Math.round(j.result.bytes / 1024)} KB · {Math.round(j.result.renderMs / 100) / 10}s</div>}
                    </span>
                    {j.status === 'done' && <button type="button" data-testid="batchoverlay-save" onClick={() => void save(j)} style={{ ...secondaryButtonStyle, minHeight: 22, fontSize: 10, padding: '0 8px' }}>Save video</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {note && <div data-testid="batchoverlay-note" style={hintStyle}>{note}</div>}
          {error && <div role="alert" data-testid="batchoverlay-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
          <p style={{ ...hintStyle, margin: 0 }}>
            Free, in your browser, one video at a time; keep this tab visible. Each video uses that contact&apos;s own details and the layout you approved. Nothing is generated by AI and nothing is uploaded.
          </p>
        </div>
      )}
    </div>
  )
}
