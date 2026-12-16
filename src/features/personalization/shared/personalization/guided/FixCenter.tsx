'use client'

import { Component, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, CircleHelp, Wand2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { useAssetReport } from '../intelligence/assetReportStore'
import { useVideoAnalysis } from '../intelligence/analysisStore'
import { audioFix, duplicateIdsToHide, emptyProductAssignment, groupIssues, restorePatch } from '../intelligence/fixPlan'
import { planFocusTrack } from '../intelligence/subjectTrack'
import { trackFromStored } from '../intelligence/trackQuality'
import { useTracking } from '../intelligence/trackStore'
import type { PreviewLayer, PreviewInputProps } from '../preview/types'
import { C, badgeStyle, hintStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { useLayoutQuality, type LayoutQualityState } from './useLayoutQuality'

type RowId = 'placement' | 'readability' | 'cropping' | 'audio' | 'assets'
interface Row { id: RowId; label: string; /** Number of things this fix would change; null when the data to decide is missing. */ pending: number | null; detail: string }

const small = { ...secondaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 12px' } as const

/**
 * One place for the safe, reversible fixes: Placement, Readability, Cropping, Audio and Assets, plus "Review all".
 * Each fix only changes what is safe to change: locked layers, hand-placed layers and pictures you chose are never touched,
 * a check that has not been run says so instead of claiming everything is fine, and one Undo puts everything back.
 */
export function FixCenter({ inputProps, quality }: { inputProps: PreviewInputProps; quality: LayoutQualityState }): React.JSX.Element {
  const ctx = useDemoPersonalize()
  const { previewSettings: s, updatePreviewLayer, updatePreviewComposition, discoveredAssets = [], setDiscoveredAssets } = ctx
  const url = inputProps?.videoUrl && !inputProps.isImageSource ? inputProps.videoUrl : null
  const stored = useTracking(url)
  const track = useMemo(() => trackFromStored(stored), [stored])
  const analysis = useVideoAnalysis(url)
  const report = useAssetReport()
  const [note, setNote] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [undo, setUndo] = useState<{ layers: PreviewLayer[]; focus: { videoFocus?: { x: number; y: number }; videoFocusTrack?: unknown; videoFocusSrc?: { w: number; h: number } }; volume: number | undefined; hidden: string[] } | null>(null)
  const settingsRef = useRef(s); settingsRef.current = s

  const issues = quality?.report?.issues ?? []
  const g = groupIssues(issues)
  const placementTodo = g.placement.filter((i) => (i.source ? quality.canFixIssue?.(i) : i.fixable && i.layerId))
  const readTodo = g.readability.filter((i) => quality.canFixIssue?.(i))
  const narrow = track ? Math.max(s.width / track.src.w, s.height / track.src.h) * track.src.w - s.width > 1 || Math.max(s.width / track.src.w, s.height / track.src.h) * track.src.h - s.height > 1 : false
  const cropTodo = track && narrow && !s.videoFocusTrack?.length ? 1 : 0
  const audio = audioFix(analysis?.audio, s.videoVolume ?? 1)
  const dupes = duplicateIdsToHide(report).filter((id) => discoveredAssets.some((a) => a.id === id && !a.rejected))
  const assign = emptyProductAssignment(report, s)

  const rows: Row[] = [
    { id: 'placement', label: 'Fix placement', pending: placementTodo.length, detail: placementTodo.length ? `${placementTodo.length} overlay${placementTodo.length === 1 ? '' : 's'} sit where they cover the subject, text or the frame edge.` : g.placement.length ? `${g.placement.length} placement note${g.placement.length === 1 ? '' : 's'} need you: the layer is locked or placed by hand, or there is no room to move it.` : 'No placement problems found.' },
    { id: 'readability', label: 'Fix readability', pending: readTodo.length, detail: readTodo.length ? `${readTodo.length} text issue${readTodo.length === 1 ? '' : 's'} (contrast, on-screen time or length) can be fixed.` : g.readability.length ? `${g.readability.length} readability note${g.readability.length === 1 ? '' : 's'} have no safe automatic fix.` : 'Text looks readable.' },
    { id: 'cropping', label: 'Fix cropping', pending: track ? cropTodo : null, detail: !track ? 'Not checked: follow the subject first (Step 2 or the “Follow the subject” panel).' : !narrow ? 'This video shape shows the whole picture, so nothing is cropped.' : s.videoFocusTrack?.length ? 'The crop already follows the subject.' : 'The crop is centred. It can follow the subject instead.' },
    { id: 'audio', label: 'Fix audio', pending: analysis?.audio ? (audio ? 1 : 0) : null, detail: !analysis?.audio ? 'Not checked: run “Check my video” in Step 2.' : audio ? 'The sound clips (distorts) at its loudest. The volume can be lowered to stop that.' : analysis.audio.silent ? 'No sound was found.' : 'No clipping found.' },
    { id: 'assets', label: 'Optimize assets', pending: report ? dupes.length + (assign ? 1 : 0) : null, detail: !report ? 'Not checked: run “Optimize discovered assets” in Step 1.' : dupes.length || assign ? `${dupes.length} near-duplicate${dupes.length === 1 ? '' : 's'} to hide${assign ? ' and the best product picture can go on the empty product slot' : ''}.` : 'Nothing to tidy.' },
  ]

  const snapshot = () => ({ layers: settingsRef.current.layers.map((l) => ({ ...l })), focus: { videoFocus: settingsRef.current.videoFocus, videoFocusTrack: settingsRef.current.videoFocusTrack, videoFocusSrc: settingsRef.current.videoFocusSrc }, volume: settingsRef.current.videoVolume, hidden: [] as string[] })

  const run = (ids: RowId[]): string[] => {
    const done: string[] = []
    const snap = undo ?? snapshot()
    const touched = new Set<string>()
    for (const id of ids) {
      if (id === 'placement') {
        for (const i of placementTodo.filter((x) => x.source)) if (i.layerId && !touched.has(i.layerId) && quality.applyIssueFix?.(i)) touched.add(i.layerId)
        for (const i of placementTodo.filter((x) => !x.source)) if (i.layerId && !touched.has(i.layerId)) { quality.applyRecommended?.(i.layerId); touched.add(i.layerId) }
        if (touched.size) done.push(`moved ${touched.size} overlay${touched.size === 1 ? '' : 's'} clear`)
      }
      if (id === 'readability') {
        let n = 0
        for (const i of readTodo) if (quality.applyIssueFix?.(i)) n++
        if (n) done.push(`fixed ${n} readability issue${n === 1 ? '' : 's'}`)
      }
      if (id === 'cropping' && track && cropTodo) {
        const c = settingsRef.current
        updatePreviewComposition({ videoFocusTrack: planFocusTrack(track, { w: c.width, h: c.height }, c.fps, c.durationInFrames, stored?.smoothing ?? 0.5), videoFocusSrc: { w: track.src.w, h: track.src.h } })
        done.push('made the crop follow the subject')
      }
      if (id === 'audio' && audio) { updatePreviewComposition({ videoVolume: audio.volume }); done.push(audio.why.replace(/\.$/, '').toLowerCase()) }
      if (id === 'assets') {
        if (dupes.length) { setDiscoveredAssets(discoveredAssets.map((a) => (dupes.includes(a.id) ? { ...a, rejected: true } : a))); snap.hidden.push(...dupes); done.push(`hid ${dupes.length} duplicate${dupes.length === 1 ? '' : 's'}`) }
        if (assign) { updatePreviewLayer(assign.layerId, { imageUrl: assign.url, visible: true }); done.push('put the best product picture in the video') }
      }
    }
    if (done.length) setUndo(snap)
    return done
  }

  const runOne = (id: RowId) => {
    const done = run([id])
    setNote(done.length ? `Done: ${done.join(', ')}. Undo puts it back.` : 'Nothing could be changed safely here.')
  }
  const runAll = () => {
    const done = run(['assets', 'cropping', 'placement', 'readability', 'audio'])
    setNote(done.length ? `Done: ${done.join('; ')}. Anything locked, placed by hand or chosen by you was left alone. Undo puts it back.` : 'Nothing needed fixing, or nothing could be changed safely.')
  }
  const doUndo = () => {
    if (!undo) return
    const cur = settingsRef.current
    for (const b of undo.layers) { const now = cur.layers.find((l) => l.id === b.id); if (now) { const p = restorePatch(b, now); if (Object.keys(p).length) updatePreviewLayer(b.id, p) } }
    updatePreviewComposition({ videoFocus: undo.focus.videoFocus, videoFocusTrack: undo.focus.videoFocusTrack as never, videoFocusSrc: undo.focus.videoFocusSrc, videoVolume: undo.volume })
    if (undo.hidden.length) setDiscoveredAssets(discoveredAssets.map((a) => (undo.hidden.includes(a.id) ? { ...a, rejected: false } : a)))
    setUndo(null); setNote('Everything is back as it was.')
  }

  const notChecked = rows.filter((r) => r.pending === null).length
  const todo = rows.reduce((n, r) => n + (r.pending ?? 0), 0)
  return (
    <div data-testid="fix-center" style={{ ...panelStyle, marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <Wand2 size={14} color={C.cyan} />
        <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>One-click fixes</h3>
        <span data-testid="fix-summary" style={badgeStyle(todo ? 'cyan' : 'green')}>{todo ? `${todo} to fix` : 'Nothing to fix'}{notChecked ? ` · ${notChecked} not checked` : ''}</span>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {rows.map((r) => (
          <li key={r.id} data-testid="fix-row" data-fix={r.id} data-pending={r.pending ?? 'unchecked'} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: C.text }}>
            {r.pending === null ? <CircleHelp size={14} color={C.muted} /> : r.pending > 0 ? <AlertTriangle size={14} color="#fcd34d" /> : <CheckCircle2 size={14} color={C.green} />}
            <span style={{ flex: 1 }}><strong>{r.label}</strong><span style={{ color: C.muted }}> — {r.detail}</span></span>
            <button type="button" data-testid={`fix-${r.id}`} disabled={!r.pending} onClick={() => runOne(r.id)} style={{ ...small, minHeight: 26, fontSize: 10, opacity: r.pending ? 1 : 0.45 }}>Fix</button>
          </li>
        ))}
      </ul>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <button type="button" data-testid="fix-all" disabled={!todo} onClick={runAll} style={{ ...small, borderColor: C.cyan, color: C.cyan, opacity: todo ? 1 : 0.45 }}>Fix all safe issues</button>
        <button type="button" data-testid="review-all" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={small}>{open ? 'Hide review' : 'Review all'}</button>
        {undo && <button type="button" data-testid="fix-undo" onClick={doUndo} style={small}>Undo</button>}
      </div>
      {open && (
        <div data-testid="review-list" style={{ marginTop: 8, display: 'grid', gap: 4 }}>
          {issues.length === 0 && <p style={{ ...hintStyle, margin: 0 }}>The layout check found no issues.</p>}
          {issues.map((i, n) => (
            <div key={`${i.code}-${i.layerId ?? 'x'}-${n}`} data-testid="review-issue" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: C.text }}>
              <span style={badgeStyle(i.severity === 'review' ? 'muted' : 'cyan')}>{i.severity}</span>
              <span style={{ flex: 1 }}>{i.message}</span>
              {(i.layerId || i.tStart != null) && <button type="button" onClick={() => quality.show(i.layerId, i.tStart)} style={{ ...small, minHeight: 24, fontSize: 10 }}>Show</button>}
            </div>
          ))}
          {notChecked > 0 && <p style={{ ...hintStyle, margin: 0 }}>{notChecked} check{notChecked === 1 ? ' has' : 's have'} not been run, so “no problems” is not claimed for {notChecked === 1 ? 'it' : 'them'}.</p>}
        </div>
      )}
      {note && <p data-testid="fix-note" style={{ ...hintStyle, margin: '8px 0 0', color: C.text }}>{note}</p>}
    </div>
  )
}

/** For places that do not already run the layout check (Advanced Editing): computes it, then shows the fixes. */
function FixCenterWithQuality({ inputProps }: { inputProps: PreviewInputProps }): React.JSX.Element {
  const quality = useLayoutQuality(inputProps)
  return <FixCenter inputProps={inputProps} quality={quality} />
}

/** A fix panel that cannot run must never take the editor down with it: it simply is not shown. */
class FixBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { /* nothing to report: the rest of the editor is unaffected */ }
  render() { return this.state.failed ? null : this.props.children }
}

export function FixCenterAuto({ inputProps }: { inputProps: PreviewInputProps }): React.JSX.Element {
  return <FixBoundary><FixCenterWithQuality inputProps={inputProps} /></FixBoundary>
}
