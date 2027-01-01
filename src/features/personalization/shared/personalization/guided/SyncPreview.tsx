import { useMemo, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import type { AudioTrack } from '../preview/audioMix'
import { buildTrackTimingPlan, publishTrackPlan } from '../localAI/speech/trackTimingPlan'
import { applyPauses, estimateOffset, planPauses, retime, shiftWords } from '../localAI/alignment/timingAdjust'
import { matchSemantic } from '../localAI/alignment/sceneMatch'
import { currentSceneBounds, sceneLabel } from '../localAI/analysis/videoIndexBridge'
import { buildTtsTiming, transcribeAudioUrl } from '../../../../../lib/editor/agent/speechTiming.js'
import { decodeToMono, encodeWav16 } from '../../../../../lib/audio/pcm.js'
import { C, chipStyle, hintStyle, inputStyle, secondaryButtonStyle } from './tokens'

const sec = (n: number) => `${n.toFixed(2)} s`
/** What a picture layer is called: its own words, else the words in its file name ("whitening-visit.jpg" -> "whitening visit"). */
const pictureName = (l: { text?: string; imageUrl?: string; kind: string }): string => {
  if (l.text?.trim()) return l.text.trim()
  const file = (l.imageUrl ?? '').split(/[?#]/)[0].split('/').pop() ?? ''
  try { return decodeURIComponent(file).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[-_+.]+/g, ' ').replace(/\b[0-9a-f]{8,}\b/gi, ' ').trim() } catch { return '' }
}
const TIMING_MB = 80

/**
 * Synchronization preview of one voiceover: where each word, caption and on-screen item falls on the video's time line, what may be out of
 * step (in words, with a fix), and the controls that adjust the timing (approve it, measure and correct an offset, add natural pauses).
 * It reads the same plan the preview and the export read (localAI/speech/trackTimingPlan.ts); nothing here draws anything of its own.
 */
export function SyncPreview({ track, onChange }: { track: AudioTrack; onChange: (patch: Partial<AudioTrack>) => void }): React.JSX.Element | null {
  const { previewSettings, updatePreviewLayer, clientForm } = useDemoPersonalize()
  const formBusiness = String((clientForm as { businessName?: string } | undefined)?.businessName ?? '').trim()
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shift, setShift] = useState('0.4')
  const [measuredOffset, setMeasured] = useState<number | null>(null)
  const info = track.speech
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30
  const videoSec = previewSettings.durationInFrames / fps
  const layers = previewSettings.layers ?? []
  const textOf = (kind: string) => layers.find((l) => l.kind === kind && l.visible)?.text
  // the same business name Add uses (the layer's own text, else the one typed in the form), so the preview and Add read one plan
  const brand = useMemo(() => ({ businessName: textOf('businessName') || formBusiness || undefined, headline: textOf('headline'), offer: textOf('offer'), cta: textOf('cta') }), [layers, formBusiness]) // eslint-disable-line react-hooks/exhaustive-deps
  // the scenes of the analysed video (Analyze video), when there are some: each sentence and phrase is put in the scene it is heard in
  const scenes = currentSceneBounds()
  const tp = useMemo(() => (info ? buildTrackTimingPlan({ info, layers, brand, startSec: track.start, fps, videoSec, trackId: track.id, ...(scenes.length ? { scenes } : {}) }) : null), [info, layers, brand, track.start, track.id, fps, videoSec, scenes.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const pictures = useMemo(() => layers.filter((l) => l.visible && l.imageUrl && (l.kind === 'productImage' || l.kind === 'serviceImage')).map((l) => ({ id: l.id, text: pictureName(l) })).filter((c) => c.text), [layers])
  const pictureRows = useMemo(() => (tp && pictures.length ? tp.sentences.map((st) => ({ st, res: matchSemantic(st.text, pictures) })) : []), [tp, pictures])
  if (!info || !tp) return null
  publishTrackPlan(tp, 'sync-preview')
  const win = { a: track.start + (info.words[0]?.startSec ?? 0), b: track.start + (info.words[info.words.length - 1]?.endSec ?? 0) }
  const pct = (t: number) => `${Math.max(0, Math.min(100, (t / Math.max(0.1, videoSec)) * 100))}%`
  const setWords = (words: typeof info.words, extra: Partial<typeof info> = {}) => onChange({ speech: { ...info, ...extra, words } })

  const approve = () => { onChange({ speech: { ...info, ...(info.approved ? { approved: undefined } : { approved: true }) } }); setNote(info.approved ? 'Approval removed. A new measurement can replace this timing.' : 'Timing approved. A new measurement of this audio will not replace it.') }
  const manualShift = () => {
    const d = Number(shift)
    const next = Number.isFinite(d) ? shiftWords(info.words, d) : null
    if (!next) { setNote('Nothing to move: enter a shift of at least 0.03 s.'); return }
    setWords(next, { approved: undefined }); setNote(`Moved every word ${d > 0 ? 'later' : 'earlier'} by ${Math.abs(d).toFixed(2)} s. Captions and on-screen items were not moved: use "Make captions from the speech".`)
  }
  const measure = async () => {
    setBusy(true); setNote('Listening to the audio…')
    try {
      if (!globalThis.confirm?.(`To measure how far the timing is from the audio, the speech recogniser Whisper base (about ${TIMING_MB} MB) is downloaded once to this browser. The audio stays on this device. Download it?`)) { setNote('Nothing was measured: the recogniser was not downloaded.'); return }
      const res = await transcribeAudioUrl(track.url, { language: (info.language || 'en').split('-')[0], confirmDownload: async () => true })
      if (!res?.words?.length) { setNote('The recogniser heard no words, so no offset could be measured.'); return }
      const est = estimateOffset(info.words, res.words)
      if (!est) { setNote('Too few words matched the recogniser (fewer than 3), so no offset could be measured.'); return }
      const el = document.querySelector(`[data-testid="sync-preview"][data-track-id="${track.id}"]`)
      el?.setAttribute('data-measured-offset', String(est.offsetSec))
      setNote(Math.abs(est.offsetSec) < 0.03
        ? `Measured on ${est.matched} of ${est.total} words: the timing is within ${Math.abs(est.offsetSec).toFixed(2)} s of the audio (largest difference ${est.residualSec.toFixed(2)} s). Nothing to correct.`
        : `Measured on ${est.matched} of ${est.total} words: the words are ${Math.abs(est.offsetSec).toFixed(2)} s ${est.offsetSec > 0 ? 'earlier' : 'later'} than the audio (largest difference after that ${est.residualSec.toFixed(2)} s).`)
      setMeasured(est.offsetSec)
    } catch (e) { setNote(`Could not measure: ${(e as Error)?.message || 'the audio could not be read'}.`) } finally { setBusy(false) }
  }
  // Measures the words again with the recogniser. Timing the person approved (or moved by hand) is NOT replaced by it (retime), which the note says.
  const remeasure = async () => {
    setBusy(true); setNote('Measuring the words again…')
    try {
      if (!globalThis.confirm?.(`To measure the words again, the speech recogniser Whisper base (about ${TIMING_MB} MB) is downloaded once to this browser. The audio stays on this device. Download it?`)) { setNote('Nothing was measured: the recogniser was not downloaded.'); return }
      const timing = await buildTtsTiming({ url: track.url, script: info.script, language: info.language, confirmDownload: async () => true })
      if (!timing?.words?.length || !timing.verified) { setNote('The timing could not be measured (the recogniser did not load or heard nothing). The timing stays as it is.'); return }
      const decision = retime(info, { source: timing.source, verified: true, confidence: timing.confidence, words: timing.words }, { audioChanged: false })
      if (decision.kept) { setNote(decision.note); return }
      onChange({ speech: decision.info })
      setNote(`Measured again (${timing.source}, confidence ${Number(timing.confidence).toFixed(2)}): the words now follow the new measurement. Use "Make captions from the speech" to move the captions with them.`)
    } catch (e) { setNote(`Could not measure: ${(e as Error)?.message || 'the audio could not be read'}.`) } finally { setBusy(false) }
  }
  const correct = () => {
    const next = measuredOffset === null ? null : shiftWords(info.words, measuredOffset)
    if (!next) return
    setWords(next); setNote(`Corrected: every word moved ${measuredOffset! > 0 ? 'later' : 'earlier'} by ${Math.abs(measuredOffset!).toFixed(2)} s. Use "Make captions from the speech" to move the captions with them.`); setMeasured(null)
  }
  const pauses = async () => {
    setBusy(true); setNote('Adding pauses…')
    try {
      const { samples, sampleRate } = await decodeToMono(track.url, 24000)
      // the silence that is really in the audio decides how much is added (a recogniser's word ends run into the next word)
      const plan = planPauses(info, {}, { samples, sampleRate })
      if (!plan.length) { setNote('Every sentence already ends with a long enough pause. Nothing was added.'); return }
      const out = applyPauses(samples, sampleRate, info.words, plan)
      const url = URL.createObjectURL(encodeWav16(out.samples, sampleRate))
      onChange({ url, fileDuration: undefined, loudness: undefined, ...(track.length !== undefined ? { length: track.length + out.addedSec } : {}), speech: { ...info, words: out.words, approved: undefined } })
      setNote(`Added ${out.addedSec.toFixed(2)} s of silence in ${plan.length} place${plan.length === 1 ? '' : 's'} (${plan.filter((p) => p.kind === 'sentence').length} sentence ends, ${plan.filter((p) => p.kind === 'clause').length} commas). The words moved with the audio; the voiceover is that much longer.`)
    } catch (e) { setNote(`Could not add pauses: ${(e as Error)?.message || 'the audio could not be read'}.`) } finally { setBusy(false) }
  }

  const sev = (s: string) => (s === 'error' ? C.danger : s === 'warning' ? '#f59e0b' : C.muted2)
  return (
    <div data-testid="sync-preview" data-track-id={track.id} data-audio-url={track.url} data-verified={String(info.verified)} data-approved={String(!!info.approved)} data-source={info.source} data-warnings={tp.warnings.map((w) => w.code).join(',')} data-captions={tp.captions.length} data-cues={tp.visual.cues.length}
      style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.text, flex: 1 }}>Synchronization</span>
        <span data-testid="sync-summary" style={{ fontSize: 10, color: C.muted2 }}>{info.verified ? `${info.source}, confidence ${info.confidence.toFixed(2)}` : 'estimated'}{info.approved ? ' · approved' : ''}</span>
      </div>
      <div data-testid="sync-strip" aria-label="Time line of the speech, captions and on-screen items" style={{ position: 'relative', height: 44, background: C.field, borderRadius: 6, overflow: 'hidden' }}>
        <div data-testid="sync-voice" style={{ position: 'absolute', left: pct(win.a), width: `calc(${pct(win.b)} - ${pct(win.a)})`, top: 4, height: 8, background: C.cyan, opacity: 0.5, borderRadius: 3 }} title={`Voiceover ${sec(win.a)} to ${sec(win.b)}`} />
        {info.words.map((w, i) => <i key={i} data-testid="sync-word" data-low={String((w.confidence ?? 1) < 0.5 && !w.edited)} title={`${w.word} ${sec(track.start + w.startSec)}`} style={{ position: 'absolute', left: pct(track.start + w.startSec), top: 14, width: 2, height: 8, background: (w.confidence ?? 1) < 0.5 && !w.edited ? '#f59e0b' : C.muted2 }} />)}
        {tp.captions.map((c) => <b key={c.id} data-testid="sync-caption" title={`${c.text} ${sec(c.start)}-${sec(c.end)}`} style={{ position: 'absolute', left: pct(c.start), width: `calc(${pct(c.end)} - ${pct(c.start)})`, top: 24, height: 6, background: C.green, opacity: 0.6, borderRadius: 2 }} />)}
        {tp.visual.cues.map((c) => <u key={c.layerId} data-testid={`sync-cue-${c.layerId}`} title={`${c.trigger} appears at ${sec(c.startSec)}`} style={{ position: 'absolute', left: pct(c.startSec), top: 32, width: 3, height: 10, background: C.cyan, textDecoration: 'none' }} />)}
      </div>
      <ul data-testid="sync-cues" style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 10, color: C.muted2 }}>
        {tp.visual.cues.map((c) => <li key={c.layerId} data-testid="sync-cue-row">{c.trigger} appears at {sec(c.startSec)} (the words “{c.phrase}” are spoken, {c.source} timing)</li>)}
        {tp.phrases.filter((p) => p.found).map((p) => <li key={p.id} data-testid="sync-phrase-row">“{p.phrase}” is spoken at {sec(track.start + p.startSec!)}{p.sceneId ? ` in ${sceneLabel(p.sceneId)}` : ''}, sentence {(p.sentenceIndex ?? 0) + 1}</li>)}
      </ul>
      {scenes.length > 0 && tp.sentences.length > 0 && (
        <ul data-testid="sync-sentences" style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 10, color: C.muted2 }}>
          {tp.sentences.map((st) => (
            <li key={st.index} data-testid="sync-sentence-row" data-sentence={st.index} data-scene={st.sceneId ?? ''} data-straddles={String(st.straddles)}>
              Sentence {st.index + 1} (“{st.text.length > 48 ? `${st.text.slice(0, 48)}…` : st.text}”, {sec(track.start + st.startSec)} to {sec(track.start + st.endSec)}) is heard in {st.sceneId ? sceneLabel(st.sceneId) : 'no scene'}
              {st.straddles ? `; it runs across ${st.overlaps.filter((o) => o.sec >= 0.15).map((o) => sceneLabel(o.sceneId)).join(' and ')}${st.crossesLocked ? ' and crosses a locked scene boundary' : ''}` : ''}.
            </li>
          ))}
        </ul>
      )}
      {pictureRows.length > 0 && (
        <ul data-testid="sync-pictures" style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 10, color: C.muted2, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {pictureRows.map(({ st, res }) => {
            const hit = res.best ? pictures.find((p) => p.id === res.best!.id) : undefined
            return (
              <li key={st.index} data-testid="sync-picture-row" data-sentence={st.index} data-picture={res.best?.id ?? ''} data-score={res.best ? res.best.score.toFixed(2) : ''}>
                Sentence {st.index + 1} (“{st.text.length > 48 ? `${st.text.slice(0, 48)}…` : st.text}”, {sec(track.start + st.startSec)}): {hit ? `the picture “${hit.text}” fits (match ${res.best!.score.toFixed(2)}). ` : `${res.reason ?? 'no picture fits.'} `}
                {hit && <button type="button" data-testid="sync-picture-apply" onClick={() => { updatePreviewLayer(hit.id, { startFrame: Math.round((track.start + st.startSec) * fps) }); setNote(`The picture “${hit.text}” now appears at ${sec(track.start + st.startSec)}, when sentence ${st.index + 1} starts.`) }} style={{ ...secondaryButtonStyle, minHeight: 20, fontSize: 10, padding: '0 6px' }}>Show it when this is said</button>}
              </li>
            )
          })}
        </ul>
      )}
      <ul data-testid="sync-warnings" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {tp.warnings.length === 0 && <li data-testid="sync-ok" style={{ fontSize: 10, color: C.green }}>Nothing found that is out of step.</li>}
        {tp.warnings.map((w) => <li key={w.code + (w.atSec ?? '')} data-testid={`sync-warning-${w.code}`} data-severity={w.severity} style={{ fontSize: 10, color: sev(w.severity) }}>{w.message} <span style={{ color: C.muted2 }}>{w.fix}</span></li>)}
      </ul>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-testid="sync-approve" aria-pressed={!!info.approved} onClick={approve} disabled={!info.verified} style={{ ...chipStyle(!!info.approved), minHeight: 24, fontSize: 10 }}>{info.approved ? 'Approved' : 'Approve timing'}</button>
        <button type="button" data-testid="sync-measure" disabled={busy} onClick={() => void measure()} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10 }}>Measure offset (downloads Whisper, {TIMING_MB} MB)</button>
        <button type="button" data-testid="sync-remeasure" disabled={busy || !info.verified} onClick={() => void remeasure()} title="Measure every word again. Approved timing, or words you moved by hand, are kept." style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10 }}>Measure words again</button>
        {measuredOffset !== null && Math.abs(measuredOffset) >= 0.03 && <button type="button" data-testid="sync-correct" onClick={correct} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, borderColor: C.cyan, color: C.cyan }}>Correct by {measuredOffset > 0 ? '+' : ''}{measuredOffset.toFixed(2)} s</button>}
        <button type="button" data-testid="sync-pauses" disabled={busy} onClick={() => void pauses()} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10 }}>Add natural pauses</button>
        <label style={{ ...hintStyle, margin: 0, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10 }}>Move all words by
          <input data-testid="sync-shift" type="number" step={0.05} value={shift} onChange={(e) => setShift(e.target.value)} aria-label="Move all words by seconds" style={{ ...inputStyle, minHeight: 24, width: 60, padding: '0 6px', fontSize: 11 }} /> s
        </label>
        <button type="button" data-testid="sync-shift-apply" onClick={manualShift} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10 }}>Move</button>
      </div>
      {note && <div data-testid="sync-note" role="status" style={{ ...hintStyle, margin: 0, fontSize: 10 }}>{note}</div>}
    </div>
  )
}
