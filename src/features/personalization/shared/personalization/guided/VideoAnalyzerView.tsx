'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Mic } from 'lucide-react'
import { isModelCached, modelInfo, recordWhisperConsent, type ModelKey } from '../localAI/engine'
import { correctScene, describeSceneManually, mergeSceneInto, scenesNeedingThumb, splitSceneAt, withThumb, type StoredAnalysis } from '../localAI/analysis/analysisRecord'
import { analyzeVideoSource, missingStages, type PipelineProgress, type Stages } from '../localAI/analysis/analysisPipeline'
import { analysisStore, type AnalysisStore } from '../localAI/analysis/indexCache'
import { speechSilenceSegments } from '../localAI/analysis/readers'
import { narrationForScenes, type SceneNarration, type VerifiedFacts } from '../localAI/analysis/sceneScript'
import { publishVideoIndex, retireVideoIndex } from '../localAI/analysis/videoIndexBridge'
import { matchScenesToText, type SceneMatch } from '../localAI/analysis/sceneMatch'
import { sourceKeyOf } from '../localAI/analysis/sourceKey'
import { readFrame } from '../localAI/analysis/structureClient'
import { indexFromTemplate, type TemplateMetadata } from '../localAI/analysis/templateMetadata'
import type { SceneInfo, VideoContentIndex } from '../localAI/analysis/videoContentIndex'
import { C, hintStyle, inputStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle, softPanelStyle } from './tokens'

