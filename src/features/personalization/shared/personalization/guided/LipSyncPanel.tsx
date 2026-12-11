import { useEffect, useMemo, useRef, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { useAuthConfig } from '@ohb/lib/authConfig'
import { hasVideoRetiming } from '../preview/videoTiming'
import {
  LipSyncCancelled, lipSyncDisclosure, lipSyncReadiness, runLipSync, toLipSyncModels,
  type LipSyncDeps, type LipSyncModel, type LipSyncStage,
} from '../lipSyncJob'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'

type Props = {
  /** The speech the person previewed. Null until there is one. */
  audio: Blob | null
  sampleAudio: boolean
  stale: boolean
  /** Seconds of speech and of video, when known, so a mismatch is said out loud. */
  speechSec?: number | null
  videoSec?: number | null
  /** Tests inject these; the app loads the real provider calls only when Start is pressed. */
  deps?: LipSyncDeps
  models?: ReadonlyArray<Parameters<typeof toLipSyncModels>[0][number]>
  apiKeyOverride?: string
}

async function loadDeps(): Promise<LipSyncDeps> {
  const m = await import('@ohb/packages/studio/src/muapi')
  return { uploadFile: m.uploadFile as LipSyncDeps['uploadFile'], processLipSync: m.processLipSync as LipSyncDeps['processLipSync'] }
}
async function loadModels() {
  const m = await import('@ohb/packages/studio/src/models.js')
  return m.videoLipSyncModels as ReadonlyArray<Parameters<typeof toLipSyncModels>[0][number]>
}

/**
 * Premium lip sync inside the modal: match the lips in the chosen video to the speech just previewed, then return to the preview with the result and an undo.
 * Uses the person's MuAPI credits, so it only ever starts from the Start button, after the cost note is on screen and they have ticked the confirmation.
 */
export function LipSyncPanel({ audio, sampleAudio, stale, speechSec, videoSec, deps, models: modelsProp, apiKeyOverride }: Props): React.JSX.Element {
  const { previewVideo, setPreviewVideo, previewSettings } = useDemoPersonalize()
  const { apiKey: storedKey } = useAuthConfig()
  const apiKey = apiKeyOverride ?? storedKey ?? ''
  const [open, setOpen] = useState(false)
  const [models, setModels] = useState<LipSyncModel[]>(() => (modelsProp ? toLipSyncModels(modelsProp) : []))
  const [modelId, setModelId] = useState('')
  const [resolution, setResolution] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [stage, setStage] = useState<LipSyncStage | null>(null)
  // True from the click until the job ends, including the moment before the first stage is reported (loading the provider code). A ref as well as
  // state, so a second click in the same instant is refused too: each start is an upload and a charged generation.
  const [starting, setStarting] = useState(false)
  const inFlight = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ url: string } | null>(null)
  const original = useRef<typeof previewVideo>(null)
  const abort = useRef<AbortController | null>(null)
  // The video that is chosen right now, and whether this panel is still on screen. A result for a video that has since been
  // replaced (or that arrives after the person left this step) must never overwrite the newer choice.
  const currentUrl = useRef<string | undefined>(previewVideo?.url)
  currentUrl.current = previewVideo?.url
  // The speech that is chosen right now. A result made for earlier speech (replaced, or its timing edited, while the job ran) would
  // show mouth movements that do not match what the video now plays, so it is not applied.
  const currentAudio = useRef<Blob | null>(audio)
  currentAudio.current = audio
  // The returned video is played with the preview's trim and speed, so a result made from the whole video only lines up while both are untouched.
  const retimed = previewSettings ? hasVideoRetiming(previewSettings) : false
  const currentRetimed = useRef(retimed)
  currentRetimed.current = retimed
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; abort.current?.abort() } }, [])

  useEffect(() => {
    if (!open || models.length > 0) return
    let live = true
    void loadModels().then((raw) => { if (live) setModels(toLipSyncModels(raw)) }).catch(() => { if (live) setError('The lip-sync model list could not be loaded.') })
    return () => { live = false }
  }, [open, models.length])
  const model = useMemo(() => models.find((m) => m.id === modelId) ?? models[0], [models, modelId])
  useEffect(() => { if (model) { setModelId(model.id); setResolution((r) => (r && model.resolutions.includes(r) ? r : model.defaultResolution)) } }, [model])

  const ready = lipSyncReadiness({ hasAudio: !!audio, sampleAudio, stale, videoUrl: previewVideo?.url, hasKey: !!apiKey, retimed })
  const running = stage !== null || starting
  const longer = speechSec != null && videoSec != null && speechSec > videoSec + 0.25

  const start = async () => {
    if (!audio || !model || !previewVideo?.url || !ready.ok || !agreed || running || inFlight.current) return
    inFlight.current = true
    setStarting(true)
    setError(null); setDone(null)
    const ctl = new AbortController(); abort.current = ctl
    const before = previewVideo
    const speech = audio
    try {
      const d = deps ?? await loadDeps()
      const r = await runLipSync(d, { apiKey, audio, videoUrl: previewVideo.url, model, resolution, signal: ctl.signal, onStage: setStage })
      if (!mounted.current) return
      if (currentUrl.current !== before.url) { setError('The video was changed while the lips were being matched, so that result was not applied. Start again on the video you want.'); return }
      if (currentRetimed.current) { setError('The video was trimmed or its speed was changed while the lips were being matched, so that result was not applied. Reset the trim and speed, then start again.'); return }
      if (currentAudio.current !== speech) { setError('The speech was changed while the lips were being matched, so that result was not applied. Start again with the speech you want.'); return }
      original.current = before
      setPreviewVideo?.({ url: r.url, poster: null, title: `Lip-synced: ${before.title}`, kind: 'uploaded' })
      setDone({ url: r.url })
    } catch (e) {
      if (!mounted.current) return
      if (e instanceof LipSyncCancelled) setError('Stopped waiting. The provider may still finish a job it already accepted.')
      else setError(e instanceof Error ? e.message : String(e))
    } finally { inFlight.current = false; if (mounted.current) setStarting(false); setStage(null); abort.current = null }
  }
  const undo = () => { if (original.current) { setPreviewVideo?.(original.current); original.current = null; setDone(null) } }

  return (
    <div data-testid="lipsync-panel" style={{ ...panelStyle, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" data-testid="lipsync-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>Match lips to this speech</button>
        <span style={{ ...badgeStyle('muted'), color: '#fcd34d' }} title="Runs on your MuAPI account and uses credits">Uses credits</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {!ready.ok && <div role="status" data-testid="lipsync-blocked" style={{ ...hintStyle, color: '#fcd34d' }}>{ready.reason}</div>}
          {longer && <div role="alert" data-testid="lipsync-longer" style={{ color: '#fcd34d', fontSize: 11 }}>The speech ({speechSec!.toFixed(1)}s) is longer than the video ({videoSec!.toFixed(1)}s), so the lips can only match the part that fits. Shorten the line or speed it up above first.</div>}
          {models.length > 0 && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={labelStyle} htmlFor="lipsync-model">Model</label>
              <select id="lipsync-model" data-testid="lipsync-model" value={model?.id ?? ''} onChange={(e) => setModelId(e.target.value)} disabled={running} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              {model && model.resolutions.length > 0 && (
                <select aria-label="Resolution" data-testid="lipsync-resolution" value={resolution ?? ''} onChange={(e) => setResolution(e.target.value)} disabled={running} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                  {model.resolutions.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              )}
            </div>
          )}
          <p data-testid="lipsync-cost" style={{ ...hintStyle, margin: 0 }}>{lipSyncDisclosure(model)}</p>
          <label style={{ fontSize: 11, color: C.text, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" data-testid="lipsync-agree" checked={agreed} disabled={running} onChange={(e) => setAgreed(e.target.checked)} />
            I understand this uses credits and uploads my speech audio.
          </label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" data-testid="lipsync-start" disabled={!ready.ok || !agreed || running || !model} onClick={() => void start()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px' }}>
              {stage === 'uploading' ? 'Uploading audio…' : stage === 'generating' ? 'Matching lips…' : 'Start lip sync'}
            </button>
            {running && <button type="button" data-testid="lipsync-cancel" onClick={() => abort.current?.abort()} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Stop waiting</button>}
            {done && original.current && <button type="button" data-testid="lipsync-undo" onClick={undo} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Use the original video</button>}
          </div>
          {done && <div role="status" data-testid="lipsync-done" style={hintStyle}>Done. The preview now shows the lip-synced video. Review it, then approve as usual; nothing else was generated.</div>}
          {error && <div role="alert" data-testid="lipsync-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
        </div>
      )}
    </div>
  )
}
