'use client'

import { useState } from 'react'
import { CheckCircle2, Loader2, PlayCircle, ShieldCheck, X } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { collectTokens } from '../intelligence/tokenGate'
import { severeBeforeExport } from '../preview/placement/layoutQa'
import type { PreviewInputProps } from '../preview/types'
import { ExportSettingsPanel } from './ExportSettingsPanel'
import { useLayoutQuality } from './useLayoutQuality'
import { C, badgeStyle, hintStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'

/**
 * Advanced Editing: render and download the branded video WITHOUT AI. It is the same in-browser render as Simple Mode step 4
 * (`createFinalVideo({ path: 'branded-render' })` -> `exportPersonalizedVideo`), over the same shared state, with the same gates
 * (raw placeholders, confirmed critical failures, clip rights) and the same export settings. One click approves the layout as it is now and
 * renders it; nothing is generated, charged or uploaded.
 */
export function AdvancedRenderPanel({ inputProps }: { inputProps: PreviewInputProps }): React.JSX.Element {
  const ctx = useDemoPersonalize()
  const { previewSettings, clientForm = {}, generation, createFinalVideo, cancelExport, previewApproved } = ctx
  const quality = useLayoutQuality(inputProps)
  const [rightsConfirmed, setRightsConfirmed] = useState(false)
  const [severeAck, setSevereAck] = useState('')
  const [showSevere, setShowSevere] = useState(false)

  const rawTokens = collectTokens({ layers: previewSettings?.layers ?? [], brand: (inputProps?.brand ?? {}) as never, clientForm: (clientForm ?? {}) as Record<string, unknown> })
  const tokenGate = rawTokens.length > 0
  const blocked = quality.report.blocksExport || tokenGate
  const rightsGate = quality.rightsNeedConfirmation && !rightsConfirmed
  const severe = severeBeforeExport(quality.report)
  const severeKey = severe.map((i) => `${i.code}:${i.layerId ?? ''}`).join('|')
  const severeAcked = severe.length === 0 || severeAck === severeKey

  const rendering = generation?.status === 'generating' || generation?.status === 'processing' || generation?.status === 'personalizing-prompt'

  const render = () => {
    if (rendering) return
    if (!severeAcked) { setShowSevere(true); return }
    setShowSevere(false)
    // `approveNow`: the render uses exactly the layout shown now (same snapshot rule as Simple Mode).
    void createFinalVideo({ path: 'branded-render', approveNow: true }).catch(() => { /* surfaced through the generation state */ })
  }
  return (
    <div data-testid="adv-render" style={{ ...panelStyle, marginTop: 16, border: `1px solid ${C.border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <ShieldCheck size={15} color={C.cyan} />
        <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>Render and download (no AI)</h3>
        {previewApproved && <span style={badgeStyle('green')}><CheckCircle2 size={10} /> Approved</span>}
      </div>
      <p style={{ ...hintStyle, marginBottom: 10 }}>
        Bakes the overlays above onto your selected video in this browser and downloads the file. It uses the same render as Simple Mode, no AI credits, and nothing is uploaded.
        Rendering approves the layout as it is now. The file is saved to your downloads when it finishes, and the finished video opens here.
      </p>
      <ExportSettingsPanel inputProps={inputProps} disabled={rendering} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
        <button type="button" data-testid="adv-render-download" onClick={render} disabled={rendering || blocked || rightsGate}
          title={blocked ? 'Fix the problem listed below first' : rightsGate ? 'Confirm you may use this clip' : undefined}
          style={{ ...primaryButtonStyle, display: 'inline-flex', alignItems: 'center', gap: 8, opacity: rendering || blocked || rightsGate ? 0.6 : 1 }}>
          {rendering ? <Loader2 size={14} className="animate-spin" /> : <PlayCircle size={14} />}
          {rendering ? `Rendering… ${generation?.progress || 0}%` : 'Render and download video'}
        </button>
        {rendering && (
          <button type="button" data-testid="adv-render-cancel" onClick={() => cancelExport()}
            style={{ ...secondaryButtonStyle, display: 'inline-flex', alignItems: 'center', gap: 8, border: `1px solid ${C.danger}`, color: C.danger, background: 'rgba(239,68,68,.10)' }}>
            <X size={14} /> Cancel render
          </button>
        )}
      </div>
      {rendering && (
        <div data-testid="adv-render-progress" style={{ marginTop: 8 }}>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={generation?.progress || 0} style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,.1)', overflow: 'hidden' }}>
            <div style={{ width: `${generation?.progress || 0}%`, height: '100%', background: C.cyan, transition: 'width .2s' }} />
          </div>
          <p style={{ ...hintStyle, color: C.cyan }}>{generation?.progressMessage}</p>
        </div>
      )}
      {quality.rightsNeedConfirmation && (
        <label data-testid="adv-rights-confirm" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: C.text, cursor: 'pointer', marginTop: 8 }}>
          <input type="checkbox" checked={rightsConfirmed} onChange={(e) => setRightsConfirmed(e.target.checked)} style={{ marginTop: 2 }} />
          <span>{quality.profile.rightsNote} I confirm I have the right to use this video commercially in my own personalized video.</span>
        </label>
      )}
      {tokenGate && <p data-testid="adv-token-blocked" style={{ ...hintStyle, color: C.danger }}>Not ready: {rawTokens.join(', ')} {rawTokens.length === 1 ? 'is' : 'are'} still a raw placeholder and would show as typed. Fill {rawTokens.length === 1 ? 'it' : 'them'} in first.</p>}
      {quality.report.blocksExport && <p data-testid="adv-export-blocked" style={{ ...hintStyle, color: C.danger }}>The render is blocked: {quality.report.issues.filter((i) => i.severity === 'critical').map((i) => i.message).join(' ')}</p>}
      {showSevere && !severeAcked && severe.length > 0 && (
        <div data-testid="adv-severe-warning" role="alert" style={{ ...hintStyle, color: '#fcd34d', border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
          <strong style={{ fontWeight: 800 }}>{severe.length} layout problem{severe.length === 1 ? '' : 's'} may show in the finished video:</strong>
          <ul style={{ margin: 0, paddingLeft: 16 }}>{severe.slice(0, 5).map((i, n) => <li key={`${i.code}-${n}`}>{i.message}</li>)}</ul>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {quality.applyAllSafe && <button type="button" onClick={() => { quality.applyAllSafe?.(); setShowSevere(false) }} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Apply all safe corrections</button>}
            <button type="button" data-testid="adv-severe-anyway" onClick={() => { setSevereAck(severeKey); setShowSevere(false); void createFinalVideo({ path: 'branded-render', approveNow: true }).catch(() => {}) }} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Render anyway</button>
          </div>
        </div>
      )}
      {generation?.status === 'error' && generation.errorMessage && <p data-testid="adv-render-error" role="alert" style={{ ...hintStyle, color: C.danger }}>{generation.errorMessage}</p>}
    </div>
  )
}
