import { useEffect, useMemo, useRef, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, chipStyle, hintStyle, inputStyle, labelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'
import { resolveTemplate, listVariables, type VariableProfile } from '../registry/variableRegistry'
import {
  wordsToTokens, toVariable, fromVariable, tokensToTemplate, replacementSegments, searchTokens, adjustBoundary, type ScriptToken, type VariableToken,
} from '../localAI/transcriptVariables'
import { buildPersonalizedSoundtrack } from '../localAI/audio/personalizeSoundtrack'
import { decodeToMono } from '../localAI/audio/decodeToMono'
import { MIXED_TRACK_WARNING } from '../localAI/audio/audioReplacement'
import { KOKORO_VOICES, VoiceError } from '../localAI/voice/LocalVoiceEngine'
import { useLocalVoice } from '../localAI/voice/useLocalVoice'
import { SpeechCompare } from './SpeechCompare'
import { clearCompare, publishCompare } from '../localAI/audio/compareStore'
import type { CompareWindow } from '../localAI/audio/personalizeSoundtrack'
import { encodeWav } from '../../../../../cinegen/lib/local-ai/wav'
import { transcribeVideo, WHISPER_CHOICES } from '../localAI/engine'

/**
 * Pick spoken words from the video's own transcript and turn them into variables ("John" -> {{firstName}}, "ABC Roofing" -> {{businessName}}),
 * then build a soundtrack where only those words are re-spoken with a free local voice and everything else is the original audio.
 * Transcription (Whisper) and speech (Kokoro) run in the browser; the video and the audio stay on the device while you build and preview. Applying the result to the video saves a copy of the audio to the project's storage (after a prompt).
 * Applying again replaces the soundtrack this editor added earlier.
 * The new voice is synthetic, so it will not sound like the original speaker, and music mixed into the track is replaced in those ranges too.
 */
import { MAX_AUDIO_TRACKS } from '../preview/audioMix'
import { toPlayablePreviewMediaUrl } from '../preview/remoteMedia'

const SOUNDTRACK_NAME = 'Personalized soundtrack.wav'
/** Ids of soundtracks this editor added earlier, so applying again replaces them instead of stacking a second copy. */
export const staleSoundtrackIds = (tracks?: ReadonlyArray<{ id: string; name?: string }>): string[] => (tracks ?? []).filter((t) => t.name === SOUNDTRACK_NAME).map((t) => t.id)
const UPLOAD_NOTICE = 'Using this audio in the video saves a copy of it (your original soundtrack with the new spoken words) to this project\'s storage, so the preview and export can use it. Nothing is saved until you agree. Continue?'

export function TranscriptVariableEditor({ profile }: { profile: VariableProfile }): React.JSX.Element {
  const { source, previewVideo, addAudioTrack, removeAudioTrack, previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const { engine, state, ensure } = useLocalVoice()
  // A studio source carries the video as a plain URL string; older shapes used an object with a url.
  const media = source?.sourceMedia as unknown
  const sourceUrl = typeof media === 'string' ? media : (media as { url?: string } | null | undefined)?.url
  // demo videos on remote hosts only load through the same-origin proxy (CORS / Referer), same as the preview player
  // the video picked in step 2 (an upload or another demo) wins over the one that was opened; after a Recast the audible soundtrack is the performance clip's own audio
  const videoUrl = toPlayablePreviewMediaUrl(previewVideo?.audioUrl || previewVideo?.url || sourceUrl || '')
  const [tokens, setTokens] = useState<ScriptToken[]>([])
  const [anchor, setAnchor] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const [variable, setVariable] = useState('firstName')
  const [query, setQuery] = useState('')
  const [voice, setVoice] = useState(KOKORO_VOICES[0].id)
  const [model, setModel] = useState(WHISPER_CHOICES[0].id)
  const player = useRef<HTMLAudioElement | null>(null)
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [built, setBuilt] = useState<{ url: string; blob: Blob; windows: CompareWindow[]; key: string } | null>(null)
  // the business details the built audio was spoken from; if they change, that audio no longer matches what the preview labels say
  const controller = useRef<AbortController | null>(null)

  const variables = useMemo(() => listVariables().filter((v) => v.kind === 'text'), [])
  const hits = useMemo(() => new Set(searchTokens(tokens, query)), [tokens, query])
  const selection = anchor === null ? null : [Math.min(anchor, focus ?? anchor), Math.max(anchor, focus ?? anchor)] as const
  const template = tokensToTemplate(tokens)
  const segments = useMemo(() => replacementSegments(tokens), [tokens])
  // everything the built audio depends on; a build that finishes after any of these changed is out of date
  const inputKey = JSON.stringify([profile ?? null, voice, segments])
  const stale = !!built && built.key !== inputKey
  const valueFor = (key: string) => {
    const r = resolveTemplate(`{{${key}}}`, profile)
    return r.missing.length ? null : r.text
  }
  const missingValues = segments.filter((s) => !valueFor(s.variable))
  const variableIndexes = tokens.flatMap((t, i) => (t.type === 'variable' ? [i] : []))
  // let the Preview and approve step play original versus personalized without this editor being open
  const sourceKey = String((source as { id?: string } | null | undefined)?.id ?? 'default')
  const published = useRef(false)
  useEffect(() => {
    if (!built || stale || !videoUrl) { if (published.current) { clearCompare(sourceKey); published.current = false }; return }
    publishCompare(sourceKey, {
      originalUrl: videoUrl,
      personalizedUrl: built.url,
      windows: built.windows,
      labels: built.windows.map((w, i) => `${variableIndexes[i] !== undefined ? (tokens[variableIndexes[i]] as VariableToken).originalText : w.variable} → ${valueFor(w.variable) ?? ''}`),
    })
    published.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps -- republish only when the built audio, its freshness or the video changes
  }, [built, stale, videoUrl, sourceKey])

  // Word times from the transcript are approximate (typically 0.2-0.4 s late), so each cut can be nudged and listened to before anything is built.
  const nudge = (index: number, edge: 'start' | 'end', delta: number) => {
    const t = tokens[index] as VariableToken
    setTokens(adjustBoundary(tokens, index, edge, (edge === 'start' ? t.start : t.end) + delta)); setBuilt(null)
  }
  const playRange = (start: number, end: number) => {
    if (stopTimer.current) clearTimeout(stopTimer.current)
    player.current?.pause()
    const a = new Audio(videoUrl)
    player.current = a
    a.currentTime = Math.max(0, start - 0.25) // a little lead-in so the cut is heard in context
    void a.play().catch(() => undefined)
    stopTimer.current = setTimeout(() => a.pause(), (end - Math.max(0, start - 0.25) + 0.25) * 1000)
  }

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError(null)
    try { await fn() } catch (e) {
      if ((e instanceof VoiceError && e.code === 'cancelled') || (e as Error)?.name === 'AbortError') return
      setError(e instanceof Error ? e.message : String(e))
    } finally { setBusy(null) }
  }

  const transcribe = () => run('transcribe', async () => {
    controller.current = new AbortController()
    const out = await transcribeVideo(videoUrl, { model, signal: controller.current.signal, onProgress: (p) => setBusy(`Transcribing… ${Math.round((p.progress ?? 0) * 100)}%`) })
    const words = out.captions.map((c) => ({ text: c.text, start: c.startMs / 1000, end: c.endMs / 1000 }))
    if (!words.length) throw new Error('No speech was found in this video.')
    setTokens(wordsToTokens(words)); setAnchor(null); setFocus(null); setBuilt(null)
  })

  const pickWord = (i: number, extend: boolean) => {
    if (tokens[i].type === 'variable') return
    if (!extend || anchor === null) { setAnchor(i); setFocus(i) } else setFocus(i)
  }

  const makeVariable = () => {
    if (!selection) return
    try { setTokens(toVariable(tokens, selection[0], selection[1], variable)); setAnchor(null); setFocus(null); setBuilt(null); setError(null) } catch (e) { setError((e as Error).message) }
  }

  const build = () => run('build', async () => {
    controller.current = new AbortController()
    const spokenFrom = inputKey
    const voiceEngine = await ensure()
    if (!voiceEngine.modelState().consent) { setError('Download the voice model first.'); return }
    await voiceEngine.prepare()
    setBusy('Reading the video’s audio…')
    const orig = await decodeToMono(videoUrl, { signal: controller.current.signal })
    const out = await buildPersonalizedSoundtrack({
      original: orig.samples, sampleRate: orig.sampleRate, segments, valueFor, signal: controller.current.signal,
      speak: async (text, speed) => {
        setBusy(`Speaking “${text}”…`)
        const r = await voiceEngine.synthesize({ script: text, profile: null, voice, speed })
        return { samples: r.samples, sampleRate: r.sampleRate, durationSec: r.durationSec }
      },
    })
    setWarnings(out.warnings)
    if (built) URL.revokeObjectURL(built.url)
    const blob = encodeWav(out.samples, out.sampleRate)
    setBuilt({ url: URL.createObjectURL(blob), blob, windows: out.windows, key: spokenFrom })
  })

  const addToVideo = () => run('add', async () => {
    if (!built || stale) return
    const existing = previewSettings?.audioTracks ?? []
    if (existing.length - staleSoundtrackIds(existing).length >= MAX_AUDIO_TRACKS) { setError(`The audio mix is full (${MAX_AUDIO_TRACKS} tracks). Remove one in the Audio mix first; the video's own sound was left on.`); return }
    if (!globalThis.confirm?.(UPLOAD_NOTICE)) { setError('Not applied: the audio was kept in this browser only.'); return }
    // applying twice (or after a rebuild) must replace the earlier soundtrack, not stack a second one on top of it
    for (const id of staleSoundtrackIds(previewSettings?.audioTracks)) removeAudioTrack?.(id)
    await addAudioTrack(new File([built.blob], SOUNDTRACK_NAME, { type: 'audio/wav' }), 'voiceover')
    // The new track already contains the original audio everywhere except the replaced words, so the video's own sound is muted (undo in the Audio mix).
    updatePreviewComposition({ videoMuted: true })
  })

  const download = () => run('download', async () => { const e = await ensure(); await e.prepare() })
  const consent = state?.consent ?? false

  return (
    <div data-testid="transcript-editor" style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
      <div style={labelStyle}>Say a different name in the video’s own speech (experimental)</div>
      <p style={{ ...hintStyle, margin: 0 }}>Transcribe the video, select the words that should change (for example “John” or “ABC Roofing”), and make them variables.</p>

      {!tokens.length ? (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <select data-testid="transcript-model" aria-label="Transcription model" value={model} onChange={(e) => setModel(e.target.value)} style={{ ...inputStyle, minHeight: 28, width: 'auto', fontSize: 11 }}>
            {WHISPER_CHOICES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <button type="button" data-testid="transcript-start" disabled={!videoUrl || busy !== null} onClick={() => void transcribe()} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px', borderColor: C.cyan, color: C.cyan }}>
            {busy ?? 'Transcribe this video (free, in your browser)'}
          </button>
        </div>
      ) : (
        <>
          <input data-testid="transcript-search" aria-label="Search the transcript" placeholder="Search words…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ ...inputStyle, minHeight: 26, fontSize: 11 }} />
          <div data-testid="transcript-words" style={{ display: 'flex', flexWrap: 'wrap', gap: 3, maxHeight: 140, overflow: 'auto' }}>
            {tokens.map((t, i) => {
              const picked = selection !== null && i >= selection[0] && i <= selection[1]
              return t.type === 'variable' ? (
                <button key={i} type="button" data-testid="transcript-variable" title="Click to turn back into the original words" onClick={() => { setTokens(fromVariable(tokens, i)); setBuilt(null) }} style={{ ...chipStyle(true), minHeight: 22, fontSize: 11 }}>
                  {t.prefix}{`{{${t.key}}}`}{t.suffix} ✕
                </button>
              ) : (
                <button key={i} type="button" data-testid="transcript-word" aria-pressed={picked} onClick={(e) => pickWord(i, e.shiftKey)} style={{ ...chipStyle(picked), minHeight: 22, fontSize: 11, outline: hits.has(i) ? `1px solid ${C.cyan}` : undefined }}>
                  {t.text}
                </button>
              )
            })}
          </div>
          <div style={hintStyle}>Click a word, Shift-click another to select a phrase.</div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <select data-testid="transcript-variable-pick" aria-label="Variable" value={variable} onChange={(e) => setVariable(e.target.value)} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
              {variables.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
            </select>
            <button type="button" data-testid="transcript-make" disabled={!selection} onClick={makeVariable} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11, padding: '0 10px' }}>Make variable</button>
          </div>
          <div data-testid="transcript-template" style={{ ...hintStyle, color: C.text }}>{template}</div>

          {variableIndexes.length > 0 && (
            <div data-testid="transcript-plan" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={hintStyle}>Word times are approximate. Play each part that will be replaced and nudge its start and end until it covers exactly that word.</div>
              {variableIndexes.map((ti) => {
                const t = tokens[ti] as VariableToken
                const v = valueFor(t.key)
                const btn = { ...secondaryButtonStyle, minHeight: 22, fontSize: 10, padding: '0 6px' }
                return (
                  <div key={ti} data-testid="transcript-plan-row" style={{ border: `1px solid ${C.border}`, borderRadius: 6, padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 11, color: C.text }}>“{t.originalText}” → {v ? <strong>“{v}”</strong> : <span style={{ color: '#fca5a5' }}>no value for {t.key} yet</span>}</div>
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', fontSize: 10, color: C.muted2 }}>
                      <button type="button" data-testid="transcript-play" onClick={() => playRange(t.start, t.end)} style={{ ...btn, borderColor: C.cyan, color: C.cyan }}>▶ Play original part</button>
                      <span>Start {t.start.toFixed(2)}s</span>
                      <button type="button" data-testid="transcript-start-minus" aria-label="Start 0.05 seconds earlier" onClick={() => nudge(ti, 'start', -0.05)} style={btn}>−</button>
                      <button type="button" data-testid="transcript-start-plus" aria-label="Start 0.05 seconds later" onClick={() => nudge(ti, 'start', 0.05)} style={btn}>+</button>
                      <span>End {t.end.toFixed(2)}s</span>
                      <button type="button" data-testid="transcript-end-minus" aria-label="End 0.05 seconds earlier" onClick={() => nudge(ti, 'end', -0.05)} style={btn}>−</button>
                      <button type="button" data-testid="transcript-end-plus" aria-label="End 0.05 seconds later" onClick={() => nudge(ti, 'end', 0.05)} style={btn}>+</button>
                      {t.adjusted && <span style={{ color: C.cyan }}>adjusted</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {segments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {!consent && <button type="button" data-testid="transcript-download" disabled={busy !== null} onClick={() => void download()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Download the voice model (93 MB, once)</button>}
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <select data-testid="transcript-voice" aria-label="Voice" value={voice} onChange={(e) => { setVoice(e.target.value); setBuilt(null) }} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>
                  {KOKORO_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
                <button type="button" data-testid="transcript-build" disabled={busy !== null || !consent || missingValues.length > 0} onClick={() => void build()} style={{ ...primaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 12px' }}>Preview personalized audio</button>
                {busy && <button type="button" data-testid="transcript-cancel" onClick={() => { controller.current?.abort(); engine?.cancelAll() }} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Cancel</button>}
              </div>
              {missingValues.length > 0 && <div role="alert" style={{ color: '#fca5a5', fontSize: 11 }}>Fill in {[...new Set(missingValues.map((m) => m.variable))].join(', ')} in the business details first.</div>}
              {built && stale && <div role="status" data-testid="transcript-stale" style={{ color: '#fcd34d', fontSize: 11 }}>The business details changed after this audio was built. Build it again to hear the new names.</div>}
              {built && !stale && (
                <div data-testid="transcript-built" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <SpeechCompare originalUrl={videoUrl} personalizedUrl={built.url} windows={built.windows} labels={built.windows.map((w, i) => `${variableIndexes[i] !== undefined ? (tokens[variableIndexes[i]] as VariableToken).originalText : w.variable} → ${valueFor(w.variable) ?? ''}`)} />
                  <button type="button" data-testid="transcript-add" disabled={busy !== null} onClick={() => void addToVideo()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 12px' }}>Use this audio in the video</button>
                </div>
              )}
              {warnings.map((w) => <div key={w} role="status" style={{ color: '#fcd34d', fontSize: 11 }}>{w}</div>)}
              <p style={{ ...hintStyle, margin: 0 }}>Building and previewing stay in this browser; “Use this audio in the video” saves a copy to the project storage after you agree. {MIXED_TRACK_WARNING} The new voice is synthetic: it will not sound like the original speaker.</p>
            </div>
          )}
        </>
      )}
      {busy && busy !== 'transcribe' && <div role="status" data-testid="transcript-busy" style={hintStyle}>{busy}</div>}
      {error && <div role="alert" data-testid="transcript-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
    </div>
  )
}