const small = { ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px' } as const
const h3 = { margin: '0 0 6px', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text } as const
const isAbort = (e: unknown) => (e as { name?: string })?.name === 'AbortError'
const MAX_BYTES = 400 * 1024 * 1024

/** Tesseract engine (about 3.9 MB) plus English text data (about 3 MB), from the jsDelivr CDN. */
const OCR_SIZE_MB = 7
const OCR_FLAG = 'smartvideo-ocr-data-downloaded'
const STAGE_LABEL = { scenes: 'Scenes', text: 'On-screen text', speech: 'Speech', describe: 'Descriptions', visual: 'Recognition' } as const
const KINDS: SceneInfo['kind'][] = ['title', 'speaking', 'product', 'text', 'b-roll', 'unknown']

const clock = (s: number) => { const t = Math.round(s * 10); return `${Math.floor(t / 600)}:${(Math.floor(t / 10) % 60).toString().padStart(2, '0')}.${t % 10}` }
const sizeText = (mb: number) => `${mb < 10 ? mb : Math.round(mb)} MB`
const confidenceLabel = (c: number) => (c >= 0.75 ? 'High' : c >= 0.45 ? 'Medium' : 'Low')
const confidenceColor = (c: number) => (c >= 0.75 ? C.green : c >= 0.45 ? '#fcd34d' : C.danger)

interface Sizes { whisper: number; clip: number; florence: number; detr: number }
const FALLBACK_SIZES: Sizes = { whisper: 40, clip: 90, florence: 240, detr: 45 }

export interface VideoAnalyzerViewProps {
  /** The video to analyse (a blob: or same-origin URL). */
  url: string | null
  /** A short name used only to label the stored analysis. */
  name?: string
  facts: VerifiedFacts
  /** For a structured template: its own scenes are used and no frame is read. */
  template?: TemplateMetadata | null
  speak: (text: string) => void
  speakStatus?: string | null
  store?: AnalysisStore
  /** Test hook: replace the pipeline readers. */
  deps?: Parameters<typeof analyzeVideoSource>[1]['deps']
}

interface Job { phase: 'idle' | 'confirm' | 'running' | 'error'; stage?: PipelineProgress['stage']; progress: number; message: string; error: string | null }

/** "Analyze video": scenes, thumbnails, on-screen text, original speech and optional descriptions, cached per video, with per-scene narration scripts. */
export function VideoAnalyzerView({ url, name, facts, template, speak, speakStatus, store: storeProp, deps }: VideoAnalyzerViewProps): React.JSX.Element | null {
  const store = useMemo(() => storeProp ?? analysisStore(), [storeProp])
  const [stages, setStages] = useState<Stages>({ ocr: false, speech: false, describe: false, visual: false })
  const [sizes, setSizes] = useState<Sizes>(FALLBACK_SIZES)
  const [rec, setRec] = useState<StoredAnalysis | null>(null)
  const [templateIndex, setTemplateIndex] = useState<VideoContentIndex | null>(null)
  const [reused, setReused] = useState(false)
  const [job, setJob] = useState<Job>({ phase: 'idle', progress: 0, message: '', error: null })
  const [need, setNeed] = useState<Array<{ key: string; label: string; mb: number }>>([])
  const [scripts, setScripts] = useState<Record<string, string>>({})
  const [splitAt, setSplitAt] = useState<Record<number, string>>({})
  const [describing, setDescribing] = useState<Record<number, string>>({})
  const [note, setNote] = useState<string | null>(null)
  const [matchText, setMatchText] = useState('')
  const [matches, setMatches] = useState<{ text: string; rows: SceneMatch[] } | null>(null)
  const [matching, setMatching] = useState<'idle' | 'confirm' | 'running'>('idle')
  const [matchError, setMatchError] = useState<string | null>(null)
  const [fixText, setFixText] = useState<Record<number, string>>({})
  const file = useRef<Blob | null>(null)
  const ac = useRef<AbortController | null>(null)
  const alive = useRef(true)
  const forceNext = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false; ac.current?.abort() } }, [])
  useEffect(() => { void (async () => {
    const [w, c, f, d] = await Promise.all((['whisper', 'clip', 'florence', 'detr'] as ModelKey[]).map((k) => modelInfo(k).then((m) => m.sizeMB).catch(() => 0)))
    if (alive.current) setSizes({ whisper: w || FALLBACK_SIZES.whisper, clip: c || FALLBACK_SIZES.clip, florence: f || FALLBACK_SIZES.florence, detr: d || FALLBACK_SIZES.detr })
  })() }, [])

  // Look for an analysis made earlier in this browser, so reopening the modal (or another recipient) never repeats the work.
  useEffect(() => {
    setRec(null); setReused(false); setNote(null); setMatches(null); file.current = null
    if (!url || template) return
    const c = new AbortController()
    void (async () => {
      try {
        const blob = await (await fetch(url, { signal: c.signal })).blob()
        if (blob.size > MAX_BYTES || c.signal.aborted) return
        file.current = blob
        const found = await store.get(await sourceKeyOf(blob))
        if (found && alive.current && !c.signal.aborted) { setRec(found); setReused(true) }
      } catch { /* not readable here: the Analyze button reports it */ }
    })()
    return () => c.abort()
  }, [url, template, store])

  const index: VideoContentIndex | null = template ? templateIndex : rec?.index ?? null
  const narration = useMemo(() => (index ? narrationForScenes(index, facts) : []), [index, facts])
  useEffect(() => { publishVideoIndex(index); return () => retireVideoIndex() }, [index])
  const scriptKey = (n: SceneNarration) => `${index?.sourceKey}:${n.sceneIndex}:${n.startSec.toFixed(2)}`
  const textFor = (n: SceneNarration) => scripts[scriptKey(n)] ?? n.text

  const persist = useCallback(async (next: StoredAnalysis) => { setRec(next); await store.put(next) }, [store])

  const startRun = useCallback(async (s: Stages, force = false) => {
    if (!url) return
    const ctl = new AbortController(); ac.current?.abort(); ac.current = ctl
    setNote(null); setJob({ phase: 'running', progress: 0, message: 'Starting…', error: null })
    try {
      if (!file.current) {
        const res = await fetch(url, { signal: ctl.signal })
        const blob = await res.blob()
        if (blob.size > MAX_BYTES) throw new Error(`This video is larger than ${Math.round(MAX_BYTES / 1048576)} MB, which is too much to analyse in the browser.`)
        file.current = blob
      }
      const out = await analyzeVideoSource(file.current, {
        name, stages: s, store, signal: ctl.signal, force, deps,
        onProgress: (p) => { if (alive.current && ac.current === ctl) setJob({ phase: 'running', stage: p.stage, progress: p.progress, message: p.message ?? '', error: null }) },
      })
      if (!alive.current || ctl.signal.aborted) return
      if (s.ocr) try { localStorage.setItem(OCR_FLAG, '1') } catch { /* private mode */ }
      setRec(out.record); setReused(out.reused); setJob({ phase: 'idle', progress: 0, message: '', error: null })
      if (store.lastError?.()) setNote('This browser would not keep the analysis, so it will be repeated next time.')
    } catch (e) {
      if (!alive.current || ac.current !== ctl) return
      if ((e as Error)?.message === 'Model download declined') { setJob({ phase: 'error', progress: 0, message: '', error: 'The speech model was not downloaded, so the speech was not transcribed. The scenes and any text already read were kept.' }); const kept = await store.get(rec?.sourceKey ?? ''); if (kept) setRec(kept); return }
      if (isAbort(e) || ctl.signal.aborted) { setJob({ phase: 'idle', progress: 0, message: '', error: null }); const kept = await store.get(rec?.sourceKey ?? ''); if (kept) setRec(kept); return }
      setJob({ phase: 'error', progress: 0, message: '', error: e instanceof Error && e.message ? e.message : 'The video could not be analysed on this device.' })
    }
  }, [url, name, store, deps, rec?.sourceKey])

  const analyze = async (fresh = false) => {
    if (template) { setTemplateIndex(indexFromTemplate(template)); return }
    forceNext.current = fresh
    // which of the chosen readers still have to be downloaded? Ask first, with the size.
    const missing = missingStages(fresh ? null : rec, stages)
    const downloads: Array<{ key: string; label: string; mb: number }> = []
    if (missing.includes('ocr') && !localStorage.getItem(OCR_FLAG)) downloads.push({ key: 'ocr', label: 'Text reader (Tesseract engine and English data)', mb: OCR_SIZE_MB })
    if (missing.includes('speech') && !(await isModelCached('whisper'))) downloads.push({ key: 'whisper', label: 'Speech recogniser (Whisper tiny)', mb: sizes.whisper })
    if (missing.includes('describe') && stages.describe && !(await isModelCached(stages.describe))) downloads.push({ key: stages.describe, label: stages.describe === 'clip' ? 'Scene labels (CLIP)' : 'Scene captions (Florence-2)', mb: stages.describe === 'clip' ? sizes.clip : sizes.florence })
    if (missing.includes('visual')) {
      if (!(await isModelCached('clip'))) downloads.push({ key: 'clip-visual', label: 'Product, service and activity labels (CLIP)', mb: sizes.clip })
      if (!(await isModelCached('detr'))) downloads.push({ key: 'detr', label: 'Object detector (DETR)', mb: sizes.detr })
    }
    if (downloads.length) { setNeed(downloads); setJob({ phase: 'confirm', progress: 0, message: '', error: null }); return }
    await startRun(stages, fresh)
  }
  const cancel = () => { ac.current?.abort(); setJob({ phase: 'idle', progress: 0, message: '', error: null }) }

  const editScene = async (fn: (r: StoredAnalysis) => StoredAnalysis, thumbs = false) => {
    if (!rec) return
    let next = fn(rec)
    if (next === rec) return
    if (thumbs && file.current) {
      for (const s of scenesNeedingThumb(next)) {
        try { next = withThumb(next, s.keyFrameSec, (await readFrame(file.current, s.keyFrameSec)).thumb) } catch { /* the scene simply has no picture */ }
      }
    }
    await persist(next)
  }

  if (!url && !template) return null
  const runMatch = async (confirmed = false) => {
    if (!rec || !file.current || !matchText.trim()) return
    setMatchError(null)
    if (!confirmed && !(await isModelCached('clip'))) { setMatching('confirm'); return }
    setMatching('running')
    try {
      const keyframes = []
      for (const sh of rec.raw.shots) keyframes.push({ atSec: sh.keyFrameSec, blob: (await readFrame(file.current, sh.keyFrameSec)).keyframe })
      const rows = await matchScenesToText(matchText, rec.raw.shots, keyframes)
      if (alive.current) setMatches({ text: matchText.trim(), rows })
    } catch (e) { if (alive.current) setMatchError(e instanceof Error && e.message ? e.message : 'The pictures could not be compared on this device.') }
    if (alive.current) setMatching('idle')
  }
  const segments = rec && rec.raw.words ? speechSilenceSegments(rec.raw.words, rec.raw.silences, rec.durationSec) : rec?.hasAudio ? speechSilenceSegments(null, rec.raw.silences, rec.durationSec) : []
  const busy = job.phase === 'running'
  const download = () => {
    if (!index) return
    const clean = { ...index, scenes: index.scenes.map(({ thumbnailUrl: _t, ...s }) => s) }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' }))
    a.download = 'video-analysis.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div data-testid="video-analyzer" style={{ ...panelStyle, marginTop: 12 }}>
      <h3 style={h3}>Analyze video</h3>
      {template ? (
        <p style={{ ...hintStyle, margin: '0 0 8px' }}>This is a structured template, so its own timing and text are used as the scenes. No frames are analysed and nothing is downloaded.</p>
      ) : (
        <p style={{ ...hintStyle, margin: '0 0 8px' }}>Finds the scenes, their lengths and pictures, and (if you choose) the text on screen and what is said, on this device. The video is not uploaded. It is analysed once and remembered in this browser, so every other recipient or language reuses it.</p>
      )}
      {!template && (
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: '0 0 8px', display: 'grid', gap: 4 }}>
          <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked disabled /> Scenes, lengths and pictures (free, no download)</label>
          <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" data-testid="va-ocr" checked={stages.ocr} onChange={(e) => setStages((s) => ({ ...s, ocr: e.target.checked }))} /> Read the text on screen (downloads about {OCR_SIZE_MB} MB once)</label>
          <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" data-testid="va-speech" checked={stages.speech} onChange={(e) => setStages((s) => ({ ...s, speech: e.target.checked }))} /> Transcribe what is said and find speech and silence (downloads about {sizeText(sizes.whisper)} once)</label>
          <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" data-testid="va-visual" checked={!!stages.visual} onChange={(e) => setStages((s) => ({ ...s, visual: e.target.checked }))} /> Recognise objects, product types, service settings and activities (downloads about {sizeText(sizes.clip + sizes.detr)} once)</label>
          <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center' }}>Describe each scene
            <select data-testid="va-describe" aria-label="Describe each scene" value={stages.describe || ''} onChange={(e) => setStages((s) => ({ ...s, describe: (e.target.value || false) as Stages['describe'] }))} style={{ ...inputStyle, width: 'auto', minHeight: 26, fontSize: 11 }}>
              <option value="">No (default)</option>
              <option value="clip">Simple labels with CLIP (about {sizeText(sizes.clip)} once)</option>
              <option value="florence">Short captions with Florence-2 (about {sizeText(sizes.florence)} once)</option>
            </select>
          </label>
        </fieldset>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-testid="va-analyze" disabled={busy || job.phase === 'confirm' || (!template && !!rec && missingStages(rec, stages).length === 0)} onClick={() => void analyze()} style={{ ...primaryButtonStyle, minHeight: 34, fontSize: 12 }}>{template ? 'Use the template’s scenes' : rec ? (missingStages(rec, stages).length ? 'Add the chosen readers' : 'Analysis is up to date') : 'Analyze video'}</button>
        {rec && !template && <button type="button" data-testid="va-reanalyze" disabled={busy} onClick={() => void analyze(true)} style={small} title="Read the video again from scratch (manual edits are lost)">Analyze again</button>}
        {rec && <button type="button" data-testid="va-forget" disabled={busy} onClick={() => void store.delete(rec.sourceKey).then(() => { setRec(null); setReused(false) })} style={small} title="Remove the remembered analysis of this video from this browser">Forget this analysis</button>}
        {index && <button type="button" data-testid="va-download" onClick={download} style={small}>Download analysis (JSON)</button>}
      </div>
      {job.phase === 'confirm' && (
        <div data-testid="va-consent" role="alertdialog" aria-label="Confirm download" style={{ ...softPanelStyle, marginTop: 8, display: 'grid', gap: 8 }}>
          <p style={{ ...hintStyle, margin: 0, color: C.text }}>
            To read this video these tools are downloaded <strong>once</strong> to this browser and then kept. They run on this device; the video is not sent anywhere:
          </p>
          <ul style={{ margin: 0, paddingLeft: 16, ...hintStyle }}>{need.map((n) => <li key={n.key} data-testid="va-consent-item">{n.label}: about {sizeText(n.mb)}</li>)}</ul>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" data-testid="va-consent-yes" onClick={() => { if (need.some((n) => n.key === 'whisper')) recordWhisperConsent(); void startRun(stages, forceNext.current) }} style={{ ...primaryButtonStyle, minHeight: 30, fontSize: 11 }}>Download about {sizeText(need.reduce((a, n) => a + n.mb, 0))} and analyze</button>
            <button type="button" data-testid="va-consent-no" onClick={() => { setJob({ phase: 'idle', progress: 0, message: '', error: null }); setStages((s) => ({ ...s, ocr: need.some((n) => n.key === 'ocr') ? false : s.ocr, speech: need.some((n) => n.key === 'whisper') ? false : s.speech, describe: need.some((n) => n.key === 'clip' || n.key === 'florence') ? false : s.describe, visual: need.some((n) => n.key === 'detr' || n.key === 'clip-visual') ? false : s.visual })) }} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Skip those, scenes only</button>
          </div>
        </div>
      )}
      {busy && (
        <div role="status" data-testid="va-progress" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Loader2 size={13} className="animate-spin" color={C.cyan} />
          <span style={{ fontSize: 11, color: C.text }}>{job.stage ? `${STAGE_LABEL[job.stage]}: ` : ''}{job.message || 'Working…'} {Math.round(job.progress * 100)}%</span>
          <button type="button" data-testid="va-cancel" onClick={cancel} style={{ ...small, minHeight: 26, fontSize: 10 }}>Cancel</button>
        </div>
      )}
      {job.phase === 'error' && <div data-testid="va-error" role="alert" style={{ marginTop: 8, fontSize: 11, color: C.danger }}>{job.error}</div>}
      {note && <p data-testid="va-note" style={{ ...hintStyle, margin: '8px 0 0', color: C.text }}>{note}</p>}

      {index && (
        <div data-testid="va-result" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
          <div data-testid="va-summary" style={{ fontSize: 12, color: C.text }}>
            {index.width && index.height ? `${index.width}×${index.height}, ` : ''}{index.durationSec.toFixed(1)}s · {index.scenes.length} scene{index.scenes.length === 1 ? '' : 's'} · {index.hasAudio ? 'has sound' : 'no sound'}
            {reused && !template ? ' · reused from this browser’s saved analysis' : ''}{rec?.raw.engine && !reused ? ` · ${rec.raw.framesSampled} frames read ${rec.raw.engine === 'webcodecs-worker' ? 'in a Web Worker' : 'on the main thread (this browser has no WebCodecs)'}` : ''}
          </div>
          <div style={hintStyle}>Made from: {index.sources.join(', ')}.{!template && rec && !rec.raw.ocr ? ' On-screen text was not read.' : ''}{!template && rec && !rec.raw.words ? ' Speech was not transcribed.' : ''}</div>
          <div data-testid="va-strip" aria-label="Scenes along the video" style={{ display: 'flex', height: 10, borderRadius: 4, overflow: 'hidden', border: `1px solid ${C.border}` }}>
            {index.scenes.map((s) => <div key={s.index} title={`Scene ${s.index + 1}: ${clock(s.startSec)}–${clock(s.endSec)}`} style={{ flex: s.endSec - s.startSec, background: s.index % 2 ? C.cyanBorder : C.cyanSoft, borderRight: `1px solid ${C.bg}` }} />)}
          </div>
          {segments.length > 0 && (
            <div>
              <div data-testid="va-segments" aria-label="Speech and silence" style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', border: `1px solid ${C.border}` }}>
                {segments.map((g, i) => <div key={i} title={`${g.kind === 'sound' ? 'Sound without speech' : g.kind === 'speech' ? 'Speech' : 'Silence'} ${clock(g.startSec)}–${clock(g.endSec)}`} style={{ flex: g.endSec - g.startSec, background: g.kind === 'speech' ? C.green : g.kind === 'silence' ? '#27272a' : '#52525b' }} />)}
              </div>
              <div style={hintStyle}>Green is speech{rec?.raw.words ? '' : ' (not transcribed, so only silence is marked)'}, dark is silence, grey is other sound.</div>
            </div>
          )}
          {!template && rec && (
            <div data-testid="va-match" style={{ ...softPanelStyle, display: 'grid', gap: 6, padding: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.text }}>Which scene fits a line?</div>
              <div style={hintStyle}>Type a line of your script. The pictures of the scenes are compared with it on this device (CLIP, about {sizeText(sizes.clip)} once) and ranked. It compares pictures only: a high score means the scene looks like the line, not that the line is true.</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input data-testid="va-match-text" aria-label="A line of your script" value={matchText} maxLength={200} placeholder="For example: a person lifting weights in a gym" onChange={(e) => setMatchText(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 180, minHeight: 28, fontSize: 11 }} />
                <button type="button" data-testid="va-match-run" disabled={matching !== 'idle' || !matchText.trim() || !file.current} onClick={() => void runMatch()} style={small}>Find the best scene</button>
              </div>
              {matching === 'confirm' && (
                <div data-testid="va-match-consent" role="alertdialog" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 11, color: C.text }}>
                  The picture model (CLIP, about {sizeText(sizes.clip)}) is downloaded once and runs on this device.
                  <button type="button" data-testid="va-match-yes" onClick={() => void runMatch(true)} style={small}>Download and compare</button>
                  <button type="button" onClick={() => setMatching('idle')} style={small}>Not now</button>
                </div>
              )}
              {matching === 'running' && <div role="status" data-testid="va-match-progress" style={hintStyle}>Comparing the scene pictures…</div>}
              {matchError && <div data-testid="va-match-error" role="alert" style={{ fontSize: 11, color: C.danger }}>{matchError}</div>}
              {matches && !template && (() => {
                const best = matches.rows.find((r) => r.rank === 1)
                return <div data-testid="va-match-result" style={{ fontSize: 11, color: C.text }}>
                  “{matches.text}”: {best && best.band !== 'weak' ? `best fit is scene ${best.sceneIndex + 1} (${best.band}, ${Math.round(best.relevance * 100)}%).` : 'no scene looks like this line, so none is recommended.'}
                </div>
              })()}
            </div>
          )}
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {index.scenes.map((s, i) => (
              <SceneCard key={`${s.index}-${s.startSec}`} scene={s} narration={narration[i]} text={textFor(narration[i])} editable={!template}
                onText={(t) => setScripts((m) => ({ ...m, [scriptKey(narration[i])]: t }))}
                onAddLine={(line) => setScripts((m) => ({ ...m, [scriptKey(narration[i])]: `${textFor(narration[i])} ${line}`.trim() }))}
                splitValue={splitAt[s.index] ?? ((s.startSec + s.endSec) / 2).toFixed(1)} onSplitValue={(v) => setSplitAt((m) => ({ ...m, [s.index]: v }))}
                onSplit={() => void editScene((r) => splitSceneAt(r, Number(splitAt[s.index] ?? (s.startSec + s.endSec) / 2)), true)}
                onMerge={() => void editScene((r) => mergeSceneInto(r, s.index))}
                describeValue={describing[s.index] ?? ''} onDescribeValue={(v) => setDescribing((m) => ({ ...m, [s.index]: v }))}
                onDescribe={() => void editScene((r) => describeSceneManually(r, s.index, describing[s.index] ?? ''))}
                match={matches?.rows.find((r) => r.sceneIndex === s.index)}
                fixValue={fixText[s.index] ?? s.onScreenText.map((t) => t.text).join('\n')} onFixValue={(v) => setFixText((m) => ({ ...m, [s.index]: v }))}
                onKind={(k) => void editScene((r) => correctScene(r, s.index, { kind: k }))}
                onFixText={() => void editScene((r) => correctScene(r, s.index, { texts: (fixText[s.index] ?? '').split('\n') }))}
                onRemoveTag={(g, l) => void editScene((r) => correctScene(r, s.index, { removeTag: `${g}:${l}` }))}
                onUndoFix={() => { setFixText((m) => { const { [s.index]: _x, ...rest } = m; return rest }); void editScene((r) => correctScene(r, s.index, { kind: null, texts: null, restoreTags: true })) }}
                onSpeak={() => speak(textFor(narration[i]).trim())} />
            ))}
          </ol>
          {speakStatus && <div data-testid="va-speak-status" role="status" style={{ ...hintStyle, color: C.text }}>{speakStatus}</div>}
        </div>
      )}
    </div>
  )
}

