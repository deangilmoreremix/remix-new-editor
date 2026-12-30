import { underscoreFileStem, uniqueStems } from '../downloadFileName'
import { useEffect, useRef, useState } from 'react'
import { Film } from 'lucide-react'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { BatchPersonalizationQueue, idbQueueStore, type BatchJob, type BatchRecord } from '../localAI/batch/BatchPersonalizationQueue'
import { idbBlobStore } from '../localAI/batch/speechBatch'
import { once, talkingVideoProcessor, type Spokesperson, type VideoJobResult } from '../localAI/batch/videoBatch'
import { FaceTrackingEngine, createMediaPipeDetector, type FaceAssessment } from '../localAI/face/FaceTrackingEngine'
import { AUDIO2FACE, createOrtRunner, fetchModelBytes } from '../localAI/face/AudioToFaceEngine'
import { mouthGeometry } from '../localAI/face/talkingPhoto'
import { KOKORO_VOICES } from '../localAI/voice/LocalVoiceEngine'
import { useLocalVoice } from '../localAI/voice/useLocalVoice'
import { validateTemplates } from '../registry/variableRegistry'
// @ts-ignore -- untyped JS module: the saved-contact store (Lead Finder + Personalizer)
import { listProfiles } from '../../../../../lib/contactStore.js'

