/** Probe: render an HTML snippet through @remotion/web-renderer renderStillOnWeb (the export path) and report errors. window.__run(html, w, h) */
import React from 'react'
import { renderStillOnWeb } from '@remotion/web-renderer'
import { AbsoluteFill } from 'remotion'
;(window as any).__run = async (html: string, w = 640, h = 360) => {
  const C: React.FC = () => <AbsoluteFill style={{ background: '#335' }}><div style={{ position: 'absolute', inset: 0 }} dangerouslySetInnerHTML={{ __html: html }} /></AbsoluteFill>
  try {
    const r = await renderStillOnWeb({ composition: { id: 'p', component: C, width: w, height: h, fps: 30, durationInFrames: 30, defaultProps: {} }, frame: 0, inputProps: {}, licenseKey: 'free-license' })
    const blob = await r.blob({ format: 'png' }); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const b of buf) s += String.fromCharCode(b)
    return { ok: true, png: btoa(s) }
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) } }
}
;(window as any).__ready = true