interface SceneCardProps {
  scene: SceneInfo; narration: SceneNarration; text: string; editable: boolean
  onText: (t: string) => void; onAddLine: (l: string) => void
  splitValue: string; onSplitValue: (v: string) => void; onSplit: () => void; onMerge: () => void
  describeValue: string; onDescribeValue: (v: string) => void; onDescribe: () => void; onSpeak: () => void
  match?: SceneMatch
  fixValue: string; onFixValue: (v: string) => void; onKind: (k: SceneInfo['kind']) => void; onFixText: () => void
  onRemoveTag: (group: string, label: string) => void; onUndoFix: () => void
}

function SceneCard({ scene: s, narration: n, text, editable, onText, onAddLine, splitValue, onSplitValue, onSplit, onMerge, describeValue, onDescribeValue, onDescribe, onSpeak, match, fixValue, onFixValue, onKind, onFixText, onRemoveTag, onUndoFix }: SceneCardProps): React.JSX.Element {
  const words = text.split(/\s+/).filter(Boolean).length
  const over = words > n.wordBudget
  return (
    <li data-testid="va-scene" data-scene={s.index} style={{ ...softPanelStyle, display: 'grid', gap: 6, padding: 10 }}>
      <div style={{ display: 'flex', gap: 10 }}>
        {s.thumbnailUrl ? <img src={s.thumbnailUrl} alt={`Scene ${s.index + 1}`} width={96} style={{ borderRadius: 6, height: 'auto', alignSelf: 'flex-start' }} /> : <div aria-hidden style={{ width: 96, height: 54, borderRadius: 6, background: '#18181b', flex: 'none' }} />}
        <div style={{ display: 'grid', gap: 3, fontSize: 12, color: C.text, minWidth: 0 }}>
          <div><strong>Scene {s.index + 1}</strong> · {clock(s.startSec)}–{clock(s.endSec)} · {(s.endSec - s.startSec).toFixed(1)}s · {s.kind}{s.silent ? ' · silent' : ''}{s.manual ? ' · edited by you' : ''}{s.corrected ? ' · corrected by you' : ''}</div>
          <div data-testid="va-confidence" title="How sure the picture change at the start of this scene is. A low value means the cut may be wrong: split or merge it." style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
            <span style={{ display: 'inline-block', width: 60, height: 6, borderRadius: 3, background: '#27272a', overflow: 'hidden' }}><span style={{ display: 'block', width: `${Math.round(s.confidence * 100)}%`, height: '100%', background: confidenceColor(s.confidence) }} /></span>
            Cut confidence: {confidenceLabel(s.confidence)} ({Math.round(s.confidence * 100)}%)
          </div>
          {s.onScreenText.map((t, k) => <div key={k} style={{ fontSize: 11 }}>On screen: “{t.text}” <span style={{ color: C.muted }}>({t.kind}{t.manual ? ', typed by you' : `, read at ${Math.round(t.confidence * 100)}%`})</span></div>)}
          {s.visual && <Recognised scene={s} editable={editable} onRemove={onRemoveTag} />}
          {match && <div data-testid="va-fit" data-rank={match.rank} data-band={match.band} style={{ fontSize: 11, color: match.rank === 1 && match.band !== 'weak' ? C.green : C.text }}>Fit with your line: {match.band} ({Math.round(match.relevance * 100)}%, similarity {match.cosine.toFixed(2)}), rank {match.rank}{match.rank === 1 && match.band !== 'weak' ? ' · best fit' : ''}</div>}
          {s.speech.text && <div style={{ fontSize: 11 }}>Says: “{s.speech.text.slice(0, 160)}”</div>}
          {s.description && <div style={{ fontSize: 11 }}>{s.descriptionSource === 'manual' ? 'Your description' : `Automatic suggestion (${s.descriptionSource})`}: {s.description}{s.labels.length ? ` — ${s.labels.map((l) => `${l.label} ${Math.round(l.score * 100)}%`).join(', ')}` : ''}</div>}
        </div>
      </div>
      <div data-testid="va-recommendation" style={{ ...hintStyle, margin: 0, color: C.text }}>Narration: {n.recommendation.reason}</div>
      <textarea data-testid="va-script" aria-label={`Script for scene ${s.index + 1}`} value={text} rows={2} onChange={(e) => onText(e.target.value)} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', resize: 'vertical' }} />
      <div style={{ ...hintStyle, margin: 0, color: over ? '#fcd34d' : undefined }} data-testid="va-basis">{n.basis} {words} word{words === 1 ? '' : 's'}; about {n.wordBudget} fit this scene{over ? ' — it will run long, so shorten it or the voice will be sped up.' : '.'}</div>
      {n.needsConfirmation.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ ...hintStyle, margin: 0, color: '#fcd34d' }}>Read from the picture but not added, check they are true and current:</span>
          {n.needsConfirmation.map((l) => <button key={l} type="button" data-testid="va-add-held" onClick={() => onAddLine(l)} style={small}>Add “{l}”</button>)}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-testid="va-speak" disabled={!text.trim()} onClick={onSpeak} style={{ ...small, display: 'inline-flex', alignItems: 'center', gap: 5 }}><Mic size={12} /> Send to Smart Speech</button>
        {editable && <>
          <input aria-label={`Split scene ${s.index + 1} at (seconds)`} data-testid="va-split-at" type="number" step="0.1" min={s.startSec} max={s.endSec} value={splitValue} onChange={(e) => onSplitValue(e.target.value)} style={{ ...inputStyle, width: 70, minHeight: 28, fontSize: 11 }} />
          <button type="button" data-testid="va-split" onClick={onSplit} style={small}>Split at this second</button>
          <button type="button" data-testid="va-merge" disabled={s.index === 0} onClick={onMerge} style={small}>Merge with previous</button>
          <input aria-label={`Describe scene ${s.index + 1}`} data-testid="va-describe-input" value={describeValue} placeholder="Describe this scene" maxLength={300} onChange={(e) => onDescribeValue(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 140, minHeight: 28, fontSize: 11 }} />
          <button type="button" data-testid="va-describe-save" onClick={onDescribe} style={small}>Save description</button>
        </>}
      </div>
      {editable && (
        <details data-testid="va-correct" style={{ fontSize: 11, color: C.text }}>
          <summary style={{ cursor: 'pointer' }}>Correct this scene (type and on-screen text)</summary>
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            <label style={{ ...hintStyle, margin: 0, display: 'flex', gap: 6, alignItems: 'center' }}>Scene type
              <select data-testid="va-kind" aria-label={`Type of scene ${s.index + 1}`} value={s.kind} onChange={(e) => onKind(e.target.value as SceneInfo['kind'])} style={{ ...inputStyle, width: 'auto', minHeight: 26, fontSize: 11 }}>
                {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <label style={{ ...hintStyle, margin: 0, display: 'grid', gap: 3 }}>Text on screen (one line per row; replaces what was read)
              <textarea data-testid="va-fix-text" aria-label={`On-screen text of scene ${s.index + 1}`} rows={2} value={fixValue} onChange={(e) => onFixValue(e.target.value)} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', fontSize: 11 }} />
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" data-testid="va-fix-save" onClick={onFixText} style={small}>Save the corrected text</button>
              <button type="button" data-testid="va-fix-undo" disabled={!s.corrected} onClick={onUndoFix} style={small}>Undo my corrections</button>
            </div>
          </div>
        </details>
      )}
    </li>
  )
}

