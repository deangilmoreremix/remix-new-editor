import { useEffect, useMemo, useRef, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { WHISPER_CHOICES } from '../localAI/engine'
import { analyzeVideo, dubInto, mixSummary, type Analysis, type DubDeps, type DubResult, type DubStage } from '../localAI/dubbing/pipeline'
import { dubSources, dubTargets, languageName } from '../localAI/dubbing/languages'
import { defaultDubVoice, dubVoicesFor, type DubVoice } from '../localAI/dubbing/voices'
import { downloadPlan, dubFileName, channelsToWav } from '../localAI/dubbing/plan'
import { exportDubbedVideo, type DubExportOk } from '../localAI/dubbing/exportDub'
import { makeBrowserDeps } from '../localAI/dubbing/browserDeps'
import { modelCached } from '../localAI/translation/TranslationProviderRegistry'
import { probeExport } from '../localAI/qa/probeExport'
import { toPlayablePreviewMediaUrl } from '../preview/remoteMedia'
import { MAX_AUDIO_TRACKS } from '../preview/audioMix'
import type { DubSegment } from '../localAI/dubbing/segments'
import { registerStretcher } from '../localAI/fitting/stretch'
import { stretchMono } from '../../../../../lib/audio/timeStretch'

// Pitch-preserving stretch (SoundTouch, lib/audio/timeStretch.js) for the 'stretch' step of the dub fitting chain; the chain only uses it after the voice's own faster speed.
registerStretcher({ id: 'soundtouch', maxRate: 1.25, stretch: (samples, rate, sampleRate) => stretchMono(samples, rate, { sampleRate }) })

/**
 * Free, local dubbing: replace a video's speech with the same words in another language, spoken by a free voice that runs in this browser.
 * Audio replacement only. It is NOT lip sync: the speaker's mouth does not change. It does not clone or imitate the speaker's voice.
 * Without source separation the original voice cannot be pulled out of the music, so inside each detected speech window the original sound is
 * muted or lowered (music in those windows dips with it) and everything outside the windows is the original. Models download only after a yes
 * that shows their sizes; the video, its words and the audio stay on this device. Nothing here uses credits.
 */
const DUB_TRACK_PREFIX = 'Dubbed soundtrack'
export const staleDubTrackIds = (tracks?: ReadonlyArray<{ id: string; name?: string }>): string[] => (tracks ?? []).filter((t) => (t.name ?? '').startsWith(DUB_TRACK_PREFIX)).map((t) => t.id)
/** A model this big gets its own question, with its size, before it downloads. */
export const LARGE_DOWNLOAD_MB = 300
const whisperKey = (model: string) => `remix-whisper-consent:${model}`
const fmtT = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

type Result = DubResult & { wavUrl: string; wavBlob: Blob }
type Exported = { url: string; name: string; info: string; copied: boolean }

function triggerDownload(blob: Blob | string, name: string): void {
  const url = typeof blob === 'string' ? blob : URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  if (typeof blob !== 'string') setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Original versus dubbed, at the same moment of the same video. The picture is the original's; only which sound plays changes. */
export function DubAbPreview({ videoUrl, dubUrl }: { videoUrl: string; dubUrl: string }): React.JSX.Element {
  const video = useRef<HTMLVideoElement>(null)
  const dub = useRef<HTMLAudioElement>(null)
  const [which, setWhich] = useState<'original' | 'dubbed'>('original')
  const apply = (w: 'original' | 'dubbed') => { if (video.current) video.current.muted = w === 'dubbed'; if (dub.current) dub.current.muted = w === 'original' }
  useEffect(() => { apply(which) }, [which, dubUrl])
  const sync = () => { const v = video.current, a = dub.current; if (v && a && Math.abs(a.currentTime - v.currentTime) > 0.12) a.currentTime = v.currentTime }
  return (
    <div data-testid="dub-ab" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {(['original', 'dubbed'] as const).map((w) => (
          <button key={w} type="button" data-testid={`dub-ab-${w}`} aria-pressed={which === w} onClick={() => { setWhich(w); sync() }}
            style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 10px', borderColor: which === w ? C.cyan : C.border, color: which === w ? C.cyan : C.text }}>
            {w === 'original' ? 'A: Original' : 'B: Dubbed'}
          </button>
        ))}
        <span style={hintStyle}>Same picture and position; only the sound switches.</span>
      </div>
      <video ref={video} data-testid="dub-ab-video" src={videoUrl} controls playsInline style={{ width: '100%', maxHeight: 200, background: '#000', borderRadius: 8 }}
        onPlay={() => { sync(); void dub.current?.play().catch(() => undefined) }} onPause={() => dub.current?.pause()} onSeeking={sync} onSeeked={sync} onTimeUpdate={sync}
        onRateChange={() => { if (dub.current && video.current) dub.current.playbackRate = video.current.playbackRate }} />
      <audio ref={dub} data-testid="dub-ab-audio" src={dubUrl} preload="auto" />
    </div>
  )
}

export function DubLocalPanel({ deps: depsOverride }: { deps?: (source: Blob) => DubDeps } = {}): React.JSX.Element {
  const { source, previewVideo, addAudioTrack, removeAudioTrack, previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const media = source?.sourceMedia as unknown
  const sourceUrl = typeof media === 'string' ? media : (media as { url?: string } | null | undefined)?.url
  const projectUrl = toPlayablePreviewMediaUrl(previewVideo?.audioUrl || previewVideo?.url || sourceUrl || '')
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [videoName, setVideoName] = useState('video')
  const [model, setModel] = useState(WHISPER_CHOICES[0].id)
  const [agreed, setAgreed] = useState(false)
  const [from, setFrom] = useState<string>('')
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [segments, setSegments] = useState<DubSegment[]>([])
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [voices, setVoices] = useState<Record<string, string>>({})
  const [mode, setMode] = useState<'mute' | 'reduce'>('mute')
  const [maxSpeed, setMaxSpeed] = useState(1.25)
  const [maxExtend, setMaxExtend] = useState(0.5)
  const [shorten, setShorten] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [results, setResults] = useState<Record<string, Result>>({})
  const [failed, setFailed] = useState<Record<string, string>>({})
  const [exported, setExported] = useState<Record<string, Exported>>({})
  const [exportMsg, setExportMsg] = useState<Record<string, string>>({})
  const [shown, setShown] = useState<string>('')
  const blobRef = useRef<Blob | null>(null)
  const blobKey = useRef('')
  const objectUrl = useRef<string | null>(null)
  const [playUrl, setPlayUrl] = useState('')
  const abort = useRef<AbortController | null>(null)
  const approved = useRef(false)
  // a large download (the 480 MB translator, the 398 MB multilingual voice) is asked about again, with its size, once the languages are chosen: the first box is ticked before any language is
  const [agreedBig, setAgreedBig] = useState<string[]>([])
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; abort.current?.abort(); if (objectUrl.current) URL.revokeObjectURL(objectUrl.current) } }, [])

  const key = file ? `file:${file.name}:${file.size}` : projectUrl
  const hasVideo = !!(file || projectUrl)
  const targets = useMemo(() => (from ? dubTargets(from) : []), [from])
  const chosen = targets.filter((t) => picked[t.code] && t.status.supported)
  const [largeCached, setLargeCached] = useState(false)
  useEffect(() => { let live = true; void modelCached('Xenova/m2m100_418M').then((c) => { if (live) setLargeCached(c) }); return () => { live = false } }, [busy])
  const plan = useMemo(() => downloadPlan({
    translationCached: (_f, to) => (['ar', 'zh', 'ja'].includes(to) ? largeCached : false),
    whisperModel: model, whisperCached: (() => { try { return globalThis.localStorage?.getItem(whisperKey(model)) === '1' } catch { return false } })(),
    from: from || null, targets: chosen.map((t) => ({ code: t.code, voice: dubVoicesFor(t.code).find((v) => v.voice === voices[t.code]) ?? defaultDubVoice(t.code) })),
  }), [model, from, chosen.map((t) => t.code).join(','), voices, largeCached])

  const bigItems = plan.items.filter((it) => !it.cached && it.sizeMB >= LARGE_DOWNLOAD_MB)
  const bigPending = bigItems.filter((it) => !agreedBig.includes(it.id))
  approved.current = agreed && bigPending.length === 0

  // a different video invalidates everything built from the previous one
  useEffect(() => { setAnalysis(null); setSegments([]); setResults({}); setFailed({}); setExported({}); setNotes([]); setError(null); blobRef.current = null; blobKey.current = '' }, [key])

  const loadSource = async (signal: AbortSignal): Promise<Blob> => {
    if (blobRef.current && blobKey.current === key) return blobRef.current
    const blob: Blob = file ?? await (async () => { const r = await fetch(projectUrl, { signal }); if (!r.ok) throw new Error(`The video could not be loaded (HTTP ${r.status}).`); return r.blob() })()
    blobRef.current = blob; blobKey.current = key
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    objectUrl.current = URL.createObjectURL(blob); setPlayUrl(objectUrl.current)
    return blob
  }
  const mkDeps = (b: Blob) => (depsOverride ?? makeBrowserDeps)(b)
  const stageText = (s: DubStage) => ({ decode: 'Reading the video’s audio…', detect: 'Finding the speech…', transcribe: `Transcribing with Whisper…${s.progress ? ` ${Math.round(s.progress * 100)}%` : ''}`, translate: `Translating to ${languageName(s.target ?? '')} (${s.index}/${s.count})…`, speak: `Speaking ${languageName(s.target ?? '')} (${s.index}/${s.count})…`, mix: `Mixing the ${languageName(s.target ?? '')} dub…`, done: 'Done.' }[s.stage])

  const run = async (label: string, fn: (signal: AbortSignal) => Promise<void>) => {
    const ctl = new AbortController(); abort.current = ctl
    setBusy(label); setError(null); setProgress(null)
    try { await fn(ctl.signal) } catch (e) {
      if ((e as Error)?.name !== 'AbortError' && !ctl.signal.aborted) { if (mounted.current) setError(e instanceof Error ? e.message : String(e)) } else if (mounted.current) setError('Stopped.')
    } finally { if (mounted.current) { setBusy(null); setProgress(null) } abort.current = null }
  }

  const analyze = () => run('Analyzing…', async (signal) => {
    if (!agreed) { setError('Tick the box to allow the downloads listed above first.'); return }
    try { globalThis.localStorage?.setItem(whisperKey(model), '1') } catch { /* storage blocked: Whisper asks itself */ }
    const blob = await loadSource(signal)
    const a = await analyzeVideo(mkDeps(blob), { whisperModel: model, language: from || undefined, signal, onStage: (s) => { setBusy(stageText(s)); if (s.progress != null) setProgress(s.progress) } })
    if (!mounted.current) return
    setAnalysis(a); setSegments(a.segments); setNotes(a.notes)
    if (a.sourceLanguage && !from) setFrom(a.sourceLanguage.lang)
  })

  const dubAll = () => run('Dubbing…', async (signal) => {
    if (!analysis || !agreed) { setError('Analyze the video and tick the download box first.'); return }
    const blob = await loadSource(signal)
    const deps = mkDeps(blob)
    const lines = segments.filter((s) => s.text.trim())
    setFailed({})
    for (const t of chosen) {
      if (signal.aborted) break
      const voice: DubVoice | null = dubVoicesFor(t.code).find((v) => v.voice === voices[t.code]) ?? defaultDubVoice(t.code)
      if (!voice) { setFailed((f) => ({ ...f, [t.code]: `No free voice speaks ${t.name}.` })); continue }
      try {
        const r = await dubInto(deps, analysis, lines, {
          target: t.code, voice, from, mode, maxSpeed, maxExtendSec: maxExtend, shorten, signal,
          confirmDownload: { translation: async () => approved.current, voice: async () => approved.current },
          onStage: (s) => setBusy(stageText(s)),
        })
        const wavBlob = channelsToWav(r.channels, r.sampleRate)
        if (!mounted.current) return
        setResults((prev) => { if (prev[t.code]) URL.revokeObjectURL(prev[t.code].wavUrl); return { ...prev, [t.code]: { ...r, wavUrl: URL.createObjectURL(wavBlob), wavBlob } } })
        setShown((s) => s || t.code)
      } catch (e) {
        if ((e as Error)?.name === 'AbortError' || signal.aborted) throw e
        // one language failing must not stop the others
        setFailed((f) => ({ ...f, [t.code]: e instanceof Error ? e.message : String(e) }))
      }
    }
  })

  const exportMp4 = (code: string) => run('Writing the MP4…', async (signal) => {
    const r = results[code]; const blob = blobRef.current
    if (!r || !blob) return
    const out = await exportDubbedVideo(blob, r.channels, r.sampleRate, { signal, onProgress: (p) => setProgress(p) })
    if (!out.ok) { setExportMsg((m) => ({ ...m, [code]: `${out.message}${out.reason === 'video-not-copyable' ? ' Use “Put this dub in the project video” below and export from the Preview and approve step instead.' : ''}` })); return }
    const probe = await probeExport((out as DubExportOk).blob)
    const name = dubFileName(videoName, code, out.extension)
    const info = probe ? `Checked: ${probe.videoCodec ?? 'no video'} video + ${probe.audioCodec ?? 'no audio'} audio, ${probe.durationSec?.toFixed(1)} s. The video frames were copied, not re-encoded (${(out.ms / 1000).toFixed(1)} s).` : 'The file was written but could not be read back to check it.'
    const url = URL.createObjectURL(out.blob)
    setExported((x) => ({ ...x, [code]: { url, name, info, copied: out.videoCopied } })); setExportMsg((m) => ({ ...m, [code]: '' }))
    triggerDownload(out.blob, name)
  })

  const applyToProject = (code: string) => run('Adding…', async () => {
    const r = results[code]; if (!r) return
    const existing = previewSettings?.audioTracks ?? []
    if (existing.length - staleDubTrackIds(existing).length >= MAX_AUDIO_TRACKS) { setError(`The audio mix is full (${MAX_AUDIO_TRACKS} tracks). Remove one in the Audio mix first.`); return }
    if (!globalThis.confirm?.('Using this dub in the project saves a copy of the dubbed audio (the original video sound with the new speech) to this project’s storage so the preview and export can use it. Nothing is saved until you agree. Continue?')) { setError('Not applied: the dub stays in this browser only.'); return }
    for (const id of staleDubTrackIds(previewSettings?.audioTracks)) removeAudioTrack?.(id)
    await addAudioTrack(new File([r.wavBlob], `${DUB_TRACK_PREFIX} (${code}).wav`, { type: 'audio/wav' }), 'voiceover')
    // the new track already holds the original sound everywhere outside the dubbed windows, so the video's own sound is muted (undo in the Audio mix)
    updatePreviewComposition({ videoMuted: true })
  })

  const res = results[shown]
  const voiceOpts = (code: string) => dubVoicesFor(code)

  return (
    <div data-testid="dub-local-panel" style={{ ...panelStyle, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" data-testid="dub-local-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          {open ? 'Hide free local dubbing' : 'Dub into other languages (free, in your browser)'}
        </button>
        <span style={badgeStyle('green')} title="Runs on this device. No credits, no keys; models download once after you agree.">Free, local</span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ ...hintStyle, margin: 0 }} data-testid="dub-local-honesty">
            Replaces the speech with the same words in another language. This is audio replacement, not lip sync: the speaker’s mouth does not change, and the voice is a stock voice, not a copy of theirs.
            The original voice cannot be separated from the music, so inside each detected speech window the original sound is muted or lowered (music dips with it); outside those windows the audio is untouched. Read the translation before using it.
          </p>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={labelStyle}>Video</span>
            <span data-testid="dub-local-video" style={{ ...hintStyle, margin: 0 }}>{file ? file.name : projectUrl ? (previewVideo?.title || 'The video chosen in this project') : 'No video chosen yet'}</span>
            <label style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 10px', display: 'inline-flex', alignItems: 'center' }}>
              Choose a video file…
              <input type="file" accept="video/*" data-testid="dub-local-file" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setVideoName(f.name) } }} />
            </label>
            {file && <button type="button" data-testid="dub-local-clear-file" onClick={() => { setFile(null); setVideoName(previewVideo?.title || 'video') }} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 10px' }}>Use the project video</button>}
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={labelStyle} htmlFor="dub-local-model">Speech recognition</label>
            <select id="dub-local-model" data-testid="dub-local-model" value={model} onChange={(e) => setModel(e.target.value)} disabled={busy !== null} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
              {WHISPER_CHOICES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <label style={labelStyle} htmlFor="dub-local-from">Spoken language</label>
            <select id="dub-local-from" data-testid="dub-local-from" value={from} onChange={(e) => { setFrom(e.target.value); setPicked({}) }} disabled={busy !== null} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
              <option value="">Detect it</option>
              {dubSources().map((c) => <option key={c} value={c}>{languageName(c)}</option>)}
            </select>
          </div>

          <div data-testid="dub-local-plan" style={{ ...hintStyle, margin: 0, borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
            <b>Downloads, once, to this browser (nothing is uploaded):</b>
            <ul style={{ margin: '2px 0 0 14px', padding: 0 }}>
              {plan.items.map((it) => <li key={it.id}>{it.label}: {it.cached ? 'already on this device' : `about ${it.sizeMB} MB`}</li>)}
            </ul>
            {!from && <span>The translation and voice downloads are listed once a language is known.</span>}
          </div>
          <label style={{ fontSize: 11, color: C.text, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" data-testid="dub-local-agree" checked={agreed} disabled={busy !== null} onChange={(e) => setAgreed(e.target.checked)} />
            Download the models above (about {plan.totalMB} MB in total) and run them on this device.
          </label>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" data-testid="dub-local-analyze" disabled={!hasVideo || !agreed || busy !== null} onClick={() => void analyze()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px' }}>
              {analysis ? 'Analyze again' : 'Find and transcribe the speech'}
            </button>
            {busy !== null && <button type="button" data-testid="dub-local-cancel" onClick={() => abort.current?.abort()} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Stop</button>}
          </div>
          {!hasVideo && <div role="status" data-testid="dub-local-blocked" style={{ ...hintStyle, color: '#fcd34d' }}>Choose a video first (above, or in the earlier step).</div>}
          {busy !== null && <div role="status" data-testid="dub-local-busy" style={hintStyle}>{busy}{progress != null && <progress value={progress} max={1} style={{ marginLeft: 8, verticalAlign: 'middle' }} />}</div>}
          {error && <div role="alert" data-testid="dub-local-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}

          {analysis && (
            <div data-testid="dub-local-segments" style={{ display: 'flex', flexDirection: 'column', gap: 4, borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
              <div style={labelStyle}>Speech found: {segments.length} segment{segments.length === 1 ? '' : 's'} in {analysis.durationSec.toFixed(1)} s{analysis.sourceLanguage ? `, ${languageName(analysis.sourceLanguage.lang)} (${analysis.sourceLanguage.how === 'chosen' ? 'chosen' : 'guessed from the words, change it above if wrong'})` : ''}</div>
              {notes.map((n, i) => <div key={i} style={hintStyle}>{n}</div>)}
              {segments.map((s) => (
                <div key={s.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ ...hintStyle, margin: 0, minWidth: 82 }}>{fmtT(s.start)}–{fmtT(s.end)}</span>
                  <input aria-label={`Text of segment ${s.id}`} data-testid="dub-local-segment-text" value={s.text} onChange={(e) => setSegments((all) => all.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)))} style={{ ...inputStyle, minHeight: 24, fontSize: 11, flex: 1 }} />
                </div>
              ))}
              <div style={hintStyle}>Fix any word Whisper got wrong; a blank line is left in the original language.</div>

              <div style={{ ...labelStyle, marginTop: 6 }}>Dub into (one run can make several)</div>
              {!from && <div style={{ ...hintStyle, color: '#fcd34d' }}>Pick the spoken language above first.</div>}
              <div data-testid="dub-local-targets" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {targets.map((t) => (
                  <div key={t.code} data-testid={`dub-local-target-${t.code}`} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <label style={{ fontSize: 11, color: t.status.supported ? C.text : C.muted2, display: 'flex', gap: 5, alignItems: 'center', minWidth: 120 }}>
                      <input type="checkbox" data-testid={`dub-local-pick-${t.code}`} disabled={!t.status.supported || busy !== null} checked={!!picked[t.code] && t.status.supported} onChange={(e) => setPicked((p) => ({ ...p, [t.code]: e.target.checked }))} />
                      {t.name}
                    </label>
                    {t.status.supported ? (
                      <>
                        <span style={badgeStyle(t.status.verified ? 'green' : 'muted')}>{t.status.verified ? 'Checked pair' : 'Not yet checked by a person'}</span>
                        {picked[t.code] && (
                          <select aria-label={`${t.name} voice`} data-testid={`dub-local-voice-${t.code}`} value={voices[t.code] ?? defaultDubVoice(t.code)?.voice ?? ''} onChange={(e) => setVoices((v) => ({ ...v, [t.code]: e.target.value }))} disabled={busy !== null} style={{ ...inputStyle, minHeight: 24, width: 'auto', fontSize: 10 }}>
                            {voiceOpts(t.code).map((v) => <option key={v.voice} value={v.voice}>{v.label}, {v.sizeMB} MB</option>)}
                          </select>
                        )}
                        {t.status.note && picked[t.code] && <span style={{ ...hintStyle, margin: 0, color: '#fcd34d' }}>{t.status.note}</span>}
                      </>
                    ) : <span data-testid={`dub-local-unsupported-${t.code}`} style={{ ...hintStyle, margin: 0 }}>Not available: {t.status.reason}</span>}
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                <label style={labelStyle} htmlFor="dub-local-mode">Original voice</label>
                <select id="dub-local-mode" data-testid="dub-local-mode" value={mode} onChange={(e) => setMode(e.target.value as 'mute' | 'reduce')} disabled={busy !== null} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                  <option value="mute">Mute it where the dub speaks</option>
                  <option value="reduce">Lower it (about 16 dB) where the dub speaks</option>
                </select>
                <label style={labelStyle} htmlFor="dub-local-speed">Fastest dub speech</label>
                <select id="dub-local-speed" data-testid="dub-local-speed" value={maxSpeed} onChange={(e) => setMaxSpeed(Number(e.target.value))} disabled={busy !== null} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                  <option value={1}>Never speed up</option><option value={1.15}>1.15x</option><option value={1.25}>1.25x</option><option value={1.4}>1.4x</option><option value={1.5}>1.5x (hurried)</option>
                </select>
                <label style={labelStyle} htmlFor="dub-local-extend">Let a dub run past its line</label>
                <select id="dub-local-extend" data-testid="dub-local-extend" value={maxExtend} onChange={(e) => setMaxExtend(Number(e.target.value))} disabled={busy !== null} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                  <option value={0}>Never (fixed length)</option><option value={0.5}>Up to 0.5 s</option><option value={1}>Up to 1 s</option><option value={2}>Up to 2 s</option><option value={3}>Up to 3 s</option><option value={5}>Up to 5 s</option>
                </select>
                <label style={{ ...labelStyle, display: 'flex', gap: 4, alignItems: 'center' }} htmlFor="dub-local-shorten">
                  <input id="dub-local-shorten" type="checkbox" data-testid="dub-local-shorten" checked={shorten} disabled={busy !== null} onChange={(e) => setShorten(e.target.checked)} />
                  Shorten the wording when a line is too long (names, prices and web addresses are never touched)
                </label>
              </div>
              {bigItems.length > 0 && (
                <label data-testid="dub-local-agree-large" style={{ fontSize: 11, color: C.text, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <input type="checkbox" data-testid="dub-local-agree-large-box" checked={bigPending.length === 0} disabled={busy !== null} onChange={(e) => setAgreedBig(e.target.checked ? bigItems.map((it) => it.id) : [])} />
                  <span>These are large downloads, one time, to this browser: {bigItems.map((it) => `${it.label} (about ${it.sizeMB} MB)`).join('; ')}. Download them and run them on this device (about {bigItems.reduce((a, it) => a + it.sizeMB, 0)} MB).</span>
                </label>
              )}
              <button type="button" data-testid="dub-local-start" disabled={!chosen.length || !agreed || bigPending.length > 0 || busy !== null} onClick={() => void dubAll()} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px', alignSelf: 'flex-start' }}>
                {chosen.length ? `Make ${chosen.length} dub${chosen.length === 1 ? '' : 's'}: ${chosen.map((t) => t.name).join(', ')}` : 'Pick at least one language to dub into'}
              </button>
              {Object.entries(failed).map(([c, m]) => <div key={c} role="alert" data-testid={`dub-local-failed-${c}`} style={{ color: '#fca5a5', fontSize: 11 }}>{languageName(c)}: {m}</div>)}
            </div>
          )}

          {Object.keys(results).length > 0 && (
            <div data-testid="dub-local-results" style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {Object.keys(results).map((c) => (
                  <button key={c} type="button" data-testid={`dub-local-result-${c}`} aria-pressed={shown === c} onClick={() => setShown(c)} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 10px', borderColor: shown === c ? C.cyan : C.border, color: shown === c ? C.cyan : C.text }}>{languageName(c)}</button>
                ))}
              </div>
              {res && (
                <>
                  <div data-testid="dub-local-summary" style={hintStyle}>{mixSummary(res)} The voice is {res.voice.label}. Translated with {res.translator === 'browser' ? 'this browser’s translator' : res.translator === 'm2m100' ? 'M2M100 (large model)' : 'OPUS-MT'}.</div>
                  <div data-testid="dub-local-timing" style={hintStyle}>
                    Timing: {res.timing.dubbed} of {res.timing.segments} lines dubbed; average start offset {res.timing.meanStartDriftSec.toFixed(2)} s, worst {res.timing.maxStartDriftSec.toFixed(2)} s; {res.timing.overflowCount} line{res.timing.overflowCount === 1 ? '' : 's'} longer than the original window (worst +{res.timing.maxOverflowSec.toFixed(2)} s, nothing was cut off).
                  </div>
                  {res.pairNote && <div data-testid="dub-local-pairnote" style={{ ...hintStyle, color: '#fcd34d' }}>{res.pairNote}</div>}
                  {[...res.warnings].map((w, i) => <div key={i} style={{ ...hintStyle, color: '#fcd34d' }}>{w}</div>)}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 150, overflow: 'auto' }}>
                    {res.segments.map((s) => (
                      <div key={s.id} data-testid="dub-local-seg-row" style={{ fontSize: 10, color: s.status === 'overflow' ? '#fca5a5' : C.muted }}>
                        {fmtT(s.windowStart)} · {s.status === 'kept-original' ? 'kept original' : `${s.status}${s.speed > 1 ? ` ${s.speed.toFixed(2)}x` : ''}`} · {s.text || s.sourceText}
                        {s.shortenedFrom && <div data-testid="dub-local-shortened">Shortened to fit (was: {s.shortenedFrom}). {s.steps.find((x) => x.strategy === 'shorten')?.detail}</div>}
                        {s.warnings.map((w, i) => <div key={i} role={s.status === 'overflow' ? 'alert' : undefined} data-testid={s.status === 'overflow' ? 'dub-local-overflow-warning' : undefined}>{w}</div>)}
                      </div>
                    ))}
                  </div>
                  {playUrl && <DubAbPreview videoUrl={playUrl} dubUrl={res.wavUrl} />}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" data-testid="dub-local-export" disabled={busy !== null} onClick={() => void exportMp4(shown)} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px' }}>Download dubbed MP4 ({languageName(shown)})</button>
                    <button type="button" data-testid="dub-local-srt" onClick={() => triggerDownload(new Blob([res.captions.srt], { type: 'application/x-subrip' }), dubFileName(videoName, shown, 'srt'))} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Captions (.srt)</button>
                    <button type="button" data-testid="dub-local-vtt" onClick={() => triggerDownload(new Blob([res.captions.vtt], { type: 'text/vtt' }), dubFileName(videoName, shown, 'vtt'))} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Captions (.vtt)</button>
                    <button type="button" data-testid="dub-local-wav" onClick={() => triggerDownload(res.wavBlob, dubFileName(videoName, shown, 'wav'))} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Dubbed audio (.wav)</button>
                    <button type="button" data-testid="dub-local-use" disabled={busy !== null} onClick={() => void applyToProject(shown)} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Put this dub in the project video</button>
                  </div>
                  {exported[shown] && <div role="status" data-testid="dub-local-exported" style={hintStyle}>{exported[shown].name}: {exported[shown].info}</div>}
                  {exportMsg[shown] && <div role="alert" data-testid="dub-local-export-error" style={{ color: '#fca5a5', fontSize: 11 }}>{exportMsg[shown]}</div>}
                  <div style={hintStyle}>The MP4 keeps the original picture untouched and replaces only the sound track (AAC). Captions are one cue per dubbed line, timed to where the dub plays.</div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
