/** CSS feature probe for the web renderer: which text effects does renderStillOnWeb actually draw? (Used to choose techniques for the typography controls.) */
import React from 'react'
import { AbsoluteFill } from 'remotion'
import { renderStillOnWeb } from '@remotion/web-renderer'
import { createRoundedTextBox } from '@remotion/rounded-text-box'

const base: React.CSSProperties = { position: 'absolute', left: 40, fontFamily: 'sans-serif', fontWeight: 800, fontSize: 70, color: '#fff', whiteSpace: 'nowrap' }
const rtb = createRoundedTextBox({ textMeasurements: [{ width: 300, height: 80 }, { width: 220, height: 80 }], textAlign: 'center', horizontalPadding: 20, borderRadius: 24 })
const SH = '0 2px 14px rgba(0,0,0,.55), 0 1px 2px rgba(0,0,0,.6)'
const row = (top: number, style: React.CSSProperties, inner: React.ReactNode) => <div style={{ ...base, top, fontSize: 60, ...style }}>{inner}</div>
const wrap = (top: number, outer: React.CSSProperties, inner: React.CSSProperties, text: string) => (
  <div style={{ position: 'absolute', left: 40, top, ...outer }}><div style={{ ...base, position: 'static', fontSize: 60, ...inner }}>{text}</div></div>
)
const T = (top: number, style: React.CSSProperties, text: string) => <div style={{ ...base, top, fontSize: 60, ...style }}>{text}</div>
const STROKE = { WebkitTextStroke: '0.1em #ff0000', paintOrder: 'stroke fill' as never }
const Probe: React.FC = () => (
  <AbsoluteFill style={{ background: '#0a0e17' }}>
    {T(10, { opacity: 0.7, ...STROKE }, 'A opacity+stroke')}
    {T(100, { opacity: 0.7, filter: 'drop-shadow(8px 8px 0px #00ff00)' }, 'B opacity+filter shadow')}
    {T(190, { opacity: 0.7, ...STROKE, filter: 'drop-shadow(8px 8px 0px #00ff00)' }, 'C all')}
    {T(280, { ...STROKE }, 'D stroke only')}
    {T(370, { ...STROKE, filter: 'drop-shadow(8px 8px 0px #00ff00)' }, 'E stroke+filter')}
    {T(460, { color: 'rgba(255,255,255,.7)', ...STROKE }, 'F rgba+stroke')}
    {T(550, { opacity: 0.7, textShadow: '5px 0 0 #f00, -5px 0 0 #f00, 0 5px 0 #f00, 0 -5px 0 #f00, 8px 8px 0 #0f0' }, 'G opacity+ring (shadows)')}
  </AbsoluteFill>
)
;(window as unknown as Record<string, unknown>).__probe = async () => {
  const r = await renderStillOnWeb({ composition: { id: 'p', component: Probe as never, width: 1100, height: 700, fps: 30, durationInFrames: 1, defaultProps: {} }, frame: 0, imageFormat: 'png', inputProps: {} } as never)
  const buf = new Uint8Array(await (await (r as unknown as { blob: () => Promise<Blob> }).blob()).arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}
;(window as unknown as Record<string, unknown>).__ready = true