const GROUPS = [['objects', 'object', 'Objects'], ['products', 'product', 'Product types'], ['services', 'service', 'Service settings'], ['activities', 'activity', 'Activities']] as const

/** Recognised items of one scene, each with its score and model; a wrong one can be removed. Only what looks reliable is listed. */
function Recognised({ scene: s, editable, onRemove }: { scene: SceneInfo; editable: boolean; onRemove: (group: string, label: string) => void }): React.JSX.Element {
  const any = GROUPS.some(([k]) => s.visual![k].length)
  return (
    <div data-testid="va-visual-tags" style={{ display: 'grid', gap: 2, fontSize: 11 }}>
      {!any && <div style={{ color: C.muted }}>Nothing was recognised with enough certainty in this scene.</div>}
      {GROUPS.map(([k, g, label]) => s.visual![k].length > 0 && (
        <div key={k} data-testid={`va-${g}`}>{label} (suggestion): {s.visual![k].map((t) => (
          <span key={t.label} data-tag={t.label} style={{ display: 'inline-flex', gap: 3, alignItems: 'center', marginRight: 8 }}>
            {t.label}{t.count ? ` ×${t.count}` : ''} <span style={{ color: C.muted }}>{Math.round(t.score * 100)}% {t.source === 'detr' ? 'DETR' : 'CLIP'}</span>
            {editable && <button type="button" aria-label={`Remove ${t.label}`} data-testid="va-tag-remove" onClick={() => onRemove(g, t.label)} style={{ ...small, minHeight: 18, padding: '0 5px', fontSize: 10 }}>✕</button>}
          </span>
        ))}</div>
      ))}
    </div>
  )
}
