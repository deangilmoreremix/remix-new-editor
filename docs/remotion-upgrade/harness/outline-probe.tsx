/**
 * Probe: how to draw an OUTLINE on translucent and gradient text so the browser (live preview) and @remotion/web-renderer (export) agree.
 * Each variant is a 640x360 composition (dark background, 90px bold word, red outline 5px). Mounted in the Player (preview) and through
 * renderStillOnWeb (export); outline-probe.mjs saves both and outline-probe.py measures them.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { AbsoluteFill } from 'remotion'
import { renderStillOnWeb } from '@remotion/web-renderer'

const R = 5
const ring = (color: string, r = R) => Array.from({ length: 16 }, (_, i) => { const a = (2 * Math.PI * i) / 16; return `${(r * Math.cos(a)).toFixed(2)}px ${(r * Math.sin(a)).toFixed(2)}px 0px ${color}` }).join(', ')
const base: React.CSSProperties = { position: 'absolute', left: 60, top: 110, fontSize: 90, fontWeight: 800, fontFamily: 'Inter, sans-serif', lineHeight: 1.15, whiteSpace: 'nowrap' }
const GRAD = 'linear-gradient(90deg, #ffff00, #00ffff)'
const T = 'Outline'
const Bg: React.FC<{ children: React.ReactNode }> = ({ children }) => <AbsoluteFill style={{ background: '#101820' }}>{children}</AbsoluteFill>

/** A 1px invisible element with a non-normal blend mode (multiply by white changes nothing): the web renderer isolates every ancestor stacking context of such an element and composes it as a group. */
const GroupMark: React.FC = () => <div aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, background: '#ffffff', mixBlendMode: 'multiply', opacity: 0, pointerEvents: 'none' }} />
export const VARIANTS: Record<string, { label: string; C: React.FC }> = {
  // -- opaque references
  'ring-opaque': { label: 'opaque white + ring (shipping behaviour)', C: () => <Bg><div style={{ ...base, color: '#fff', textShadow: ring('#f00') }}>{T}</div></Bg> },
  // -- translucent text 0.5
  'tr-current': { label: 'translucent: opacity + ring on the same element (old, outline dropped in product)', C: () => <Bg><div style={{ ...base, color: '#fff', opacity: 0.5, textShadow: ring('#f00') }}>{T}</div></Bg> },
  'tr-wrapper': { label: 'translucent: wrapper opacity around ring element', C: () => <Bg><div style={{ opacity: 0.5 }}><div style={{ ...base, color: '#fff', textShadow: ring('#f00') }}>{T}</div></div></Bg> },
  'tr-wrapper-abs': { label: 'translucent: absolutely positioned opacity wrapper (own stacking context)', C: () => <Bg><div style={{ position: 'absolute', inset: 0, opacity: 0.5 }}><div style={{ ...base, color: '#fff', textShadow: ring('#f00') }}>{T}</div></div></Bg> },
  'tr-rgba': { label: 'translucent: rgba fill + ring in shadow color alpha', C: () => <Bg><div style={{ ...base, color: 'rgba(255,255,255,.5)', textShadow: ring('rgba(255,0,0,.5)') }}>{T}</div></Bg> },
  'tr-svg': { label: 'translucent: SVG text, paint-order stroke fill, round join, group opacity', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><g opacity={0.5}><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" stroke="#f00" strokeWidth={R * 2} strokeLinejoin="round" paintOrder="stroke fill">{T}</text></g></svg></Bg> },
  'tr-svg-attrs': { label: 'translucent: SVG text with fill-opacity/stroke-opacity', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" fillOpacity={0.5} stroke="#f00" strokeOpacity={0.5} strokeWidth={R * 2} strokeLinejoin="round" paintOrder="stroke fill">{T}</text></svg></Bg> },
  'tr-underlay': { label: 'translucent: opaque-ring underlay + text, both in an opacity wrapper', C: () => <Bg><div style={{ opacity: 0.5 }}><div style={{ ...base, color: '#f00', textShadow: ring('#f00') }}>{T}</div><div style={{ ...base, color: '#fff' }}>{T}</div></div></Bg> },
  'tr-iso': { label: 'translucent: opacity wrapper made a group by a multiply-by-white marker', C: () => <Bg><div style={{ position: 'absolute', inset: 0, opacity: 0.5 }}><GroupMark /><div style={{ ...base, color: '#fff', textShadow: ring('#f00') }}>{T}</div></div></Bg> },
  'tr-iso-shadow': { label: 'translucent: group wrapper, text with a drop-shadow filter (no outline)', C: () => <Bg><div style={{ position: 'absolute', inset: 0, opacity: 0.5 }}><GroupMark /><div style={{ ...base, color: '#fff', filter: 'drop-shadow(8px 8px 0px #0f0)' }}>{T}</div></div></Bg> },
  'tr-iso-shadow-ts': { label: 'translucent: group wrapper, text with a text-shadow', C: () => <Bg><div style={{ position: 'absolute', inset: 0, opacity: 0.5 }}><GroupMark /><div style={{ ...base, color: '#fff', textShadow: '8px 8px 0px #0f0' }}>{T}</div></div></Bg> },
  'tr-ref-shadow': { label: 'reference: opacity + drop-shadow filter on the same element (shipping)', C: () => <Bg><div style={{ ...base, color: '#fff', opacity: 0.5, filter: 'drop-shadow(8px 8px 0px #0f0)' }}>{T}</div></Bg> },
  'gr-iso': { label: 'gradient + ring underlay, translucent group', C: () => <Bg><div style={{ position: 'absolute', inset: 0, opacity: 0.5 }}><GroupMark /><div style={{ ...base, color: '#f00', textShadow: ring('#f00') }}>{T}</div><div style={{ ...base, backgroundImage: GRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', color: 'transparent' }}>{T}</div></div></Bg> },
  // -- gradient text
  'gr-current': { label: 'gradient text, no outline (shipping)', C: () => <Bg><div style={{ ...base, backgroundImage: GRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', color: 'transparent' }}>{T}</div></Bg> },
  'gr-underlay': { label: 'gradient text over a ring underlay', C: () => <Bg><div style={{ ...base, color: '#f00', textShadow: ring('#f00') }}>{T}</div><div style={{ ...base, backgroundImage: GRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', color: 'transparent' }}>{T}</div></Bg> },
  'gr-svg': { label: 'gradient text as SVG text with a stroke (paint-order stroke)', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#ffff00" /><stop offset="1" stopColor="#00ffff" /></linearGradient></defs><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="url(#g)" stroke="#f00" strokeWidth={R * 2} strokeLinejoin="round" paintOrder="stroke fill">{T}</text></svg></Bg> },
  // -- true-stroke candidates (ui3)
  'solid-wk-stroke': { label: 'solid: -webkit-text-stroke + paint-order stroke fill', C: () => <Bg><div style={{ ...base, color: '#fff', WebkitTextStroke: `${R * 2}px #f00`, paintOrder: 'stroke fill' } as React.CSSProperties}>{T}</div></Bg> },
  'solid-svg': { label: 'solid: SVG text stroke round join, paint-order stroke fill', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" stroke="#f00" strokeWidth={R * 2} strokeLinejoin="round" paintOrder="stroke fill">{T}</text></svg></Bg> },
  'gr-wk-stroke': { label: 'gradient: bg-clip text + -webkit-text-stroke + paint-order', C: () => <Bg><div style={{ ...base, backgroundImage: GRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', color: 'transparent', WebkitTextStroke: `${R * 2}px #f00`, paintOrder: 'stroke fill' } as React.CSSProperties}>{T}</div></Bg> },
  'gr-svg-miter': { label: 'gradient SVG text, stroke miter join (default)', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><defs><linearGradient id="g2" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#ffff00" /><stop offset="1" stopColor="#00ffff" /></linearGradient></defs><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="url(#g2)" stroke="#f00" strokeWidth={R * 2} paintOrder="stroke fill">{T}</text></svg></Bg> },
  'sharp-ring': { label: 'sharp letters, ring underlay thick', C: () => <Bg><div style={{ ...base, color: '#f00', textShadow: ring('#f00', 12) }}>Wkyvz AXNMe</div><div style={{ ...base, color: '#fff' }}>Wkyvz AXNMe</div></Bg> },
  'sharp-wk': { label: 'sharp letters, webkit stroke thick + paint-order', C: () => <Bg><div style={{ ...base, color: '#fff', WebkitTextStroke: '24px #f00', paintOrder: 'stroke fill' } as React.CSSProperties}>Wkyvz AXNMe</div></Bg> },
  'sharp-wk-round': { label: 'sharp letters, webkit stroke thick + paint-order + stroke-linejoin round', C: () => <Bg><div style={{ ...base, color: '#fff', WebkitTextStroke: '24px #f00', paintOrder: 'stroke fill', strokeLinejoin: 'round' } as React.CSSProperties}>Wkyvz AXNMe</div></Bg> },
  'sharp-svg': { label: 'sharp letters, svg stroke round thick', C: () => <Bg><svg width="640" height="360" style={{ position: 'absolute', left: 0, top: 0 }}><text x="60" y="190" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" stroke="#f00" strokeWidth={24} strokeLinejoin="round" paintOrder="stroke fill">Wkyvz AXNMe</text></svg></Bg> },
  'svg-abs-plain': { label: 'svg absolute in absolute div, px size, overflow visible', C: () => <Bg><div style={{ position: 'absolute', left: 60, top: 100, width: 400 }}><svg width={400} height={120} viewBox="0 0 400 120" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}><text x="0" y="90" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" stroke="#f00" strokeWidth={10} strokeLinejoin="round">Outline</text></svg></div></Bg> },
  'svg-in-transformed': { label: 'svg inside max-content div with left 50% + translateX(-50%)', C: () => <Bg><div style={{ position: 'absolute', left: 0, top: 100, width: 640 }}><div style={{ position: 'relative', left: '50%', transform: 'translateX(-50%)', width: 'max-content', fontSize: 90, fontWeight: 800, fontFamily: 'Inter, sans-serif', color: 'transparent' }}>Outline<svg width={300} height={120} viewBox="0 0 300 120" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}><text x="0" y="90" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" stroke="#f00" strokeWidth={10} strokeLinejoin="round">Outline</text></svg></div></div></Bg> },
  'svg-in-relative-nofilter': { label: 'svg inside relative div (no transform), with host text', C: () => <Bg><div style={{ position: 'absolute', left: 0, top: 100, width: 640 }}><div style={{ position: 'relative', width: 'max-content', fontSize: 90, fontWeight: 800, fontFamily: 'Inter, sans-serif', color: 'transparent', marginLeft: 60 }}>Outline<svg width={300} height={120} viewBox="0 0 300 120" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}><text x="0" y="90" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" stroke="#f00" strokeWidth={10} strokeLinejoin="round">Outline</text></svg></div></div></Bg> },
  'svg-with-filter': { label: 'svg with drop-shadow filter', C: () => <Bg><div style={{ position: 'absolute', left: 60, top: 100, width: 400 }}><svg width={400} height={120} viewBox="0 0 400 120" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', filter: 'drop-shadow(8px 8px 0px #0f0)' }}><text x="0" y="90" fontSize="90" fontWeight="800" fontFamily="Inter, sans-serif" fill="#fff" stroke="#f00" strokeWidth={10} strokeLinejoin="round">Outline</text></svg></div></Bg> },
  'gr-tr-underlay': { label: 'gradient + translucent: underlay + gradient, in an opacity wrapper', C: () => <Bg><div style={{ opacity: 0.5 }}><div style={{ ...base, color: '#f00', textShadow: ring('#f00') }}>{T}</div><div style={{ ...base, backgroundImage: GRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', color: 'transparent' }}>{T}</div></div></Bg> },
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
  root.render(<Player component={VARIANTS[id].C as never} compositionWidth={640} compositionHeight={360} fps={30} durationInFrames={60} initialFrame={0} style={{ width: 640, height: 360 }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(resolve, 900)
})
w.__export = async (id: string) => {
  try {
    const r = await renderStillOnWeb({ composition: { id: `p-${id}`, component: VARIANTS[id].C as never, width: 640, height: 360, fps: 30, durationInFrames: 60, defaultProps: {} }, frame: 0, inputProps: {}, imageFormat: 'png' } as never)
    return { ok: true, png: await b64(await (r as { blob: () => Promise<Blob> }).blob()) }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) } }
}
w.__ready = true
