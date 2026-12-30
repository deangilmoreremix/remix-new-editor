import { underscoreFileStem, uniqueStems } from '../downloadFileName'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Layers } from 'lucide-react'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { BatchPersonalizationQueue, idbQueueStore, type BatchJob, type BatchRecord } from '../localAI/batch/BatchPersonalizationQueue'
import { idbBlobStore, speechProcessor, type SpeechJobResult } from '../localAI/batch/speechBatch'
import { KOKORO_VOICES } from '../localAI/voice/LocalVoiceEngine'
import { useLocalVoice } from '../localAI/voice/useLocalVoice'
import { validateTemplates } from '../registry/variableRegistry'
import { batchRecordsFromClients, suggestBatchLines } from '../localAI/batch/clientRecords'
import { loadClients } from '../clientProfile'
// Saved contacts (Lead Finder + Personalizer): the existing localStorage store, imported directly so the heavy overlay module is not pulled in.
// @ts-ignore -- untyped JS module
import { listProfiles } from '../../../../../lib/contactStore.js'

const STATE_KEY = 'personalization.batch.speech.v1'
const blobs = idbBlobStore()

interface Saved { batchId: string; script: string; voice: string }
const readSaved = (): Saved | null => { try { const v = JSON.parse(localStorage.getItem(STATE_KEY) || 'null'); return v && v.batchId ? v : null } catch { return null } }
const writeSaved = (s: Saved | null) => { try { if (s) localStorage.setItem(STATE_KEY, JSON.stringify(s)); else localStorage.removeItem(STATE_KEY) } catch { /* not remembered */ } }