const MAX_SIDE = 720
const blobs = idbBlobStore('personalization-batch-video:')
const STATUS: Record<BatchJob['status'], string> = { queued: 'Waiting', running: 'Working…', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', duplicate: 'Duplicate (skipped)' }

/**
 * Batch talking-photo videos: one authorized photo, one personalized video per saved contact, rendered one after another in this browser (free, nothing
 * uploaded). Each video is basic 2D mouth animation (not realistic lip sync), labelled "AI-generated". Recording runs in real time, so the tab must stay
 * visible; a 6-second video takes about as long to record as it plays, plus speech and animation time.
 */
const BATCH_KEY = 'pz-batchvideo-id'

export function BatchTalkingPhotoPanel({ defaultOpen = false }: { defaultOpen?: boolean } = {}): React.JSX.Element {
  const { ensure, state } = useLocalVoice()
  const [open, setOpen] = useState(defaultOpen)
  const [consent, setConsent] = useState(false)
  const [script, setScript] = useState('Hi {{first_name}}, I made this video for {{business_name}}.')
  const [voice, setVoice] = useState(KOKORO_VOICES[0].id)
  const [spokes, setSpokes] = useState<Spokesperson | null>(null)
  const [assessment, setAssessment] = useState<FaceAssessment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [, tick] = useState(0)
  const queue = useRef<BatchPersonalizationQueue<VideoJobResult> | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // Clear forgets the batch for good: the remembered id, the saved checkpoint and the stored videos
  const clearBatch = async (q: BatchPersonalizationQueue<VideoJobResult>) => {
    q.cancel(); queue.current = null; tick((n) => n + 1)
    let id: string | null = null
    try { id = localStorage.getItem(BATCH_KEY); localStorage.removeItem(BATCH_KEY) } catch { /* nothing remembered */ }
    if (!id) return
    try { await idbQueueStore<VideoJobResult>(id).clear(); await blobs.clearPrefix(`${id}/`) } catch { /* best effort */ }
  }
  const tracker = useRef<FaceTrackingEngine | null>(null)
  // After a reload (or turning the feature off and on) bring back the last batch: finished videos stay downloadable from this browser's storage.
  // A video that was still being made cannot continue, so it reports that and the person starts a new batch.
  useEffect(() => {
    let id: string | null = null
    try { id = localStorage.getItem(BATCH_KEY) } catch { /* not remembered */ }
    if (!id || queue.current) return
    const q = new BatchPersonalizationQueue<VideoJobResult>({
      store: idbQueueStore<VideoJobResult>(id),
      processor: async () => { throw new Error('This video was interrupted by a reload. Start a new batch to make it.') },
      concurrency: 1, maxRetries: 0,
    })
    void q.restore().then((ok) => { if (ok && !queue.current) { queue.current = q; q.subscribe(() => tick((n) => n + 1)); tick((n) => n + 1) } })
  }, [])

  const records = (): BatchRecord[] => (listProfiles() as Array<{ id: string; name?: string; variables?: Record<string, unknown> }>).filter((p) => p?.id).map((p) => ({ id: String(p.id), profile: p as never, label: String(p.name || p.variables?.businessName || p.id) }))

  const onPhoto = async (file: File | undefined) => {
    if (!file) return
    setError(null); setSpokes(null); setAssessment(null); setBusy('Finding the face…')
    try {
      const bmp = await createImageBitmap(file)
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
      const size = { w: Math.round(bmp.width * k), h: Math.round(bmp.height * k) }
      const base = document.createElement('canvas'); base.width = size.w; base.height = size.h
      base.getContext('2d')!.drawImage(bmp, 0, 0, size.w, size.h)
      tracker.current ??= new FaceTrackingEngine(await createMediaPipeDetector())
      const { face, assessment: a } = await tracker.current.pick(base)
      setAssessment(a)
      setSpokes({ image: base, imageSize: size, geometry: mouthGeometry(face.landmarks, size.w, size.h) })
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }

  const start = async () => {
    if (!spokes) return
    setError(null); setBusy('Preparing…')
    try {
      const e = await ensure()
      if (!e.modelState().consent && !window.confirm('Speaking needs a one-time 93 MB voice model, downloaded to this browser. Download now?')) throw new Error('The voice model was not downloaded.')
      await e.prepare()
      const batchId = `video-${Date.now().toString(36)}`
      try { localStorage.setItem(BATCH_KEY, batchId) } catch { /* not remembered */ }
      const q = new BatchPersonalizationQueue<VideoJobResult>({
        store: idbQueueStore<VideoJobResult>(batchId),
        processor: talkingVideoProcessor({
          engine: e, blobs, script, voice, spokesperson: spokes, batchId, canvas: () => canvas.current!,
          getRunner: once(async () => createOrtRunner(await fetchModelBytes({ onProgress: (m) => setBusy(m) }))),
        }),
        concurrency: 1, maxRetries: 0,
      })
      q.add(records())
      queue.current = q; q.subscribe(() => tick((n) => n + 1)); tick((n) => n + 1)
      q.start()
    } catch (err) { setError(err instanceof Error ? err.message : String(err)) } finally { setBusy(null) }
  }

  // `a.download` with a non-ASCII name is saved by Chromium as "download": ASCII stems (accents folded, other scripts hashed), unique across the batch
  const nameFor = (job: { label: string }) => {
    const all = (queue.current?.getJobs() ?? []) as Array<{ label: string }>
    const stems = uniqueStems(all.map((x) => underscoreFileStem(x.label)), '_')
    const i = all.findIndex((x) => x === job)
    return i >= 0 ? stems[i] : underscoreFileStem(job.label)
  }

  const save = async (j: BatchJob<VideoJobResult>) => {
    const b = j.result && (await blobs.get(j.result.videoKey)); if (!b) { setError('The video is no longer stored in this browser.'); return }
    const url = URL.createObjectURL(b); const a = document.createElement('a'); a.href = url; a.download = `${nameFor(j)}.webm`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  const q = queue.current
  const counts = q?.counts(); const st = q?.getState()
  const list = open ? records() : []
  const missing = list.filter((r) => validateTemplates([script], r.profile).some((i) => i.severity === 'missing')).length
  const ready = consent && !!spokes && assessment?.ok === true && list.length > 0

  return (
    <div data-testid="batchvideo-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Film size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="batchvideo-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>Batch talking-photo videos</button>
        <span style={badgeStyle('muted')}>Practice</span>
      </div>
      {/* stays mounted while the panel is collapsed: a running batch keeps drawing into it */}
      <canvas ref={canvas} style={{ display: 'none' }} />
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!q && (
            <>
              <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 11, color: C.text }}>
                <input type="checkbox" data-testid="batchvideo-consent" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 2, accentColor: C.cyan }} />
                <span>I have permission from the person in the photo to animate their likeness in every video made here.</span>
              </label>
              <label style={labelStyle} htmlFor="batchvideo-photo">Spokesperson photo (used for every contact)</label>
              <input id="batchvideo-photo" data-testid="batchvideo-photo" type="file" accept="image/*" disabled={!consent || busy !== null} onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = '' }} />
              {assessment && !assessment.ok && <div role="alert" data-testid="batchvideo-assess" style={{ color: '#fcd34d', fontSize: 11 }}>{assessment.reasons.join(' ')}</div>}
              <label style={labelStyle} htmlFor="batchvideo-script">Line for each contact</label>
              <textarea id="batchvideo-script" data-testid="batchvideo-script" rows={2} value={script} onChange={(e) => setScript(e.target.value)} style={{ ...inputStyle, padding: 8, resize: 'vertical' }} />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <select data-testid="batchvideo-voice" aria-label="Voice" value={voice} onChange={(e) => setVoice(e.target.value)} style={{ ...inputStyle, minHeight: 28, width: 'auto', fontSize: 11 }}>{KOKORO_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
                <span data-testid="batchvideo-count" style={hintStyle}>{list.length} saved contact{list.length === 1 ? '' : 's'}{missing ? ` · ${missing} lack a value this line uses and will fail` : ''}</span>
              </div>
              <button type="button" data-testid="batchvideo-start" disabled={!ready || busy !== null} onClick={() => void start()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 12 }}>{busy ?? `Make ${list.length} video${list.length === 1 ? '' : 's'}`}</button>
            </>
          )}
          {q && counts && (
            <>
              <div data-testid="batchvideo-summary" role="status" style={{ fontSize: 11, color: C.text }}>
                {st === 'finished' ? 'Finished' : st === 'paused' ? 'Paused' : st === 'cancelled' ? 'Cancelled' : 'Running'} · {counts.done} of {counts.total - counts.duplicate} done{counts.failed ? ` · ${counts.failed} failed` : ''}{counts.duplicate ? ` · ${counts.duplicate} duplicate` : ''}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {st === 'running' && <button type="button" data-testid="batchvideo-pause" onClick={() => q.pause()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Pause</button>}
                {st === 'paused' && <button type="button" data-testid="batchvideo-resume" onClick={() => q.resume()} style={{ ...primaryButtonStyle, minHeight: 26, fontSize: 11 }}>Resume</button>}
                {(st === 'running' || st === 'paused') && <button type="button" data-testid="batchvideo-cancel" onClick={() => q.cancel()} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Cancel</button>}
                {(counts.failed > 0 || counts.cancelled > 0) && st !== 'running' && <button type="button" data-testid="batchvideo-retry" onClick={() => { q.retryFailed(); q.resume() }} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Retry failed</button>}
                <button type="button" data-testid="batchvideo-clear" onClick={() => void clearBatch(q)} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11 }}>Clear</button>
              </div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflow: 'auto' }}>
                {q.getJobs().map((j) => (
                  <li key={j.id} data-testid="batchvideo-job" data-status={j.status} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: C.text }}>
                    <span style={{ flex: 1, minWidth: 0 }}><strong>{j.label}</strong> <span style={{ color: j.status === 'failed' ? '#fca5a5' : C.muted2 }}>{STATUS[j.status]}{j.error ? `: ${j.error}` : ''}{j.progress ? ` ${j.progress}` : ''}</span>{j.result && <div style={hintStyle}>“{j.result.spokenText}” · {j.result.durationSec}s · {Math.round(j.result.bytes / 1024)} KB</div>}</span>
                    {j.status === 'done' && <button type="button" data-testid="batchvideo-save" onClick={() => void save(j)} style={{ ...secondaryButtonStyle, minHeight: 22, fontSize: 10, padding: '0 8px' }}>Save video</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && <div role="alert" data-testid="batchvideo-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
          <p style={{ ...hintStyle, margin: 0 }}>
            Free, in your browser, one video at a time. Keep this tab visible while it renders: recording runs in real time. Practice previews with simple cartoon-style mouth movement, not realistic lip sync and not meant for sending to clients; every video is labelled “AI-generated”.
            Models: face animation {AUDIO2FACE.sizeMB} MB (Apache-2.0), voice 93 MB, face finder 3.8 MB, each downloaded after you agree. {state?.consent ? '' : 'The voice model downloads when you start.'} A reload keeps finished videos in this browser but does not resume an unfinished batch.
          </p>
        </div>
      )}
    </div>
  )
}
