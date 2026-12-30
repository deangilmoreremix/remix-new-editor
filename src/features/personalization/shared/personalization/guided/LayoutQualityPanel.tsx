'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Eye, HelpCircle, Loader2, Wand2 } from 'lucide-react'
import { Tip } from './editor/Tip'
import { LocalAINotice } from './LocalAINotice'
import { C, badgeStyle, hintStyle, panelStyle, secondaryButtonStyle } from './tokens'
import type { LayoutQualityState, ManualDesignMove } from './useLayoutQuality'
import { describeMove } from '../preview/placement/designCollisionFix'
import { issueHelp, scoreBand, type QualityIssue, type QualityStatus } from '../preview/placement'
import { describeLayerChanges } from './layoutChangeReview'
import type { PreviewLayer } from '../preview/types'

const STATUS: Record<QualityStatus, { label: string; tone: 'green' | 'cyan' | 'muted'; color: string; text: string }> = {
  ready: { label: 'Ready', tone: 'green', color: C.green, text: 'Every check that could run passed.' },
  'needs-adjustment': { label: 'Needs adjustment', tone: 'cyan', color: '#fcd34d', text: 'A layout problem was found. You can still export if the layout is intentional.' },
  'review-required': { label: 'Review required', tone: 'muted', color: C.cyan, text: 'Some things cannot be checked automatically. Look at the preview before you approve.' },
}