const STATUS_LABEL: Record<BatchJob['status'], string> = { queued: 'Waiting', running: 'Speaking…', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', duplicate: 'Duplicate (skipped)' }

/**
 * Batch spoken lines: one personalized line per saved contact, spoken with the free local voice, in this browser. A memory-limited queue with
 * pause, resume, cancel and retry; finished audio and the job list are checkpointed, so after a reload the batch can be resumed.
 * Nothing runs after the browser is closed. Cloud voices are not used here.
 */
export function BatchSpeechPanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const { engine, state, ensure } = useLocalVoice()
  const [open, setOpen] = useState(defaultOpen)
  const [script, setScript] = useState('Hi {{first_name}}, I made this video for {{business_name}}.')
  const [voice, setVoice] = useState(KOKORO_VOICES[0].id)
  const [, tick] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const queue = useRef<BatchPersonalizationQueue<SpeechJobResult> | null>(null)
  const [recovered, setRecovered] = useState<Saved | null>(null)

  const records: BatchRecord[] = useMemo(() => {
    if (!open) return []
    const contacts = (listProfiles() as Array<{ id: string; name?: string; variables?: Record<string, unknown> }>)
      .filter((p) => p && p.id)
      .map((p) => ({ id: String(p.id), profile: p as never, label: String(p.name || p.variables?.businessName || p.id) }))
    // Businesses saved from the Find your business step carry their own website facts (product, service, offer, location, call to action), exactly as in
    // OpenHiggsBolt. They are spoken to in the same batch; the queue skips one that repeats a contact (same business and website).
    const businesses = batchRecordsFromClients(loadClients()).map((r) => ({ ...r, id: `business:${r.id}` }))
    return [...contacts, ...businesses]
  }, [open])
  const lines = useMemo(() => suggestBatchLines(records), [records])
  const missing = useMemo(() => records.filter((r) => validateTemplates([script], r.profile).some((i) => i.severity === 'missing')).length, [records, script])
  const consent = state?.consent ?? false

  const attach = (q: BatchPersonalizationQueue<SpeechJobResult>) => { queue.current = q; q.subscribe(() => tick((n) => n + 1)); tick((n) => n + 1) }

  const makeQueue = (batchId: string, sc: string, vc: string, eng: Awaited<ReturnType<typeof ensure>>) =>
    new BatchPersonalizationQueue<SpeechJobResult>({
      store: idbQueueStore<SpeechJobResult>(batchId),
      processor: speechProcessor({ engine: eng, blobs, script: sc, voice: vc, batchId }),
      resolveRecord: (id) => records.find((r) => r.id === id),
      concurrency: 1,
      maxRetries: 1,
    })

  // A previous batch that was interrupted (reload, closed tab) is offered for resuming; it never restarts on its own.
  useEffect(() => { if (open) setRecovered(readSaved()) }, [open])

  const download = () => run(async () => { const e = await ensure(); await e.prepare() })
  const run = async (fn: () => Promise<void>) => { setError(null); try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } }

  const start = () => run(async () => {
    const e = await ensure()
    if (!e.modelState().consent) { setError('Download the voice model first.'); return }
    await e.prepare()
    const batchId = `batch-${Date.now().toString(36)}`
    const q = makeQueue(batchId, script, voice, e)
    const { queued, duplicates } = q.add(records)
    writeSaved({ batchId, script, voice })
    setNote(duplicates.length ? `${duplicates.length} duplicate contact${duplicates.length > 1 ? 's' : ''} skipped.` : null)
    attach(q)
    if (queued) q.start()
  })

  const resumePrevious = () => run(async () => {
    const saved = recovered; if (!saved) return
    const e = await ensure(); await e.prepare()
    const q = makeQueue(saved.batchId, saved.script, saved.voice, e)
    if (!(await q.restore())) { writeSaved(null); setRecovered(null); setError('The previous batch could not be restored.'); return }
    setScript(saved.script); setVoice(saved.voice); setRecovered(null)
    attach(q); q.resume()
  })

  const clear = async () => { const s = readSaved(); queue.current?.cancel(); queue.current = null; if (s) { await idbQueueStore(s.batchId).clear(); await blobs.clearPrefix(`${s.batchId}/`) }; writeSaved(null); setRecovered(null); setNote(null); tick((n) => n + 1) }

  // `a.download` with a non-ASCII name is saved by Chromium as "download": ASCII stems (accents folded, other scripts hashed), unique across the batch
  const nameFor = (job: { label: string }) => {
    const all = (queue.current?.getJobs() ?? []) as Array<{ label: string }>
    const stems = uniqueStems(all.map((x) => underscoreFileStem(x.label)), '_')
    const i = all.findIndex((x) => x === job)
    return i >= 0 ? stems[i] : underscoreFileStem(job.label)
  }

  const save = async (job: BatchJob<SpeechJobResult>) => {
    const key = job.result?.audioKey; if (!key) return
    const b = await blobs.get(key); if (!b) { setError('The audio is no longer stored in this browser.'); return }
    const url = URL.createObjectURL(b); const a = document.createElement('a'); a.href = url; a.download = `${nameFor(job)}.wav`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  const q = queue.current
  const jobs = q?.getJobs() ?? []
  const counts = q?.counts()
  const st = q?.getState()

  return (
    <div data-testid="batch-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Layers size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="batch-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>Batch spoken lines</button>
        <span style={badgeStyle('green')} title="Runs in your browser: no credits, nothing uploaded">Free local</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {recovered && !q && (
            <div data-testid="batch-recover" style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11, color: C.text }}>A batch was interrupted: “{recovered.script.slice(0, 60)}”. Finished audio is kept; the rest has not been done.</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" data-testid="batch-resume-previous" onClick={() => void resumePrevious()} style={{ ...primaryButtonStyle, minHeight: 26, fontSize: 11 }}>Resume it</button>
                <button type="button" data-testid="batch-discard" onClick={() => void clear()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Discard</button>
              </div>
            </div>
          )}
          {!q && (
            <>
              <label style={labelStyle} htmlFor="batch-script">Line for each contact</label>
              <textarea id="batch-script" data-testid="batch-script" rows={2} value={script} onChange={(e) => setScript(e.target.value)} style={{ ...inputStyle, padding: 8, resize: 'vertical' }} />
              {lines.length > 1 && (
                <div data-testid="batch-lines" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {lines.map((l) => (
                    <button key={l.id} type="button" data-testid={`batch-line-${l.id}`} aria-pressed={script === l.text} onClick={() => setScript(l.text)} title={l.text}
                      style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11, padding: '0 8px' }}>
                      {l.label} · {l.ready} of {l.total}
                    </button>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <select data-testid="batch-voice" aria-label="Voice" value={voice} onChange={(e) => setVoice(e.target.value)} style={{ ...inputStyle, minHeight: 28, width: 'auto', fontSize: 11 }}>
                  {KOKORO_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
                <span data-testid="batch-count" style={hintStyle}>{records.length} saved contact{records.length === 1 ? '' : 's'}{missing ? ` · ${missing} lack a value this line uses and will fail` : ''}</span>
              </div>
              {!consent && <button type="button" data-testid="batch-download" onClick={() => void download()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Download the voice model (93 MB, once)</button>}
              <button type="button" data-testid="batch-start" disabled={!records.length || !consent} onClick={() => void start()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 12 }}>Speak for {records.length} contact{records.length === 1 ? '' : 's'}</button>
              {!records.length && <div style={hintStyle}>No saved contacts or businesses yet. Add contacts with Lead Finder or the Personalizer, or find a business in step 1.</div>}
            </>
          )}
          {q && counts && (
            <>
              <div data-testid="batch-summary" role="status" style={{ fontSize: 11, color: C.text }}>
                {st === 'finished' ? 'Finished' : st === 'paused' ? 'Paused' : st === 'cancelled' ? 'Cancelled' : 'Running'} · {counts.done} of {counts.total - counts.duplicate} done{counts.failed ? ` · ${counts.failed} failed` : ''}{counts.duplicate ? ` · ${counts.duplicate} duplicate` : ''}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {st === 'running' && <button type="button" data-testid="batch-pause" onClick={() => q.pause()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Pause</button>}
                {st === 'paused' && <button type="button" data-testid="batch-resume" onClick={() => q.resume()} style={{ ...primaryButtonStyle, minHeight: 26, fontSize: 11 }}>Resume</button>}
                {(st === 'running' || st === 'paused') && <button type="button" data-testid="batch-cancel" onClick={() => q.cancel()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Cancel</button>}
                {(counts.failed > 0 || counts.cancelled > 0) && st !== 'running' && <button type="button" data-testid="batch-retry" onClick={() => { q.retryFailed(); q.resume() }} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Retry failed</button>}
                <button type="button" data-testid="batch-clear" onClick={() => void clear()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Clear batch</button>
              </div>
              <ul data-testid="batch-jobs" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflow: 'auto' }}>
                {jobs.map((j) => (
                  <li key={j.id} data-testid="batch-job" data-status={j.status} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: C.text }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong>{j.label}</strong> <span style={{ color: j.status === 'failed' ? '#fca5a5' : C.muted2 }}>{STATUS_LABEL[j.status]}{j.error ? `: ${j.error}` : ''}{j.progress ? ` ${j.progress}` : ''}</span>
                      {j.result && <div style={hintStyle}>“{j.result.spokenText}” · {j.result.durationSec}s</div>}
                    </span>
                    {j.status === 'done' && <button type="button" data-testid="batch-save" onClick={() => void save(j)} style={{ ...secondaryButtonStyle, minHeight: 22, fontSize: 10, padding: '0 8px' }}>Save audio</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {note && <div style={hintStyle}>{note}</div>}
          {error && <div role="alert" data-testid="batch-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
          <p style={{ ...hintStyle, margin: 0 }}>Free, in your browser, one contact at a time so memory stays low. Nothing continues after you close the page; reopen it to resume. The voice is synthetic and English only.</p>
          {engine && null}
        </div>
      )}
    </div>
  )
}
