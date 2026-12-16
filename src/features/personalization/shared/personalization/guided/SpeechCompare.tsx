import { useEffect, useRef, useState } from 'react'
import { C, chipStyle, hintStyle, secondaryButtonStyle } from './tokens'
import { mapTime, personalizedDuration, segmentClips, type Track } from '../localAI/audio/compareMap'
import type { CompareWindow } from '../localAI/audio/personalizeSoundtrack'

interface Props {
  /** The original audio (a video or audio file URL). */
  originalUrl: string
  /** The personalized audio (a WAV blob URL). */
  personalizedUrl: string
  windows: readonly CompareWindow[]
  /** Names for the replaced parts, same order as `windows`. */
  labels?: readonly string[]
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`

/**
 * Before/after speech comparison: switch between the original (A) and personalized (B) audio at the same place in the speech, scrub, and hear each
 * replaced part before and after. Switching maps the position onto the same words, because a longer name shifts everything after it.
 */
export function SpeechCompare({ originalUrl, personalizedUrl, windows, labels = [] }: Props): React.JSX.Element {
  const a = useRef<HTMLAudioElement>(null)
  const b = useRef<HTMLAudioElement>(null)
  const [active, setActive] = useState<Track>('original')
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [durations, setDurations] = useState({ original: 0, personalized: 0 })
  const [busy, setBusy] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const el = (t: Track) => (t === 'original' ? a.current : b.current)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const stopAll = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; a.current?.pause(); b.current?.pause(); setPlaying(false); setBusy(null) }

  const switchTo = (next: Track) => {
    if (next === active) return
    const from = el(active), to = el(next)
    if (!from || !to) return
    const t = mapTime(from.currentTime, windows, active)
    const wasPlaying = playing
    from.pause()
    to.currentTime = Math.max(0, t)
    setActive(next); setTime(to.currentTime)
    if (wasPlaying) void to.play().catch(() => undefined)
  }

  const toggle = () => {
    const e = el(active); if (!e) return
    if (playing) { e.pause(); setPlaying(false) } else { void e.play().then(() => setPlaying(true)).catch(() => setPlaying(false)) }
  }

  const seek = (t: number) => { const e = el(active); if (e) { e.currentTime = t; setTime(t) } }

  const playClip = (track: Track, [s, e]: [number, number]) => new Promise<void>((resolve) => {
    const m = el(track); if (!m) return resolve()
    m.currentTime = s; setActive(track); setTime(s)
    void m.play().catch(() => undefined)
    timer.current = setTimeout(() => { m.pause(); resolve() }, Math.max(0, (e - s) * 1000))
  })

  /** One replaced part: the original wording, then the new one. */
  const compareSegment = async (i: number) => {
    stopAll()
    const w = windows[i]; if (!w) return
    const c = segmentClips(w)
    setBusy(labels[i] ?? w.variable); setPlaying(true)
    await playClip('original', c.original)
    await new Promise<void>((r) => { timer.current = setTimeout(r, 250) })
    await playClip('personalized', c.personalized)
    setPlaying(false); setBusy(null)
  }

  // lengths come from each track's metadata; until it loads, B's length is derived from A's only when A's is known
  const dur = durations[active] || (durations.original ? (active === 'original' ? durations.original : personalizedDuration(durations.original, windows)) : 0)
  const scrubMax = Math.max(0.1, dur || (windows[windows.length - 1]?.personalizedEnd ?? 0) + 5)
  const drift = windows.length ? windows[windows.length - 1].personalizedEnd - windows[windows.length - 1].originalEnd : 0

  return (
    <div data-testid="speech-compare" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <audio ref={a} data-testid="compare-original" src={originalUrl} preload="auto" onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setDurations((p) => ({ ...p, original: d })) }} onTimeUpdate={(e) => active === 'original' && setTime(e.currentTarget.currentTime)} onEnded={() => setPlaying(false)} />
      <audio ref={b} data-testid="compare-personalized" src={personalizedUrl} preload="auto" onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setDurations((p) => ({ ...p, personalized: d })) }} onTimeUpdate={(e) => active === 'personalized' && setTime(e.currentTarget.currentTime)} onEnded={() => setPlaying(false)} />
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" data-testid="compare-play" onClick={toggle} disabled={busy !== null} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 11, padding: '0 10px', borderColor: C.cyan, color: C.cyan }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" data-testid="compare-a" aria-pressed={active === 'original'} onClick={() => switchTo('original')} style={{ ...chipStyle(active === 'original'), minHeight: 26, fontSize: 11 }}>A · Original</button>
        <button type="button" data-testid="compare-b" aria-pressed={active === 'personalized'} onClick={() => switchTo('personalized')} style={{ ...chipStyle(active === 'personalized'), minHeight: 26, fontSize: 11 }}>B · Personalized</button>
        <span data-testid="compare-time" style={{ ...hintStyle, minWidth: 80 }}>{fmt(time)} / {fmt(dur)}</span>
      </div>
      <input data-testid="compare-scrub" type="range" aria-label="Position" min={0} max={scrubMax} step={0.05} value={Math.min(time, scrubMax)} onChange={(e) => seek(Number(e.target.value))} style={{ width: '100%', accentColor: C.cyan }} />
      {windows.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={hintStyle}>Hear a replaced part, before then after:</span>
          {windows.map((w, i) => (
            <button key={i} type="button" data-testid="compare-segment" disabled={busy !== null} onClick={() => void compareSegment(i)} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, padding: '0 8px' }}>{labels[i] ?? w.variable}</button>
          ))}
          {busy && <button type="button" data-testid="compare-stop" onClick={stopAll} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, padding: '0 8px' }}>Stop</button>}
        </div>
      )}
      {busy && <div role="status" data-testid="compare-status" style={hintStyle}>Playing “{busy}”: original, then personalized.</div>}
      {Math.abs(drift) > 0.02 && <div data-testid="compare-drift" style={{ ...hintStyle, color: '#fcd34d' }}>B is {Math.abs(drift).toFixed(2)} s {drift > 0 ? 'longer' : 'shorter'} than A, so later speech sits {drift > 0 ? 'later' : 'earlier'}. Switching keeps you on the same words.</div>}
    </div>
  )
}
