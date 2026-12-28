/** Probe: render an HTML snippet through @remotion/web-renderer renderStillOnWeb (the export path) and report errors. window.__run(html, w, h) */
import React from 'react'
import { renderStillOnWeb } from '@remotion/web-renderer'
import { AbsoluteFill } from 'remotion'
import { applyRenderCompat, applyPseudoCompat } from '../../../src/lib/editor/remotion/hyperframes/renderCompat.js'
import * as NS13 from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal13.js'
import * as NS14 from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal14.js'
import * as NS17 from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal17.js'
import * as NS20 from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal20.js'
import * as NS21 from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal21.js'
import * as NS22 from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal22.js'
import * as NS23 from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal23.js'
import * as NSRC from '../../../src/lib/editor/remotion/hyperframes/renderCompat.js'
import { applyRenderCompatFinal13 } from '../../../src/lib/editor/remotion/hyperframes/renderCompatFinal13.js'
;(window as any).__run = async (html: string, w = 640, h = 360, compat: boolean | string = false) => {
  const C: React.FC = () => {
    const ref = React.useRef<HTMLDivElement>(null)
    React.useLayoutEffect(() => { if (typeof compat === 'string' && compat.startsWith('seq:') && ref.current) { for (const s of compat.slice(4).split(',')) { if (s === 'pseudo') applyPseudoCompat(ref.current); else if (s === 'rc') applyRenderCompat(ref.current); else if (s === 'f13') applyRenderCompatFinal13(ref.current); else { const fn = [NSRC, NS13, NS14, NS17, NS20, NS21, NS22, NS23].map((n: any) => n[s]).find((f) => typeof f === 'function'); if (fn) fn(ref.current); else console.log('no pass', s) } } } else if (compat === 'full' && ref.current) { applyPseudoCompat(ref.current); applyRenderCompat(ref.current); applyRenderCompatFinal13(ref.current) } else if (compat && ref.current) applyRenderCompat(ref.current) })
    return <AbsoluteFill style={{ background: '#335' }}><div ref={ref} style={{ position: 'absolute', inset: 0 }} dangerouslySetInnerHTML={{ __html: html }} /></AbsoluteFill>
  }
  try {
    const tmp = document.createElement('div'); tmp.style.cssText = 'position:absolute;left:-9999px;top:0'; tmp.innerHTML = html; document.body.appendChild(tmp); try { await Promise.all([...document.fonts].map((f) => f.load().catch(() => {}))); await document.fonts.ready } catch { /* probe only */ } tmp.remove() // probes: let the page's own @font-face load first
    const r = await renderStillOnWeb({ composition: { id: 'p', component: C, width: w, height: h, fps: 30, durationInFrames: 30, defaultProps: {} }, frame: 0, inputProps: {}, licenseKey: 'free-license' })
    const blob = await r.blob({ format: 'png' }); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const b of buf) s += String.fromCharCode(b)
    return { ok: true, png: btoa(s) }
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) } }
}
;(window as any).__compat = applyRenderCompat
;(window as any).__ready = true