function clock(t: number | undefined): string {
  if (typeof t !== 'number' || !Number.isFinite(t)) return ''
  const m = Math.floor(t / 60)
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`
}

function when(i: QualityIssue): string {
  if (i.tStart == null) return ''
  const a = clock(i.tStart)
  const b = clock(i.tEnd)
  return b && b !== a ? `${a}–${b}` : a
}

const LABEL: Partial<Record<PreviewLayer['kind'], string>> = {
  businessName: 'Business name', headline: 'Headline', tagline: 'Tagline', offer: 'Offer', cta: 'Call to action',
  logo: 'Logo', productImage: 'Product image', serviceImage: 'Service image', endCard: 'End card', design: 'Design',
}

/**
 * Layout Quality Check. Says plainly what was and was not verified. A passing
 * check never implies the footage was understood; "Review required" is shown
 * whenever something (subject area, readability, baked-in graphics, rights)
 * could not be verified. Only a confirmed critical rendering failure blocks export.
 */
export function LayoutQualityPanel({ quality, layers, compact = false }: { quality: LayoutQualityState; layers: PreviewLayer[]; compact?: boolean }): React.JSX.Element {
  const confirm = useMoveConfirm(quality, layers)
  return (
    <>
      {compact ? <LayoutQualityBar quality={quality} layers={layers} confirm={confirm} /> : <FullPanel quality={quality} layers={layers} confirm={confirm} />}
      <MoveConfirm ctl={confirm} quality={quality} layers={layers} />
    </>
  )
}

// ── layers the customer placed by hand: a correction is offered with a preview, then applied (and can be undone) ──

interface MoveConfirmCtl {
  pending: ManualDesignMove[] | null
  done: { text: string } | null
  /** The layers as they were just before the last automatic correction (null when none was made): the review compares against them. */
  before: PreviewLayer[] | null
  dismissReview: () => void
  /** "Apply all safe corrections": applies what is safe, then offers the moves of hand-placed layers with a preview. */
  applyAll: () => void
  /** The Apply correction button of one issue: a hand-placed layer gets the preview, any other layer is moved at once. */
  fixIssue: (issue: QualityIssue) => void
  confirm: () => void
  cancel: () => void
  dismissDone: () => void
}

function useMoveConfirm(quality: LayoutQualityState, layers: PreviewLayer[]): MoveConfirmCtl {
  const [pending, setPending] = useState<ManualDesignMove[] | null>(null)
  const [before, setBefore] = useState<PreviewLayer[] | null>(null)
  const [done, setDone] = useState<{ text: string } | null>(null)
  return {
    pending,
    done,
    before,
    dismissReview: () => setBefore(null),
    applyAll: () => {
      setDone(null)
      setBefore(layers)
      quality.applyAllSafe?.()
      const manual = quality.manualMoves ?? []
      setPending(manual.length ? manual : null)
    },
    fixIssue: (issue) => {
      setDone(null)
      setBefore(layers)
      const manual = (quality.manualMoves ?? []).find((m) => m.layerId === issue.layerId)
      if (issue.code === 'design-collision' && manual) { setPending([manual]); return }
      quality.applyIssueFix(issue)
    },
    confirm: () => {
      const moves = pending ?? []
      setBefore(layers)
      const n = quality.applyManualMoves(moves.map((m) => m.layerId))
      setPending(null)
      if (n > 0) setDone({ text: moves.map((m) => `${m.label} moved ${describeMove(m.move)}`).join('; ') })
    },
    cancel: () => setPending(null),
    dismissDone: () => setDone(null),
  }
}

/** Frame thumbnail of one planned move: what the design draws (grey), where the text is now (red outline) and where it would go (green). */
function MoveThumb({ m }: { m: ManualDesignMove }): React.JSX.Element {
  const { width, height } = m.move.frame
  const W = 220
  const k = W / width
  const dx = m.move.dx * width, dy = m.move.dy * height
  return (
    <svg data-testid="design-move-thumb" width={W} height={Math.round(height * k)} viewBox={`0 0 ${width} ${height}`} style={{ borderRadius: 6, border: `1px solid ${C.border}`, background: '#0b0f14', flexShrink: 0 }} aria-label="Preview of the move">
      {m.move.obstacleRects.map((r, i) => <rect key={`o${i}`} x={r.left} y={r.top} width={r.right - r.left} height={r.bottom - r.top} fill="#94a3b8" fillOpacity={0.55} />)}
      {m.move.ownRects.map((r, i) => <rect key={`b${i}`} x={r.left} y={r.top} width={r.right - r.left} height={r.bottom - r.top} fill="none" stroke="#f87171" strokeWidth={Math.max(2, width / 400)} strokeDasharray={`${width / 80} ${width / 120}`} />)}
      {(m.move.afterRects ?? m.move.ownRects.map((r) => ({ left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy }))).map((r, i) => <rect key={`a${i}`} data-testid="design-move-thumb-after" x={r.left} y={r.top} width={r.right - r.left} height={r.bottom - r.top} fill="#4ade80" fillOpacity={0.45} stroke="#4ade80" strokeWidth={Math.max(2, width / 400)} />)}
    </svg>
  )
}

/** What the last automatic correction changed, layer by layer, with one Undo that takes all of it back. */
function ChangeReview({ ctl, quality, layers }: { ctl: MoveConfirmCtl; quality: LayoutQualityState; layers: PreviewLayer[] }): React.JSX.Element | null {
  if (!ctl.before) return null
  const changes = describeLayerChanges(ctl.before, layers)
  if (!changes.length) return null
  return (
    <div data-testid="layout-change-review" role="status" style={{ ...panelStyle, marginTop: 8, padding: '8px 12px' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 4 }}>Review of the automatic changes ({changes.length} layer{changes.length === 1 ? '' : 's'})</div>
      <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, color: C.muted }}>
        {changes.map((c) => <li key={c.id} data-testid="layout-change-item" data-layer={c.id}><strong style={{ color: C.text }}>{c.label}</strong>: {c.changes.join(', ')}</li>)}
      </ul>
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button type="button" data-testid="layout-change-undo" disabled={!quality.canUndo} onClick={() => { quality.undo(); ctl.dismissReview() }} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Undo these changes</button>
        <button type="button" data-testid="layout-change-keep" onClick={ctl.dismissReview} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Keep them</button>
      </div>
    </div>
  )
}

function MoveConfirm({ ctl, quality, layers }: { ctl: MoveConfirmCtl; quality: LayoutQualityState; layers: PreviewLayer[] }): React.JSX.Element | null {
  const review = <ChangeReview ctl={ctl} quality={quality} layers={layers} />
  if (ctl.pending) {
    return (
      <div data-testid="design-move-preview" role="group" aria-label="Preview of the correction" style={{ ...panelStyle, border: `1px solid ${C.cyan}`, marginTop: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: C.text, marginBottom: 4 }}>Move your text clear of the design?</div>
        <p style={{ ...hintStyle, margin: '0 0 8px' }}>You placed {ctl.pending.length === 1 ? 'this layer' : 'these layers'} yourself, so nothing moves until you say so. Grey is what the design draws, red is where your text is now, green is where it would go. Undo puts it back.</p>
        {ctl.pending.map((m) => (
          <div key={m.layerId} data-testid="design-move-item" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 8 }}>
            <MoveThumb m={m} />
            <div style={{ flex: '1 1 180px', fontSize: 12, color: C.text, lineHeight: 1.45 }}>
              <strong>{m.label}</strong> would move <span data-testid="design-move-text">{describeMove(m.move)}</span>, by the smallest amount that clears the design{m.move.scaleBy !== undefined && m.move.scaleBy < 1 ? ', and a little smaller so it fits' : '. Size stays the same'}. The text stays the same.
              <span style={{ display: 'block', color: C.muted, fontSize: 11, marginTop: 3 }}>{m.message}</span>
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" data-testid="design-move-apply" onClick={ctl.confirm} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11, color: C.cyan, borderColor: C.cyan }}>Move it</button>
          <button type="button" data-testid="design-move-cancel" onClick={ctl.cancel} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Keep my placement</button>
        </div>
      </div>
    )
  }
  if (ctl.done) {
    return (
      <>
      <div data-testid="design-move-done" role="status" style={{ ...panelStyle, marginTop: 8, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '8px 12px' }}>
        <span style={{ flex: 1, fontSize: 12, color: C.text }}>{ctl.done.text}.</span>
        <button type="button" data-testid="design-move-undo" disabled={!quality.canUndo} onClick={() => { quality.undo(); ctl.dismissDone() }} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>Undo</button>
        <button type="button" onClick={ctl.dismissDone} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11 }}>OK</button>
      </div>
      {review}
      </>
    )
  }
  return review
}

/**
 * Compact one-line summary that sits directly under the video stage so the
 * check is visible without scrolling. "Review" expands the full panel (every
 * issue, Show/Fix, subject marking). It opens by itself when export is blocked.
 */
function LayoutQualityBar({ quality, layers, confirm }: { quality: LayoutQualityState; layers: PreviewLayer[]; confirm: MoveConfirmCtl }): React.JSX.Element {
  const { report } = quality
  const s = STATUS[report.status]
  const [open, setOpen] = useState(report.blocksExport)
  const adjust = report.issues.filter((i) => i.severity !== 'review').length
  const review = report.issues.filter((i) => i.severity === 'review').length
  const fixable = report.issues.some((i) => i.fixable && i.layerId)
  const Icon = report.status === 'ready' ? CheckCircle2 : report.status === 'needs-adjustment' ? AlertTriangle : HelpCircle
  const first = report.issues[0]
  return (
    <div data-testid="layout-quality-bar" data-status={report.status} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ ...panelStyle, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', border: `1px solid ${report.blocksExport ? C.danger : C.border}` }}>
        <Icon size={15} color={s.color} />
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: C.text }}>
              Layout check{adjust > 0 ? ` · ${adjust} to fix` : review > 0 ? ` · ${review} to review` : ''}
            </span>
            <span data-testid="layout-quality-bar-status" data-status={report.status} style={badgeStyle(s.tone)}>{s.label}</span>
            <ScoreBadge score={report.score} testId="layout-quality-bar-score" />
          </div>
          <div style={{ ...hintStyle, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {first ? first.message : s.text}
          </div>
        </div>
        <Tip id="qualityReview">
        <button type="button" data-testid="layout-quality-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}
          style={{ ...secondaryButtonStyle, minHeight: 30, padding: '0 10px', fontSize: 11 }}>
          {open ? 'Hide details' : 'Review'}
        </button>
        </Tip>
        {quality.applyAllSafe && report.issues.some((i) => (i.layerId || i.endCardFix) && quality.canFixIssue?.(i)) && (
          <button type="button" data-testid="layout-quality-bar-apply-safe" onClick={confirm.applyAll}
            style={{ ...secondaryButtonStyle, minHeight: 30, padding: '0 12px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Wand2 size={12} /> Apply all safe corrections
          </button>
        )}
        {fixable && (
          <Tip id="qualityFixAll">
          <button type="button" data-testid="layout-quality-fix-all" onClick={() => quality.applyRecommended()}
            style={{ ...secondaryButtonStyle, minHeight: 30, padding: '0 12px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4, color: C.cyan, borderColor: C.cyan }}>
            <Wand2 size={12} /> Fix all
          </button>
          </Tip>
        )}
      </div>
      {open && <FullPanel quality={quality} layers={layers} confirm={confirm} />}
    </div>
  )
}

function FullPanel({ quality, layers, confirm }: { quality: LayoutQualityState; layers: PreviewLayer[]; confirm: MoveConfirmCtl }): React.JSX.Element {
  const { report, sampling } = quality
  const s = STATUS[report.status]
  const layerName = (id?: string) => {
    const l = layers.find((x) => x.id === id)
    return l ? LABEL[l.kind] ?? l.kind : ''
  }
  return (
    <div data-testid="layout-quality-panel" style={{ ...panelStyle, border: `1px solid ${report.blocksExport ? C.danger : C.border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        {report.status === 'ready' ? <CheckCircle2 size={15} color={s.color} /> : report.status === 'needs-adjustment' ? <AlertTriangle size={15} color={s.color} /> : <HelpCircle size={15} color={s.color} />}
        <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>Layout quality check</h3>
        <span data-testid="layout-quality-status" data-status={report.status} style={badgeStyle(s.tone)}>{s.label}</span>
        <ScoreBadge score={report.score} testId="layout-quality-score" />
        {report.blocksExport && <span data-testid="layout-quality-blocks" style={{ ...badgeStyle('muted'), color: C.danger, borderColor: C.danger }}>Blocks export</span>}
      </div>
      <p style={{ ...hintStyle, marginBottom: 8 }}>{s.text}</p>
      <p data-testid="layout-quality-scope" style={{ ...hintStyle, marginBottom: 10 }}>
        {sampling === 'measuring' && <><Loader2 size={11} className="animate-spin" style={{ display: 'inline', marginRight: 4 }} />Measuring readability on your footage… </>}
        {sampling === 'done' && `Readability measured on ${report.analysis.frameSamples} frames. `}
        {sampling === 'unavailable' && 'Readability could not be measured on this footage in your browser. '}
        {report.analysis.subjectVerified ? `Checked against ${report.analysis.protectedZones} marked area${report.analysis.protectedZones === 1 ? '' : 's'}.` : 'No subject area is marked, so overlays are not checked against the subject.'}
      </p>

      {report.issues.length > 0 && (
        <ul data-testid="layout-quality-issues" style={{ listStyle: 'none', margin: '0 0 10px', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {report.issues.map((i, n) => (
            <li key={`${i.code}-${i.layerId ?? 'x'}-${n}`} data-code={i.code} data-severity={i.severity}
              style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '7px 9px', borderRadius: 8, background: 'rgba(255,255,255,.03)', border: `1px solid ${i.severity === 'critical' ? C.danger : C.border}` }}>
              <span style={{ ...badgeStyle(i.severity === 'review' ? 'muted' : 'cyan'), flexShrink: 0, ...(i.severity === 'critical' ? { color: C.danger, borderColor: C.danger } : {}) }}>
                {i.severity === 'critical' ? 'Critical' : i.severity === 'adjust' ? 'Adjust' : 'Review'}
              </span>
              <span style={{ flex: 1, fontSize: 12, color: C.text, lineHeight: 1.4 }}>
                {i.message}
                <span data-testid="layout-quality-help" style={{ display: 'block', color: C.muted, fontSize: 11, marginTop: 2 }}>
                  {issueHelp(i.code).why} <strong style={{ fontWeight: 700 }}>Suggested fix:</strong> {issueHelp(i.code).fix}
                </span>
                {(i.layerId || i.tStart != null) && (
                  <span style={{ color: C.muted, marginLeft: 6 }}>
                    {layerName(i.layerId)}{when(i) ? ` · ${when(i)} s` : ''}
                  </span>
                )}
              </span>
              {(i.layerId || i.tStart != null) && (
                <button type="button" data-testid="layout-quality-show" onClick={() => quality.show(i.layerId, i.tStart)} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 10px', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Eye size={11} /> Show
                </button>
              )}
              {!i.fixable && (i.layerId || i.endCardFix) && quality.canFixIssue?.(i) && (
                <button type="button" data-testid="layout-quality-fix-issue" onClick={() => confirm.fixIssue(i)} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 10px', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Wand2 size={11} /> Apply correction
                </button>
              )}
              {i.fixable && i.layerId && (
                <button type="button" data-testid="layout-quality-fix" onClick={() => quality.applyRecommended(i.layerId)} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 10px', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Wand2 size={11} /> Apply correction
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {report.notes.map((n) => (
        <p key={n} data-testid="layout-quality-note" style={{ ...hintStyle, marginBottom: 8 }}>{n}</p>
      ))}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-testid="layout-quality-apply" onClick={() => quality.applyRecommended()} style={{ ...secondaryButtonStyle, minHeight: 32, fontSize: 11 }}>
          Apply recommended placement
        </button>
        {quality.applyAllSafe && (
          <button type="button" data-testid="layout-quality-apply-safe" onClick={confirm.applyAll} style={{ ...secondaryButtonStyle, minHeight: 32, fontSize: 11 }}>
            Apply all safe corrections
          </button>
        )}
        <button type="button" data-testid="layout-quality-restore" onClick={() => quality.restoreRecommended()} style={{ ...secondaryButtonStyle, minHeight: 32, fontSize: 11 }}>
          Restore recommended placement
        </button>
        <span style={{ ...hintStyle, marginLeft: 6 }}>Where is the subject?</span>
        {(['left', 'center', 'right'] as const).map((w) => (
          <button key={w} type="button" data-testid={`layout-quality-subject-${w}`} onClick={() => quality.markSubject(w)} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 10px', fontSize: 10, textTransform: 'capitalize' }}>{w}</button>
        ))}
        <button type="button" data-testid="layout-quality-subject-clear" onClick={() => quality.markSubject('clear')} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 10px', fontSize: 10 }}>Clear</button>
      </div>
      {quality.subjectFinder && <SubjectFinderRow finder={quality.subjectFinder} />}
      <p style={{ ...hintStyle, marginTop: 8 }}>
        Recommendations never move a layer you placed by hand or locked; “Restore” replaces hand placement (locked layers stay).
      </p>
    </div>
  )
}

/** The 0-100 layout quality score. Absent on reports without one. */
function ScoreBadge({ score, testId }: { score?: number; testId: string }): React.JSX.Element | null {
  if (typeof score !== 'number') return null
  const band = scoreBand(score)
  return (
    <span data-testid={testId} data-score={score} data-band={band} title="Layout quality score, 0 to 100. Each unresolved problem lowers it." style={badgeStyle(band === 'poor' || band === 'fair' ? 'cyan' : 'green')}>
      Score {score}/100
    </span>
  )
}

/** "Find it for me": free object detection on this device, with a one-time model download the person agrees to first. */
function SubjectFinderRow({ finder }: { finder: NonNullable<LayoutQualityState['subjectFinder']> }): React.JSX.Element {
  const busy = finder.ai.phase !== 'idle'
  return (
    <div data-testid="subject-finder" style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button" data-testid="subject-find" disabled={busy || finder.hasCustomerMark} onClick={() => void finder.find()}
          title={finder.hasCustomerMark ? 'You marked the subject by hand. Clear that first to let it be found automatically.' : 'Looks for a person, animal, vehicle or product in the footage, on this device'}
          style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 10px', fontSize: 10, opacity: busy || finder.hasCustomerMark ? 0.5 : 1 }}
        >
          Find the subject for me
        </button>
        {finder.hasAuto && (
          <button type="button" data-testid="subject-find-clear" onClick={finder.clear} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 10px', fontSize: 10 }}>Clear found subject</button>
        )}
        <span style={{ ...hintStyle, margin: 0 }}>Free, on this device.</span>
      </div>
      <LocalAINotice ai={finder.ai} doing="looks for the main subject in your footage" />
      {finder.message && <p data-testid="subject-find-message" style={{ ...hintStyle, margin: '6px 0 0', color: C.text }}>{finder.message}</p>}
    </div>
  )
}
