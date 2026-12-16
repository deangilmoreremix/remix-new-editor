import { useEffect, useRef, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { useAuthConfig } from '@ohb/lib/authConfig'
import {
  DUB_MODEL_ID, DubCancelled, dubDisclosure, dubPersonalizedDisclosure, dubPersonalizedReadiness, dubReadiness, estimateDub, runDub, runDubPersonalized,
  type DubDeps, type DubPersonalizedDeps, type DubPersonalizedStage,
} from '../dubJob'
import { toPlayablePreviewMediaUrl } from '../preview/remoteMedia'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'

type Props = {
  videoSec?: number | null; deps?: DubDeps; languages?: readonly string[]; apiKeyOverride?: string
  /** The speech the person previewed. When there is one, "with my personalized speech" is offered. */
  audio?: Blob | null; sampleAudio?: boolean; stale?: boolean; speechSec?: number | null
  /** Tests inject these; the app loads the real ones only when Start is pressed. */
  personalizedDeps?: Partial<Pick<DubPersonalizedDeps, 'fetchVideo' | 'muxAudio' | 'uploadFile'>>
  /**
   * Called once a personalized dub replaced the preview video. The speech is now part of that video, so a caller whose speech also sits in the audio mix
   * uses this to silence the mix copy; the function it returns undoes that and runs when the person goes back to the original video.
   */
  onPersonalizedApplied?: () => (() => void) | void
}

const STAGE_TEXT: Record<DubPersonalizedStage, string> = {
  preparing: 'Putting your speech on the video…', uploading: 'Uploading the prepared video…', dubbing: 'Dubbing (this can take a few minutes)…',
}

async function loadPersonalizedDeps(base: DubDeps, over: Props['personalizedDeps']): Promise<DubPersonalizedDeps> {
  const [studio, mux] = await Promise.all([over?.uploadFile ? null : import('@ohb/packages/studio/src/muapi'), over?.muxAudio ? null : import('../localAI/audio/muxAudio')])
  return {
    ...base,
    fetchVideo: over?.fetchVideo ?? (async (url, signal) => {
      const res = await fetch(toPlayablePreviewMediaUrl(url), { signal })
      if (!res.ok) throw new Error('The video could not be read in your browser.')
      return res.blob()
    }),
    muxAudio: over?.muxAudio ?? (async (v, a, o) => { const r = await mux!.replaceVideoAudio(v, a, o); return { blob: r.blob } }),
    uploadFile: over?.uploadFile ?? ((studio!.uploadFile) as DubPersonalizedDeps['uploadFile']),
  }
}

async function loadDeps(): Promise<DubDeps> {
  const m = await import('@ohb/packages/studio/src/muapi')
  return { processV2V: m.processV2V as DubDeps['processV2V'], estimateV2VCost: m.estimateV2VCost as DubDeps['estimateV2VCost'] }
}
async function loadLanguages(): Promise<readonly string[]> {
  const m = await import('@ohb/packages/studio/src/videoToolCapabilities.js') as { getVideoToolOptionDefinitions?: (model: { id: string }) => Array<{ key: string; enum?: unknown }> }
  const def = m.getVideoToolOptionDefinitions?.({ id: DUB_MODEL_ID })?.find((d) => d.key === 'language')
  return Array.isArray(def?.enum) ? def!.enum.filter((x): x is string => typeof x === 'string') : []
}

/**
 * Dub the chosen video into another language with the existing premium translate model. Uses the person's MuAPI credits, so it only starts from the
 * Start button, after the cost note is on screen and the confirmation is ticked. The result returns to the preview with an undo.
 */
export function DubPanel({ videoSec, deps, languages: languagesProp, apiKeyOverride, audio = null, sampleAudio = false, stale = false, speechSec, personalizedDeps, onPersonalizedApplied }: Props): React.JSX.Element {
  const { previewVideo, setPreviewVideo } = useDemoPersonalize()
  const { apiKey: storedKey } = useAuthConfig()
  const apiKey = apiKeyOverride ?? storedKey ?? ''
  const [open, setOpen] = useState(false)
  const [languages, setLanguages] = useState<readonly string[]>(languagesProp ?? [])
  const [language, setLanguage] = useState('Spanish')
  const [estimate, setEstimate] = useState<{ cost: number; currency: string } | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ url: string; personalized: boolean } | null>(null)
  const [mode, setMode] = useState<'as_is' | 'personalized'>('as_is')
  const [stage, setStage] = useState<DubPersonalizedStage | null>(null)
  const original = useRef<typeof previewVideo>(null)
  const restoreMix = useRef<(() => void) | null>(null)
  const abort = useRef<AbortController | null>(null)
  // A result for a video that has since been replaced, or one that arrives after this step was left, must never overwrite the newer choice.
  const currentUrl = useRef<string | undefined>(previewVideo?.url)
  currentUrl.current = previewVideo?.url
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; abort.current?.abort() } }, [])

  useEffect(() => {
    if (!open || languages.length > 0) return
    let live = true
    void loadLanguages().then((l) => { if (!live) return; if (!l.length) { setError('The language list could not be loaded.'); return } setLanguages(l); if (!l.includes('Spanish')) setLanguage(l[0]) }).catch(() => { if (live) setError('The language list could not be loaded.') })
    return () => { live = false }
  }, [open, languages.length])

  const personalized = mode === 'personalized' && !!audio
  const ready = personalized
    ? dubPersonalizedReadiness({ videoUrl: previewVideo?.url, hasKey: !!apiKey, language, languages, videoSec, hasAudio: !!audio, sampleAudio, stale, speechSec })
    : dubReadiness({ videoUrl: previewVideo?.url, hasKey: !!apiKey, language, languages, videoSec })

  // Ask the provider for a price once it is possible to, so the note can show a real figure. Never blocks or charges anything.
  useEffect(() => {
    setEstimate(null)
    if (!open || !ready.ok || !previewVideo?.url || personalized) return
    const ctl = new AbortController(); let live = true
    void (async () => { const d = deps ?? await loadDeps(); const e = await estimateDub(d, previewVideo.url, language, ctl.signal); if (live) setEstimate(e) })().catch(() => undefined)
    return () => { live = false; ctl.abort() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, language, previewVideo?.url, ready.ok, personalized])

  const start = async () => {
    if (!previewVideo?.url || !ready.ok || !agreed || running) return
    setError(null); setDone(null); setRunning(true)
    const ctl = new AbortController(); abort.current = ctl
    const before = previewVideo
    try {
      const d = deps ?? await loadDeps()
      const r = personalized && audio
        ? await runDubPersonalized(await loadPersonalizedDeps(d, personalizedDeps), { apiKey, videoUrl: before.url, language, languages, signal: ctl.signal, audio, onStage: (st) => { if (mounted.current) setStage(st) } })
        : await runDub(d, { apiKey, videoUrl: before.url, language, languages, signal: ctl.signal })
      if (!mounted.current) return
      if (currentUrl.current !== before.url) { setError('The video was changed while it was being dubbed, so that result was not applied. Start again on the video you want.'); return }
      original.current = before
      setPreviewVideo?.({ url: r.url, poster: null, title: `${language} dub${personalized ? ' (personalized)' : ''}: ${before.title}`, kind: 'uploaded' })
      setDone({ url: r.url, personalized })
      if (personalized) { restoreMix.current?.(); restoreMix.current = onPersonalizedApplied?.() ?? null }
    } catch (e) {
      if (!mounted.current) return
      if (e instanceof DubCancelled) setError('Stopped waiting. The provider may still finish a job it already accepted.')
      else setError(e instanceof Error ? e.message : String(e))
    } finally { if (mounted.current) { setRunning(false); setStage(null) } abort.current = null }
  }
  const undo = () => { if (original.current) { setPreviewVideo?.(original.current); original.current = null; setDone(null); restoreMix.current?.(); restoreMix.current = null } }

  return (
    <div data-testid="dub-panel" style={{ ...panelStyle, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" data-testid="dub-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          {open ? 'Hide dubbing' : 'Dub this video into another language'}
        </button>
        <span style={{ ...badgeStyle('muted'), color: '#fcd34d' }} title="Runs on your MuAPI account and uses credits">Uses credits</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {!ready.ok && <div role="status" data-testid="dub-blocked" style={{ ...hintStyle, color: '#fcd34d' }}>{ready.reason}</div>}
          {languages.length > 0 && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={labelStyle} htmlFor="dub-language">Language</label>
              <select id="dub-language" data-testid="dub-language" value={language} onChange={(e) => setLanguage(e.target.value)} disabled={running} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                {languages.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          )}
          {audio && (
            <div role="radiogroup" aria-label="What to dub" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 11, color: C.text, display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" name="dub-mode" data-testid="dub-mode-as-is" checked={mode === 'as_is'} disabled={running} onChange={() => { setMode('as_is'); setAgreed(false) }} />
                The video as it is
              </label>
              <label style={{ fontSize: 11, color: C.text, display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" name="dub-mode" data-testid="dub-mode-personalized" checked={mode === 'personalized'} disabled={running} onChange={() => { setMode('personalized'); setAgreed(false) }} />
                With my personalized speech on it
              </label>
            </div>
          )}
          <p data-testid="dub-cost" style={{ ...hintStyle, margin: 0 }}>{personalized ? dubPersonalizedDisclosure(language) : dubDisclosure(language, estimate)}</p>
          <label style={{ fontSize: 11, color: C.text, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" data-testid="dub-agree" checked={agreed} disabled={running} onChange={(e) => setAgreed(e.target.checked)} />
            I understand this uses credits and sends my video address to the provider.
          </label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" data-testid="dub-start" disabled={!ready.ok || !agreed || running} onClick={() => void start()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px' }}>
              {running ? (stage ? STAGE_TEXT[stage] : 'Dubbing…') : 'Start dubbing'}
            </button>
            {running && <button type="button" data-testid="dub-cancel" onClick={() => abort.current?.abort()} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Stop waiting</button>}
            {done && original.current && <button type="button" data-testid="dub-undo" onClick={undo} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Use the original video</button>}
          </div>
          {done && <div role="status" data-testid="dub-done" style={hintStyle}>Done. The preview now shows the dubbed video{done.personalized ? ' (made from your video with the personalized speech)' : ''}. Listen to it, then approve as usual; nothing else was generated.</div>}
          {error && <div role="alert" data-testid="dub-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
        </div>
      )}
    </div>
  )
}
