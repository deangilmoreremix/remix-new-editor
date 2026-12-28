import { useEffect, useRef, useState } from 'react'
import { QA_OPEN_EVENT } from './qaActions'
import { Music, Mic, Trash2, Volume2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { Tip } from './editor/Tip'
import { loadWaveform, type WaveformData } from './editor/waveform'
import { AUDIO_ACCEPT_ATTRIBUTE, validateAudioFile } from './audioTrack'
import { SoundEffectsPicker } from './SoundEffectsPicker'
import { SpeechQaPanel } from './SpeechQaPanel'
import { TrackLevel } from './TrackLevel'
import { TrackFx } from './TrackFx'
import type { PreviewInputProps } from '../preview/types'
import { decodeForMix } from '../localAI/audio/mixPlan'
import { encodeSoundtrack, renderSoundtrack, SOUNDTRACK_RATES, type SoundtrackFormat } from '../localAI/audio/soundtrack'
import { encodeWav16Multi } from '../../../../../lib/audio/wav.js'
import { C, chipStyle, hintStyle, inputStyle, labelStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { DEFAULT_DUCK, MAX_AUDIO_TRACKS, SOLO_VIDEO, normalizeVolumeKeys, type AudioTrack, type AudioTrackKind, type DuckingSettings } from '../preview/audioMix'

/**
 * Audio mix (Step 4): the video's own sound and any number of tracks (music, voiceover) with volume, fades, start, trim, mute and
 * solo. A track's waveform sits on a strip the width of the video, so its start and length are visible; the same numbers drive
 * the live preview and the exported video. Uploading is free and uses no credits.
 */
export function AudioPanel({ inputProps }: { inputProps?: PreviewInputProps } = {}): React.JSX.Element {
  const { previewSettings, updatePreviewComposition, addAudioTrack, removeAudioTrack } = useDemoPersonalize()
  const videoUrl = inputProps?.videoUrl && !inputProps.isImageSource ? inputProps.videoUrl : null
  const [editNote, setEditNote] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pickKind, setPickKind] = useState<AudioTrackKind>('music')
  const fileRef = useRef<HTMLInputElement>(null)
  // "Open audio mix" in the quality check expands this panel
  useEffect(() => {
    const h = (e: Event) => { if ((e as CustomEvent).detail?.target === 'audio') setOpen(true) }
    window.addEventListener(QA_OPEN_EVENT, h)
    return () => window.removeEventListener(QA_OPEN_EVENT, h)
  }, [])
  const tracks = previewSettings.audioTracks ?? []
  const videoVolume = previewSettings.videoVolume ?? 1
  const solo = previewSettings.audioSolo
  const durationSec = previewSettings.durationInFrames / Math.max(1, previewSettings.fps)

  const setTrack = (id: string, patch: Partial<AudioTrack>) =>
    updatePreviewComposition({ audioTracks: tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
  const toggleSolo = (id: string) => updatePreviewComposition({ audioSolo: solo === id ? undefined : id })

  const newId = () => `audio_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const fileSeconds = async (t: AudioTrack) => (await loadWaveform(t.url))?.durationSec ?? 0
  /** Cuts a track in two at a time in the video: both halves play the same file, one after the other, so the sound is unbroken. */
  const splitTrack = (t: AudioTrack, atSec: number) => {
    if (tracks.length >= MAX_AUDIO_TRACKS) { setEditNote(`The audio mix is full (${MAX_AUDIO_TRACKS} tracks).`); return }
    const into = atSec - t.start
    if (!(into > 0.05) || (t.length !== undefined && !(into < t.length - 0.05))) { setEditNote(`Pick a time inside "${t.name}" (it plays from ${t.start.toFixed(1)} s${t.length !== undefined ? ` to ${(t.start + t.length).toFixed(1)} s` : ''}).`); return }
    const first: AudioTrack = { ...t, length: into, fadeOut: 0 }
    const { speech: _s, ...rest } = t
    const second: AudioTrack = { ...rest, id: newId(), name: `${t.name} (2)`, start: atSec, trimStart: t.trimStart + into, length: t.length !== undefined ? t.length - into : undefined, fadeIn: 0 }
    updatePreviewComposition({ audioTracks: tracks.flatMap((x) => (x.id === t.id ? [first, second] : [x])) })
    setEditNote(`Split "${t.name}" at ${atSec.toFixed(2)} s into two pieces.`)
  }
  /** A copy of the track that starts where the original ends (so a short music loop can be repeated). */
  const duplicateTrack = async (t: AudioTrack) => {
    if (tracks.length >= MAX_AUDIO_TRACKS) { setEditNote(`The audio mix is full (${MAX_AUDIO_TRACKS} tracks).`); return }
    const len = t.length ?? Math.max(0.1, (await fileSeconds(t)) - t.trimStart)
    const { speech: _s, ...rest } = t
    const copy: AudioTrack = { ...rest, id: newId(), name: `${t.name} (copy)`, start: Math.min(Math.max(0, durationSec - 0.1), t.start + len) }
    updatePreviewComposition({ audioTracks: [...tracks, copy] })
    setEditNote(`Copied "${t.name}" to start at ${copy.start.toFixed(2)} s.`)
  }
  /** Overlaps a track with the one before it and fades one out while the other fades in (the two gains add up to full level). */
  const crossfadeWithPrevious = async (t: AudioTrack, sec: number) => {
    const before = tracks.filter((x) => x.id !== t.id && x.start <= t.start).sort((a, b) => b.start - a.start)[0] ?? tracks.filter((x) => x.id !== t.id).sort((a, b) => a.start - b.start)[0]
    if (!before) { setEditNote('There is no other track to crossfade with.'); return }
    const prevEnd = before.start + (before.length ?? Math.max(0.1, (await fileSeconds(before)) - before.trimStart))
    const x = Math.max(0.1, Math.min(sec, 10))
    const start = Math.max(before.start, prevEnd - x)
    updatePreviewComposition({ audioTracks: tracks.map((y) => (y.id === t.id ? { ...y, start, fadeIn: x } : y.id === before.id ? { ...y, fadeOut: x } : y)) })
    setEditNote(`"${before.name}" fades out while "${t.name}" fades in over ${x.toFixed(1)} s (${start.toFixed(2)} s to ${(start + x).toFixed(2)} s).`)
  }
  /** Brings the video's own sound into the mix as a track, so every tool here (shaping, split, levels) can work on it. The original sound is switched off. */
  const videoSoundToTrack = async () => {
    if (!videoUrl) return
    setEditNote('Reading the video\'s sound…')
    const d = await decodeForMix(videoUrl)
    if (!d) { setEditNote('The video\'s own sound could not be read (it may have no audio).'); return }
    const wav = encodeWav16Multi(d.channels, d.sampleRate) as Blob
    const ok = await addAudioTrack(new File([wav], 'Video sound.wav', { type: 'audio/wav' }), 'music', { name: 'Video sound', volume: 1 })
    if (ok) { updatePreviewComposition({ videoMuted: true }); setEditNote('The video\'s sound is now a track below, and the original sound is muted so it is not heard twice.') }
    else setEditNote('The video\'s sound could not be added as a track.')
  }

  const onFile = (file: File | undefined) => {
    if (!file) return
    const problem = validateAudioFile(file)
    if (problem) { setError(problem); return }
    setError(null)
    void addAudioTrack(file, pickKind)
  }

  const num = (id: string, label: string, value: number, min: number, max: number, step: number, onChange: (v: number) => void) => (
    <label htmlFor={id} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 9, color: C.muted2 }}>
      {label}
      <input id={id} data-testid={id} type="number" aria-label={label} min={min} max={max} step={step} value={Math.round(value * 100) / 100} onChange={(e) => { if (e.target.value.trim() !== '') onChange(Math.min(max, Math.max(min, Number(e.target.value)))) }} style={{ ...inputStyle, minHeight: 26, padding: '0 6px', fontSize: 11 }} />
    </label>
  )

  return (
    <div data-testid="audio-panel" data-qa-target="audio" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Volume2 size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="audio-toggle-panel" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          Audio mix {tracks.length ? `· ${tracks.length} track${tracks.length > 1 ? 's' : ''}` : ''}
        </button>
      </div>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <Tip id="audioVideoSound" side="top"><div style={labelStyle}>Video sound</div></Tip>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input data-testid="audio-video-volume" type="range" aria-label="Video sound volume" min={0} max={1} step={0.01} value={videoVolume} onChange={(e) => updatePreviewComposition({ videoVolume: Number(e.target.value) })} style={{ flex: 1, accentColor: C.cyan }} />
              <button type="button" data-testid="audio-video-mute" aria-pressed={previewSettings.videoMuted === true} onClick={() => updatePreviewComposition({ videoMuted: !previewSettings.videoMuted })} style={{ ...chipStyle(previewSettings.videoMuted === true), minHeight: 26, fontSize: 10 }}>Mute</button>
              <button type="button" data-testid="audio-video-solo" aria-pressed={solo === SOLO_VIDEO} onClick={() => toggleSolo(SOLO_VIDEO)} style={{ ...chipStyle(solo === SOLO_VIDEO), minHeight: 26, fontSize: 10 }}>Solo</button>
            </div>
            <div data-testid="audio-video-fades" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              {(['videoFadeIn', 'videoFadeOut'] as const).map((k) => (
                <label key={k} style={{ ...hintStyle, margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {k === 'videoFadeIn' ? 'Fade in' : 'Fade out'}
                  <input data-testid={`audio-${k}`} type="number" min={0} max={10} step={0.5} aria-label={k === 'videoFadeIn' ? 'Video sound fade in seconds' : 'Video sound fade out seconds'}
                    value={previewSettings[k] ?? 0} onChange={(e) => updatePreviewComposition({ [k]: Math.max(0, Math.min(10, Number(e.target.value) || 0)) || undefined })}
                    style={{ width: 54, background: C.field, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, padding: '2px 6px', fontSize: 11 }} /> s
                </label>
              ))}
            </div>
            {videoUrl && <VideoWave url={videoUrl} muted={previewSettings.videoMuted === true} />}
            {videoUrl && <button type="button" data-testid="audio-video-to-track" onClick={() => void videoSoundToTrack()} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, alignSelf: 'flex-start' }}>Edit the video's sound as a track</button>}
          </div>

          {tracks.map((t) => (
            <div key={t.id} data-testid="audio-track" data-track-id={t.id} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t.kind === 'voiceover' ? <Mic size={12} aria-hidden /> : <Music size={12} aria-hidden />}
                <span style={{ color: C.text, fontSize: 11, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }} title={t.name}>{t.name}</span>
                <button type="button" data-testid="audio-track-mute" aria-pressed={t.muted} onClick={() => setTrack(t.id, { muted: !t.muted })} style={{ ...chipStyle(t.muted), minHeight: 24, fontSize: 10 }}>Mute</button>
                <button type="button" data-testid="audio-track-solo" aria-pressed={solo === t.id} onClick={() => toggleSolo(t.id)} style={{ ...chipStyle(solo === t.id), minHeight: 24, fontSize: 10 }}>Solo</button>
                <button type="button" data-testid="audio-track-delete" aria-label={`Remove ${t.name}`} onClick={() => removeAudioTrack(t.id)} style={{ ...secondaryButtonStyle, minHeight: 24, width: 28, padding: 0, display: 'grid', placeItems: 'center' }}><Trash2 size={12} aria-hidden /></button>
              </div>
              <WaveStrip track={t} videoDurationSec={durationSec} onDuration={(d) => { if (t.fileDuration === undefined || Math.abs(t.fileDuration - d) > 0.01) setTrack(t.id, { fileDuration: d }) }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 9, color: C.muted2 }}>Volume</span>
                <input data-testid="audio-track-volume" type="range" aria-label={`${t.name} volume`} min={0} max={1} step={0.01} value={t.volume} onChange={(e) => setTrack(t.id, { volume: Number(e.target.value) })} style={{ flex: 1, accentColor: C.cyan }} />
                <select data-testid="audio-track-kind" aria-label={`${t.name} type`} value={t.kind} onChange={(e) => setTrack(t.id, { kind: e.target.value as AudioTrackKind })} style={{ ...inputStyle, minHeight: 24, width: 'auto', fontSize: 10 }}>
                  <option value="music">Music</option>
                  <option value="voiceover">Voiceover</option>
                </select>
              </div>
              <TrackLevel track={t} onChange={(patch) => setTrack(t.id, patch)} />
              <TrackFx track={t} onChange={(patch) => setTrack(t.id, patch)} />
              <TrackEdits track={t} durationSec={durationSec} onSplit={(at) => splitTrack(t, at)} onDuplicate={() => void duplicateTrack(t)} onCrossfade={(sec) => void crossfadeWithPrevious(t, sec)} canCrossfade={tracks.length > 1} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
                <label htmlFor={`audio-length-${t.id}`} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 9, color: C.muted2 }}>
                  Play for (s)
                  <input id={`audio-length-${t.id}`} data-testid={`audio-length-${t.id}`} type="number" aria-label="Play for seconds (empty means until the end)" min={0.1} step={0.1} placeholder="to end"
                    value={t.length === undefined ? '' : Math.round(t.length * 100) / 100}
                    onChange={(e) => setTrack(t.id, { length: e.target.value.trim() === '' ? undefined : Math.max(0.1, Number(e.target.value)) })}
                    style={{ ...inputStyle, minHeight: 26, padding: '0 6px', fontSize: 11 }} />
                </label>
                {num(`audio-start-${t.id}`, 'Start (s)', t.start, 0, Math.max(0, durationSec - 0.1), 0.1, (v) => setTrack(t.id, { start: v }))}
                {num(`audio-trim-${t.id}`, 'Skip (s)', t.trimStart, 0, 3600, 0.1, (v) => setTrack(t.id, { trimStart: v }))}
                {num(`audio-fadein-${t.id}`, 'Fade in (s)', t.fadeIn, 0, 30, 0.1, (v) => setTrack(t.id, { fadeIn: v }))}
                {num(`audio-fadeout-${t.id}`, 'Fade out (s)', t.fadeOut, 0, 30, 0.1, (v) => setTrack(t.id, { fadeOut: v }))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: C.muted2 }}>
                  <input data-testid={`audio-loop-${t.id}`} type="checkbox" checked={t.loop === true} onChange={(e) => setTrack(t.id, { loop: e.target.checked ? true : undefined })} />
                  Loop until the end
                </label>
                <label htmlFor={`audio-keys-${t.id}`} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: C.muted2, flex: 1, minWidth: 160 }}>
                  Volume points
                  <input id={`audio-keys-${t.id}`} data-testid={`audio-keys-${t.id}`} type="text" aria-label="Volume points as seconds:level pairs, for example 0:1, 2:0.3, 4:1" placeholder="0:1, 2:0.3, 4:1" defaultValue={(t.volumeKeys ?? []).map((k) => `${k.t}:${k.v}`).join(', ')}
                    onBlur={(e) => {
                      const pairs = e.target.value.split(/[,;]/).map((p) => p.trim().split(':').map(Number)).filter((p) => p.length === 2).map(([tt, v]) => ({ t: tt, v }))
                      setTrack(t.id, { volumeKeys: normalizeVolumeKeys(pairs) })
                    }}
                    style={{ ...inputStyle, minHeight: 26, padding: '0 6px', fontSize: 11, flex: 1 }} />
                </label>
              </div>
            </div>
          ))}

          {tracks.some((t) => t.kind === 'voiceover') && tracks.some((t) => t.kind === 'music') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.text }}>
                <input data-testid="audio-duck" type="checkbox" checked={previewSettings.audioDuck?.enabled === true} onChange={(e) => updatePreviewComposition({ audioDuck: e.target.checked ? { enabled: true, ...previewSettings.audioDuck } : undefined })} />
                Lower music under the voiceover
              </label>
              {previewSettings.audioDuck?.enabled && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: C.muted2 }}>
                  Music level under voice
                  <input data-testid="audio-duck-level" type="range" aria-label="Music level while the voiceover plays" min={0} max={1} step={0.05} value={previewSettings.audioDuck.level ?? DEFAULT_DUCK.level}
                    onChange={(e) => updatePreviewComposition({ audioDuck: { ...previewSettings.audioDuck!, enabled: true, level: Number(e.target.value) } })} style={{ accentColor: C.cyan }} />
                </label>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['music', 'voiceover'] as const).map((kind) => (
              <Tip key={kind} id="audioAdd" side="top">
                <button
                  type="button"
                  data-testid={`audio-add-${kind}`}
                  disabled={tracks.length >= MAX_AUDIO_TRACKS}
                  onClick={() => { setPickKind(kind); fileRef.current?.click() }}
                  style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px', borderColor: C.cyan, color: C.cyan }}
                >
                  {kind === 'music' ? 'Add music' : 'Add voiceover'}
                </button>
              </Tip>
            ))}
            <input ref={fileRef} type="file" hidden data-testid="audio-file" accept={AUDIO_ACCEPT_ATTRIBUTE} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          {editNote && <div data-testid="audio-edit-note" role="status" style={{ ...hintStyle, margin: 0, fontSize: 10 }}>{editNote}</div>}
          <Soundtrack inputProps={inputProps} />
          <SpeechQaPanel />
          {tracks.some((t) => t.kind === 'voiceover') && tracks.some((t) => t.kind === 'music') && (() => {
            const duck = previewSettings.ducking
            const on = !!duck?.enabled
            const set = (patch: Partial<DuckingSettings>) => updatePreviewComposition({ ducking: { ...(duck ?? { enabled: true }), ...patch, enabled: patch.enabled ?? on } })
            return (
              <div data-testid="audio-ducking" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ ...labelStyle, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input data-testid="audio-ducking-on" type="checkbox" checked={on} onChange={(e) => set({ enabled: e.target.checked })} />
                  Lower the music while the voiceover speaks
                </label>
                {on && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {num('audio-duck-depth', 'Lower by (%)', Math.round((duck?.depth ?? 0.7) * 100), 0, 95, 5, (v) => set({ depth: v / 100 }))}
                    {num('audio-duck-attack', 'Fade down (s)', duck?.attackSec ?? 0.15, 0.01, 5, 0.05, (v) => set({ attackSec: v }))}
                    {num('audio-duck-release', 'Fade back (s)', duck?.releaseSec ?? 0.5, 0.01, 10, 0.05, (v) => set({ releaseSec: v }))}
                  </div>
                )}
              </div>
            )
          })()}
          <SoundEffectsPicker />
          {error && <div role="alert" data-testid="audio-error" style={{ color: '#fca5a5', fontSize: 11 }}>{error}</div>}
          <p style={{ ...hintStyle, margin: 0 }}>Free, no credits. MP3, M4A, WAV, OGG or AAC, up to 25 MB each. Your original video's sound is never changed.</p>
          <p data-testid="audio-credits" style={{ ...hintStyle, margin: 0, fontSize: 9 }}>
            Open-source audio: pitch-kept speed fitting uses SoundTouch (LGPL-2.1, replaceable), noise reduction uses RNNoise (BSD-3-Clause). <a href="/licenses/third-party-audio.txt" target="_blank" rel="noreferrer" style={{ color: C.cyan }}>Licences</a>
          </p>
        </div>
      )}
    </div>
  )
}

/** A waveform drawn on a strip as wide as the video, positioned and sized by the track's start, skip and length. */
function WaveStrip({ track, videoDurationSec, onDuration }: { track: AudioTrack; videoDurationSec: number; onDuration?: (sec: number) => void }) {
  const [wave, setWave] = useState<WaveformData | null>(null)
  useEffect(() => {
    let live = true
    void loadWaveform(track.url).then((w) => { if (live) { setWave(w); if (w?.durationSec) onDuration?.(w.durationSec) } })
    return () => { live = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the file changes, not for every parent render
  }, [track.url])
  const total = Math.max(0.1, videoDurationSec)
  const fileLeft = wave ? Math.max(0, wave.durationSec - track.trimStart) : 0
  const playSec = track.length !== undefined ? Math.min(track.length, fileLeft || track.length) : Math.min(fileLeft || total, total - track.start)
  const leftPct = (track.start / total) * 100
  const widthPct = Math.max(1, Math.min(100 - leftPct, (playSec / total) * 100))
  return (
    <div data-testid="audio-wave-strip" aria-hidden style={{ position: 'relative', height: 28, background: 'rgba(255,255,255,.04)', borderRadius: 6, overflow: 'hidden' }}>
      <div data-testid="audio-wave-bar" style={{ position: 'absolute', top: 0, bottom: 0, left: `${leftPct}%`, width: `${widthPct}%`, background: track.muted ? 'rgba(255,255,255,.08)' : C.cyanSoft, border: `1px solid ${C.cyan}`, borderRadius: 4, boxSizing: 'border-box', overflow: 'hidden' }}>
        {wave && (
          <svg viewBox={`0 0 ${wave.peaks.length} 2`} preserveAspectRatio="none" style={{ width: '100%', height: '100%' }}>
            {wave.peaks.map((p, i) => <rect key={i} x={i} y={1 - p} width={0.7} height={Math.max(0.04, p * 2)} fill={C.cyan} opacity={0.8} />)}
          </svg>
        )}
      </div>
    </div>
  )
}

/** Waveform of the video's own sound (decoded from the video file), drawn like the track strips. */
function VideoWave({ url, muted }: { url: string; muted: boolean }) {
  const [wave, setWave] = useState<WaveformData | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void loadWaveform(url).then((w) => { if (live) setWave(w) })
    return () => { live = false }
  }, [url])
  const peak = wave ? Math.max(...wave.peaks) : 0
  return (
    <div data-testid="audio-video-wave" data-wave-bars={wave?.peaks.length ?? 0} data-wave-peak={peak.toFixed(3)} data-wave-state={wave === undefined ? 'loading' : wave ? 'ready' : 'none'} aria-label="Waveform of the video's own sound" style={{ position: 'relative', height: 28, background: 'rgba(255,255,255,.04)', borderRadius: 6, overflow: 'hidden', opacity: muted ? 0.5 : 1 }}>
      {wave ? (
        <svg viewBox={`0 0 ${wave.peaks.length} 2`} preserveAspectRatio="none" style={{ width: '100%', height: '100%' }}>
          {wave.peaks.map((p, i) => <rect key={i} x={i} y={1 - p} width={0.7} height={Math.max(0.04, p * 2)} fill={C.cyan} opacity={0.8} />)}
        </svg>
      ) : <span style={{ ...hintStyle, margin: 0, fontSize: 9, padding: 6, display: 'block' }}>{wave === undefined ? 'Reading the video\'s sound…' : 'The video has no sound to draw.'}</span>}
    </div>
  )
}

/** Split, duplicate and crossfade controls of one track. */
function TrackEdits({ track, durationSec, onSplit, onDuplicate, onCrossfade, canCrossfade }: { track: AudioTrack; durationSec: number; onSplit: (atSec: number) => void; onDuplicate: () => void; onCrossfade: (sec: number) => void; canCrossfade: boolean }) {
  const [at, setAt] = useState<number>(Math.round((track.start + (track.length ?? Math.max(0.2, durationSec - track.start)) / 2) * 10) / 10)
  const [xf, setXf] = useState(1)
  const field = (id: string, label: string, v: number, onV: (n: number) => void, min: number, step: number) => (
    <label htmlFor={id} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 9, color: C.muted2 }}>
      {label}
      <input id={id} data-testid={id} type="number" min={min} step={step} value={v} onChange={(e) => { if (e.target.value.trim() !== '') onV(Number(e.target.value)) }} style={{ ...inputStyle, minHeight: 26, width: 70, padding: '0 6px', fontSize: 11 }} />
    </label>
  )
  const btn = (id: string, text: string, fn: () => void, off = false) => <button type="button" data-testid={id} disabled={off} onClick={fn} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10 }}>{text}</button>
  return (
    <div data-testid={`audio-edits-${track.id}`} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
      {field(`audio-split-at-${track.id}`, 'Split at (s of the video)', at, setAt, 0, 0.1)}
      {btn(`audio-split-${track.id}`, 'Split', () => onSplit(at))}
      {btn(`audio-duplicate-${track.id}`, 'Duplicate', onDuplicate)}
      {field(`audio-xfade-sec-${track.id}`, 'Crossfade (s)', xf, setXf, 0.1, 0.1)}
      {btn(`audio-crossfade-${track.id}`, 'Crossfade with the track before', () => onCrossfade(xf), !canCrossfade)}
    </div>
  )
}

/** The final soundtrack as one file: hear it, or save it as WAV / MP3 / M4A / FLAC at a chosen sample rate and channel count. */
function Soundtrack({ inputProps }: { inputProps?: PreviewInputProps }) {
  const { previewSettings } = useDemoPersonalize()
  const [format, setFormat] = useState<SoundtrackFormat>('wav')
  const [rate, setRate] = useState<number>(48000)
  const [channels, setChannels] = useState<1 | 2>(2)
  const [busy, setBusy] = useState<'hear' | 'save' | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [heard, setHeard] = useState<string | null>(null)
  const videoUrl = inputProps?.videoUrl && !inputProps.isImageSource ? inputProps.videoUrl : null
  const legacy = inputProps?.audioUrl ?? null
  const render = async (opts: { sampleRate: number; channels: 1 | 2 }) => renderSoundtrack({ ...previewSettings } as never, videoUrl, legacy, opts)
  const hear = async () => {
    setBusy('hear'); setInfo('Mixing the soundtrack…')
    try {
      const r = await render({ sampleRate: 48000, channels: 2 })
      const out = await encodeSoundtrack(r, 'wav')
      setHeard((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(out.blob) })
      setInfo(`Final soundtrack: ${r.durationSec.toFixed(1)} s, ${r.trackCount} source${r.trackCount === 1 ? '' : 's'}, the same levels, fades, ducking and limiter as the exported video.${r.notes.length ? ' ' + r.notes.join(' ') : ''}`)
    } catch (e) { setInfo(`Could not mix the soundtrack: ${(e as Error)?.message || 'unknown error'}.`) } finally { setBusy(null) }
  }
  const save = async () => {
    setBusy('save'); setInfo('Mixing and encoding…')
    try {
      const r = await render({ sampleRate: rate, channels })
      const out = await encodeSoundtrack(r, format)
      const a = document.createElement('a'); const url = URL.createObjectURL(out.blob)
      a.href = url; a.download = `soundtrack.${out.extension}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000)
      setInfo(`Saved soundtrack.${out.extension}: ${out.label}, ${r.durationSec.toFixed(1)} s, ${(out.blob.size / 1024).toFixed(0)} KB.`)
    } catch (e) { setInfo(`Could not save the soundtrack: ${(e as Error)?.message || 'unknown error'}.`) } finally { setBusy(null) }
  }
  const sel = (id: string, label: string, value: string | number, onV: (v: string) => void, opts: Array<[string | number, string]>) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 9, color: C.muted2 }}>
      {label}
      <select data-testid={id} aria-label={label} value={value} onChange={(e) => onV(e.target.value)} style={{ ...inputStyle, minHeight: 26, width: 'auto', fontSize: 11 }}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </label>
  )
  return (
    <div data-testid="audio-soundtrack" style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
      <div style={labelStyle}>Final soundtrack</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <button type="button" data-testid="soundtrack-hear" disabled={busy !== null} onClick={() => void hear()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, borderColor: C.cyan, color: C.cyan }}>{busy === 'hear' ? 'Mixing…' : 'Hear the final soundtrack'}</button>
        {sel('soundtrack-format', 'File type', format, (v) => setFormat(v as SoundtrackFormat), [['wav', 'WAV'], ['mp3', 'MP3'], ['m4a', 'M4A (AAC)'], ['flac', 'FLAC']])}
        {sel('soundtrack-rate', 'Sample rate', rate, (v) => setRate(Number(v)), SOUNDTRACK_RATES.map((r) => [r, `${r / 1000} kHz`]))}
        {sel('soundtrack-channels', 'Channels', channels, (v) => setChannels(Number(v) === 1 ? 1 : 2), [[2, 'Stereo'], [1, 'Mono']])}
        <button type="button" data-testid="soundtrack-download" disabled={busy !== null} onClick={() => void save()} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>{busy === 'save' ? 'Saving…' : 'Download the soundtrack'}</button>
      </div>
      {heard && <audio data-testid="soundtrack-audio" controls src={heard} style={{ width: '100%', height: 32 }} />}
      {info && <div data-testid="soundtrack-info" role="status" style={{ ...hintStyle, margin: 0, fontSize: 10 }}>{info}</div>}
    </div>
  )
}
