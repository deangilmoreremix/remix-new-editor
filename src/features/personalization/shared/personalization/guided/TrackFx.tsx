import { useEffect, useState } from 'react'
import type { AudioTrack } from '../preview/audioMix'
import { C, chipStyle, hintStyle, inputStyle, secondaryButtonStyle } from './tokens'

type Fx = Record<string, any>
const ENHANCE: Fx = { cleanVoice: true, highpassHz: 80, eq: { lowDb: -1, midDb: 0, highDb: 2 }, compressor: { thresholdDb: -24, ratio: 3, makeupDb: 3 }, deess: { maxReductionDb: 6, thresholdDb: -32, freqHz: 6500 } }

/**
 * Sound shaping for one track: high-pass and low-pass filters, a 3-band equalizer, a compressor, a de-esser, pan, silence removal, noise
 * removal that leaves music and effects alone, and centre / sides separation. "Apply" renders the result once into a new audio file
 * (lib/audio/trackFx.js) that replaces the track's file, so the preview and the exported video play the same sound. "Undo" goes back.
 */
export function TrackFx({ track, onChange }: { track: AudioTrack; onChange: (patch: Partial<AudioTrack>) => void }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [report, setReport] = useState<{ centreDb: number; sidesDb: number; correlation: number; quality: string; note: string } | null>(null)
  const [fx, setFx] = useState<Fx>((track.fx as Fx) ?? {})
  useEffect(() => { setFx((track.fx as Fx) ?? {}) }, [track.fx])
  const set = (patch: Fx) => setFx((f) => ({ ...f, ...patch }))
  const sub = (key: string, patch: Fx, on: Fx) => setFx((f) => ({ ...f, [key]: { ...(f[key] ?? on), ...patch } }))
  const applied = !!track.fxBaseUrl

  const run = async (draft: Fx) => {
    setBusy(true); setMsg('Shaping the sound…'); setReport(null)
    try {
      const { bakeTrackFx, normalizeFx, describeFx } = await import('../../../../../lib/audio/trackFx.js')
      const norm = normalizeFx(draft)
      if (!norm) { setMsg('Nothing is switched on yet. Pick at least one effect.'); return }
      const base = track.fxBaseUrl ?? track.url
      const out = await bakeTrackFx(base, norm)
      const patch: Partial<AudioTrack> = { url: URL.createObjectURL(out.blob), fxBaseUrl: base, fx: norm, fxNotes: [...describeFx(norm)], loudness: undefined }
      if (out.removedSec > 0) {
        // the file got shorter: the words, the skip point and the length move with it
        patch.trimStart = out.map(track.trimStart)
        if (track.length !== undefined) patch.length = Math.max(0.1, out.map(track.trimStart + track.length) - out.map(track.trimStart))
        if (track.speech) patch.speech = { ...track.speech, words: track.speech.words.map((w) => ({ ...w, startSec: out.map(w.startSec), endSec: Math.max(out.map(w.startSec), out.map(w.endSec)) })) }
      }
      onChange(patch)
      if (out.separation) setReport(out.separation)
      setMsg(`Done. ${out.notes.join(' ')}${track.speech && out.removedSec > 0 ? ' Captions made earlier were not moved.' : ''}`)
    } catch (e) {
      setMsg(`Could not shape this sound: ${(e as Error)?.message || 'the file could not be read'}.`)
    } finally { setBusy(false) }
  }
  const undo = () => {
    if (!track.fxBaseUrl) return
    onChange({ url: track.fxBaseUrl, fxBaseUrl: undefined, fx: undefined, fxNotes: undefined, loudness: undefined })
    setMsg('Back to the sound before shaping.'); setReport(null)
  }
  const n = (testid: string, label: string, value: number | undefined, min: number, max: number, step: number, onNum: (v: number) => void) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 9, color: C.muted2 }}>
      {label}
      <input data-testid={testid} aria-label={label} type="number" min={min} max={max} step={step} value={value ?? 0} onChange={(e) => { if (e.target.value.trim() !== '') onNum(Number(e.target.value)) }} style={{ ...inputStyle, minHeight: 26, padding: '0 6px', fontSize: 11 }} />
    </label>
  )
  const box = (testid: string, label: string, checked: boolean, on: (v: boolean) => void) => (
    <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center', fontSize: 10 }}>
      <input data-testid={testid} type="checkbox" checked={checked} onChange={(e) => on(e.target.checked)} /> {label}
    </label>
  )
  const eq = fx.eq ?? { lowDb: 0, midDb: 0, highDb: 0 }
  return (
    <div data-testid="track-fx" data-applied={applied} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button type="button" data-testid="fx-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, alignSelf: 'flex-start' }}>
        Sound shaping{applied ? ' · on' : ''}
      </button>
      {!open && applied && track.fxNotes?.length ? <div data-testid="fx-summary" style={{ ...hintStyle, margin: 0, fontSize: 9 }}>{track.fxNotes.join('; ')}</div> : null}
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, border: `1px solid ${C.border}`, borderRadius: 8, padding: 8 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" data-testid="fx-preset-enhance" disabled={busy} onClick={() => { setFx(ENHANCE); void run(ENHANCE) }} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, borderColor: C.cyan, color: C.cyan }}>Enhance speech</button>
            <span style={{ ...hintStyle, margin: 0, fontSize: 9 }}>Cleans noise, rolls off rumble, adds clarity, evens the level and softens harsh S sounds.</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
            {n('fx-highpass', 'High-pass (Hz, 0 off)', fx.highpassHz, 0, 400, 5, (v) => set({ highpassHz: v }))}
            {n('fx-lowpass', 'Low-pass (Hz, 20000 off)', fx.lowpassHz ?? 20000, 2000, 20000, 100, (v) => set({ lowpassHz: v }))}
            {n('fx-pan', 'Pan (-100 left, 100 right)', Math.round((fx.pan ?? 0) * 100), -100, 100, 5, (v) => set({ pan: v / 100 }))}
            <span />
            {n('fx-eq-low', 'Low (dB, below 150 Hz)', eq.lowDb, -12, 12, 0.5, (v) => set({ eq: { ...eq, lowDb: v } }))}
            {n('fx-eq-mid', 'Mid (dB, 1 kHz)', eq.midDb, -12, 12, 0.5, (v) => set({ eq: { ...eq, midDb: v } }))}
            {n('fx-eq-high', 'High (dB, above 6 kHz)', eq.highDb, -12, 12, 0.5, (v) => set({ eq: { ...eq, highDb: v } }))}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {box('fx-comp-on', 'Compressor', !!fx.compressor, (v) => setFx((f) => { const { compressor: _c, ...rest } = f; return v ? { ...rest, compressor: { thresholdDb: -24, ratio: 4, makeupDb: 0 } } : rest }))}
            {fx.compressor && (<>
              {n('fx-comp-threshold', 'Threshold (dB)', fx.compressor.thresholdDb, -60, 0, 1, (v) => sub('compressor', { thresholdDb: v }, {}))}
              {n('fx-comp-ratio', 'Ratio (:1)', fx.compressor.ratio, 1, 20, 0.5, (v) => sub('compressor', { ratio: v }, {}))}
              {n('fx-comp-makeup', 'Makeup (dB)', fx.compressor.makeupDb, 0, 18, 0.5, (v) => sub('compressor', { makeupDb: v }, {}))}
            </>)}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {box('fx-deess-on', 'De-esser (softens harsh S sounds)', !!fx.deess, (v) => setFx((f) => { const { deess: _d, ...rest } = f; return v ? { ...rest, deess: { maxReductionDb: 8, thresholdDb: -32, freqHz: 6500 } } : rest }))}
            {fx.deess && n('fx-deess-amount', 'Up to (dB)', fx.deess.maxReductionDb, 0, 20, 1, (v) => sub('deess', { maxReductionDb: v }, {}))}
            {fx.deess && n('fx-deess-threshold', 'Starts at (dB)', fx.deess.thresholdDb, -60, 0, 1, (v) => sub('deess', { thresholdDb: v }, {}))}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {box('fx-trim-on', 'Remove silences', !!fx.trimSilence, (v) => setFx((f) => { const { trimSilence: _t, ...rest } = f; return v ? { ...rest, trimSilence: { thresholdDb: -45, minSilenceSec: 0.4, keepSec: 0.12 } } : rest }))}
            {fx.trimSilence && (<>
              {n('fx-trim-threshold', 'Quieter than (dB)', fx.trimSilence.thresholdDb, -70, -20, 1, (v) => sub('trimSilence', { thresholdDb: v }, {}))}
              {n('fx-trim-min', 'Longer than (s)', fx.trimSilence.minSilenceSec, 0.15, 5, 0.05, (v) => sub('trimSilence', { minSilenceSec: v }, {}))}
              {n('fx-trim-keep', 'Keep around speech (s)', fx.trimSilence.keepSec, 0, 1, 0.01, (v) => sub('trimSilence', { keepSec: v }, {}))}
            </>)}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {box('fx-clean-voice', 'Clean the voice, leave music and effects untouched', !!fx.cleanVoice, (v) => set({ cleanVoice: v || undefined }))}
            <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center', fontSize: 10 }}>
              Separate
              <select data-testid="fx-isolate" aria-label="Separate the stereo mix" value={fx.isolate ?? ''} onChange={(e) => set({ isolate: e.target.value || undefined })} style={{ ...inputStyle, minHeight: 24, width: 'auto', fontSize: 10 }}>
                <option value="">Nothing</option>
                <option value="voice">Keep the voice (centre)</option>
                <option value="backing">Keep music and effects (sides)</option>
              </select>
            </label>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" data-testid="fx-apply" disabled={busy} onClick={() => void run(fx)} style={{ ...secondaryButtonStyle, minHeight: 26, fontSize: 10, borderColor: C.cyan, color: C.cyan }}>{busy ? 'Working…' : applied ? 'Apply again' : 'Apply'}</button>
            {applied && <button type="button" data-testid="fx-undo" onClick={undo} style={{ ...chipStyle(false), minHeight: 24, fontSize: 10 }}>Undo</button>}
            <span style={{ ...hintStyle, margin: 0, fontSize: 9 }}>On this device. The result replaces the file, so the preview and the export sound the same.</span>
          </div>
          {msg && <div data-testid="fx-status" role="status" style={{ ...hintStyle, margin: 0, fontSize: 10 }}>{msg}</div>}
          {report && (
            <div data-testid="fx-separation" data-quality={report.quality} style={{ ...hintStyle, margin: 0, fontSize: 10 }}>
              Separation quality: <b>{report.quality}</b>. Centre {report.centreDb} dB, sides {report.sidesDb} dB, left/right correlation {report.correlation}. {report.note}
            </div>
          )}
          {applied && track.fxNotes?.length ? <div data-testid="fx-notes" style={{ ...hintStyle, margin: 0, fontSize: 9 }}>Applied: {track.fxNotes.join('; ')}</div> : null}
        </div>
      )}
    </div>
  )
}
