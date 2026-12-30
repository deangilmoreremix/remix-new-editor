/**
 * Probe (final10): how @remotion/web-renderer (export) draws CSS `filter: blur()` on text compared with the live Player (preview).
 * Each variant is a 640x360 composition. blurprobe.mjs saves both renders; blurprobe.py measures them.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { AbsoluteFill } from 'remotion'
import { renderStillOnWeb } from '@remotion/web-renderer'

/** K = composition size / player size (1: 640x360 in a 640 player; 2: 1280x720 in a 640 player, like the product's 1920 comp in a 960 player). */
const K = Number(new URLSearchParams(location.search).get('k') ?? 1)
const base: React.CSSProperties = { position: 'absolute', left: 60 * K, top: 110 * K, fontSize: 90 * K, fontWeight: 800, fontFamily: 'Inter, sans-serif', lineHeight: 1.15, whiteSpace: 'nowrap', color: '#fff' }
const Bg: React.FC<{ children: React.ReactNode }> = ({ children }) => <AbsoluteFill style={{ background: '#101820' }}>{children}</AbsoluteFill>
const B = `blur(${12 * K}px)`
const T = 'Outline'
export const VARIANTS: Record<string, { label: string; C: React.FC }> = {
  sharp: { label: 'reference, no filter', C: () => <Bg><div style={base}>{T}</div></Bg> },
  'blur-div': { label: 'filter on the text div', C: () => <Bg><div style={{ ...base, filter: B }}>{T}</div></Bg> },
  'blur-wrap': { label: 'filter on a wrapper div around the text div', C: () => <Bg><div style={{ filter: B }}><div style={base}>{T}</div></div></Bg> },
  'blur-span': { label: 'filter on an inline span inside the text div', C: () => <Bg><div style={base}><span style={{ filter: B }}>{T}</span></div></Bg> },
  'blur-ib': { label: 'filter on an inline-block span inside the text div', C: () => <Bg><div style={base}><span style={{ display: 'inline-block', filter: B }}>{T}</span></div></Bg> },
  'blur-ib-tf': { label: 'inline-block + transform + filter + opacity .6', C: () => <Bg><div style={base}><span style={{ display: 'inline-block', transform: `translate(0px, ${4 * K}px)`, opacity: 0.6, filter: B }}>{T}</span></div></Bg> },
  'blur-div-op': { label: 'opacity .6 + filter on the text div', C: () => <Bg><div style={{ ...base, opacity: 0.6, filter: B }}>{T}</div></Bg> },
  'blur-svg-g': { label: 'SVG text inside a <g> with filter blur (CSS style)', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><g style={{ filter: B }}><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#f00" stroke="#f00" strokeWidth={10}>{T}</text></g></svg></Bg> },
  'blur-svg-el': { label: 'filter on the <svg> element', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0, filter: B }}><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#f00" stroke="#f00" strokeWidth={10}>{T}</text></svg></Bg> },
  'blur-svg-ib': { label: 'abs div with filter holding an svg text', C: () => <Bg><div style={{ position: 'absolute', left: 0, top: 0, width: 640, height: 360, filter: B }}><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#f00" stroke="#f00" strokeWidth={10}>{T}</text></svg></div></Bg> },
  'lines-wrap': { label: 'filter on the block holding two line divs (product block)', C: () => <Bg><div style={{ ...base, filter: B }}><div>{T}</div><div>{T}</div></div></Bg> },
  'lines-each': { label: 'filter on each of two line divs', C: () => <Bg><div style={base}><div style={{ filter: B }}>{T}</div><div style={{ filter: B }}>{T}</div></div></Bg> },
  'lines-each-op': { label: 'filter+opacity .6 on each of two line divs', C: () => <Bg><div style={base}><div style={{ filter: B, opacity: 0.6 }}>{T}</div><div style={{ filter: B, opacity: 0.6 }}>{T}</div></div></Bg> },
  'wrap-group': { label: 'filter on a wrapper made a group by a multiply marker', C: () => <Bg><div style={{ position: 'absolute', inset: 0, filter: B }}><div aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, background: '#ffffff', mixBlendMode: 'multiply', opacity: 0, pointerEvents: 'none' }} /><div style={base}>{T}</div></div></Bg> },
  'wrap-group-op': { label: 'group wrapper, filter + opacity .6', C: () => <Bg><div style={{ position: 'absolute', inset: 0, filter: B, opacity: 0.6 }}><div aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, background: '#ffffff', mixBlendMode: 'multiply', opacity: 0, pointerEvents: 'none' }} /><div style={base}>{T}</div></div></Bg> },
  'wrap-ib-tf': { label: 'filter on block, child inline-block with transform', C: () => <Bg><div style={{ ...base, filter: B }}><span style={{ display: 'inline-block', transform: 'translateY(4px)' }}>{T}</span></div></Bg> },
  'wrap-ib-op': { label: 'filter on block, child inline-block with opacity .8', C: () => <Bg><div style={{ ...base, filter: B }}><span style={{ display: 'inline-block', opacity: 0.8 }}>{T}</span></div></Bg> },
  'wrap-rel': { label: 'filter on block, child span position:relative', C: () => <Bg><div style={{ ...base, filter: B }}><span style={{ position: 'relative' }}>{T}</span></div></Bg> },
  'wrap-abs-child': { label: 'filter on block, abs-positioned child span', C: () => <Bg><div style={{ ...base, filter: B }}><span style={{ position: 'absolute', left: 0, top: 0 }}>{T}</span></div></Bg> },
  'wrap-svg-child': { label: 'filter on block, abs svg text child', C: () => <Bg><div style={{ ...base, filter: B }}><svg width="400" height="120" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}><text x="0" y="90" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#f00">{T}</text></svg></div></Bg> },
}

const w = window as unknown as Record<string, unknown>
const b64 = async (blob: Blob) => { const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(bin) }
w.__ids = Object.entries(VARIANTS).map(([id, v]) => ({ id, label: v.label }))
let root: ReturnType<typeof createRoot> | null = null
w.__mount = (id: string) => new Promise<void>((resolve) => {
  const host = document.getElementById('root')!
  root?.unmount(); host.innerHTML = ''
  const el = document.createElement('div'); el.id = 'probe'; host.appendChild(el)
  root = createRoot(el)
  root.render(<Player component={VARIANTS[id].C as never} compositionWidth={640 * K} compositionHeight={360 * K} fps={30} durationInFrames={60} initialFrame={0} style={{ width: 640, height: 360 }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(resolve, 900)
})
w.__export = async (id: string) => {
  try {
    const r = await renderStillOnWeb({ composition: { id: `p-${id}`, component: VARIANTS[id].C as never, width: 640 * K, height: 360 * K, fps: 30, durationInFrames: 60, defaultProps: {} }, frame: 0, inputProps: {}, imageFormat: 'png' } as never)
    return { ok: true, png: await b64(await (r as { blob: () => Promise<Blob> }).blob()) }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) } }
}
w.__ready = true
