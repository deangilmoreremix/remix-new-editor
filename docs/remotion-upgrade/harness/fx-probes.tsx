/**
 * Technique probes: each one draws the SAME test pattern with one CSS/SVG/Remotion technique applied. fx-main mounts it twice:
 * once in the page (the browser's own rendering = what the live preview shows) and once through @remotion/web-renderer's
 * renderStillOnWeb (what the MP4/PNG export draws). Comparing the two says whether the technique exports.
 */
import React from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { LightLeak } from '@remotion/light-leaks'
import { CameraMotionBlur, Trail } from '@remotion/motion-blur'
import { HtmlInCanvas, Solid } from 'remotion'
import { lightLeak } from '@remotion/effects/light-leak'
import { TransitionSeries, linearTiming } from '@remotion/transitions'
import { crossZoom } from '@remotion/transitions/cross-zoom'
import { blurSlide } from '@remotion/transitions/blur-slide'
import { fade as fadePresentation } from '@remotion/transitions/fade'
import { HtmlInCanvasMotionBlur } from '@remotion/motion-blur'
import { blur as blurEffect } from '@remotion/effects/blur'
import { Img } from 'remotion'
import { cornerPin } from '@remotion/effects/corner-pin'
import { tile } from '@remotion/effects/tile'
import { chromaticAberration } from '@remotion/effects/chromatic-aberration'
import { pixelate } from '@remotion/effects/pixelate'
import { scanlines } from '@remotion/effects/scanlines'
import { duotone } from '@remotion/effects/duotone'
import { halftone } from '@remotion/effects/halftone'
import { gridlines } from '@remotion/effects/gridlines'
import { starburst } from '@remotion/effects/starburst'

const W = 640
const H = 360
/** Colorful, texture-free pattern: gradient bands, primary squares, a skin tone, a gray ramp, and text. */
export const Pattern: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <AbsoluteFill style={{ background: 'linear-gradient(90deg,#1e3a8a 0%,#1e3a8a 25%,#059669 25%,#059669 50%,#eab308 50%,#eab308 75%,#dc2626 75%,#dc2626 100%)', ...style }}>
    <div style={{ position: 'absolute', left: 30, top: 30, width: 100, height: 100, background: '#ff0000' }} />
    <div style={{ position: 'absolute', left: 150, top: 30, width: 100, height: 100, background: '#00ff00' }} />
    <div style={{ position: 'absolute', left: 270, top: 30, width: 100, height: 100, background: '#0000ff' }} />
    <div style={{ position: 'absolute', left: 390, top: 30, width: 100, height: 100, background: '#e0ac69' }} />
    <div style={{ position: 'absolute', left: 30, top: 160, width: 460, height: 40, background: 'linear-gradient(90deg,#000,#fff)' }} />
    <div style={{ position: 'absolute', left: 30, top: 220, fontSize: 90, fontWeight: 800, color: '#ffffff', fontFamily: 'sans-serif', lineHeight: 1.1 }}>Aa Fx</div>
    <div style={{ position: 'absolute', left: 400, top: 220, width: 200, height: 110, background: '#111', border: '4px solid #fff' }} />
  </AbsoluteFill>
)

const Wrap: React.FC<{ filter?: string; children?: React.ReactNode; style?: React.CSSProperties }> = ({ filter, children, style }) => (
  <AbsoluteFill style={{ background: '#808080', ...style }}>
    <AbsoluteFill style={{ filter }}>{children ?? <Pattern />}</AbsoluteFill>
  </AbsoluteFill>
)

const Card: React.FC = () => (
  <AbsoluteFill style={{ background: '#808080' }}>
    <div style={{ position: 'absolute', left: 220, top: 90, width: 200, height: 160, borderRadius: 18, background: '#2563eb' }} />
  </AbsoluteFill>
)

const SVG_MASK = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36" viewBox="0 0 64 36" preserveAspectRatio="none"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="0.38" stop-color="#000"/><stop offset="0.98" stop-color="#000" stop-opacity="0"/></radialGradient></defs><rect width="64" height="36" fill="url(#g)"/></svg>')}`
function pngMask(): string {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 144
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(128, 72, 0, 128, 72, 128)
  g.addColorStop(0.38, 'rgba(0,0,0,1)'); g.addColorStop(0.98, 'rgba(0,0,0,0)')
  ctx.save(); ctx.scale(1, 144 / 256); ctx.translate(0, (72 / (144 / 256)) - 128); ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256); ctx.restore()
  return c.toDataURL('image/png')
}
const MaskProbe: React.FC<{ mask: string; composite?: boolean }> = ({ mask, composite }) => (
  <AbsoluteFill style={{ background: '#808080' }}>
    <AbsoluteFill style={{ WebkitMaskImage: mask, maskImage: mask, maskSize: '100% 100%', WebkitMaskSize: '100% 100%', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat', maskPosition: '0% 0%', WebkitMaskPosition: '0% 0%', ...(composite ? { maskComposite: 'intersect', WebkitMaskComposite: 'source-in' } : {}) }}><Pattern /></AbsoluteFill>
  </AbsoluteFill>
)

const Blend: React.FC<{ mode: string }> = ({ mode }) => (
  <AbsoluteFill>
    <Pattern />
    <AbsoluteFill style={{ background: 'linear-gradient(135deg,#ff8800,#2255ff)', mixBlendMode: mode as never }} />
  </AbsoluteFill>
)

/** Hard-coded noise tile drawn by a canvas: a stand-in for film grain that needs no filter. */
const CanvasGrain: React.FC = () => {
  const ref = React.useRef<HTMLCanvasElement>(null)
  React.useLayoutEffect(() => {
    const c = ref.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const img = ctx.createImageData(c.width, c.height)
    let s = 12345
    for (let i = 0; i < img.data.length; i += 4) {
      s = (s * 1664525 + 1013904223) >>> 0
      const v = (s >>> 24) & 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 90
    }
    ctx.putImageData(img, 0, 0)
  }, [])
  return (
    <AbsoluteFill>
      <Pattern />
      <canvas ref={ref} width={W} height={H} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
    </AbsoluteFill>
  )
}

const SvgGrain: React.FC = () => (
  <AbsoluteFill>
    <Pattern />
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
      <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" /><feColorMatrix type="saturate" values="0" /></filter>
      <rect width={W} height={H} filter="url(#grain)" opacity="0.4" />
    </svg>
  </AbsoluteFill>
)

const SvgFilterSplit: React.FC = () => (
  <AbsoluteFill>
    <svg width="0" height="0" style={{ position: 'absolute' }}>
      <filter id="rgbsplit" colorInterpolationFilters="sRGB">
        <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
        <feOffset in="r" dx="8" dy="0" result="ro" />
        <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb" />
        <feBlend in="ro" in2="gb" mode="screen" />
      </filter>
    </svg>
    <AbsoluteFill style={{ filter: 'url(#rgbsplit)' }}><Pattern /></AbsoluteFill>
  </AbsoluteFill>
)

/** RGB split with stacked colored copies of the text: no blend modes and no filters, just offset colored text. */
const TextSplit: React.FC = () => (
  <AbsoluteFill style={{ background: '#101010' }}>
    {[['#ff0000', -6], ['#00ffff', 6]].map(([c, dx]) => (
      <div key={String(c)} style={{ position: 'absolute', left: 40 + (dx as number), top: 120, fontSize: 130, fontWeight: 800, color: c as string, fontFamily: 'sans-serif' }}>Split</div>
    ))}
    <div style={{ position: 'absolute', left: 40, top: 120, fontSize: 130, fontWeight: 800, color: '#fff', fontFamily: 'sans-serif', opacity: 0.9 }}>Split</div>
  </AbsoluteFill>
)

const TextShadowSplit: React.FC = () => (
  <AbsoluteFill style={{ background: '#101010' }}>
    <div style={{ position: 'absolute', left: 40, top: 120, fontSize: 130, fontWeight: 800, color: '#fff', fontFamily: 'sans-serif', textShadow: '-6px 0 #ff0000, 6px 0 #00ffff' }}>Split</div>
  </AbsoluteFill>
)

const MovingBox: React.FC = () => {
  const f = useCurrentFrame()
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: 60 + f * 25, top: 120, width: 120, height: 120, background: '#ff3366', borderRadius: 20 }} />
    </AbsoluteFill>
  )
}
const Moving: React.FC = () => <AbsoluteFill style={{ background: '#222' }}><MovingBox /></AbsoluteFill>

export interface Probe {
  id: string
  label: string
  group: string
  /** Frame to draw (motion probes need movement). */
  frame?: number
  Component: React.FC
  /** The same pattern with nothing applied: the reference an effect must visibly differ from. Defaults to `neutral`. */
  baseline?: string
}

const f = (id: string, label: string, filter: string): Probe => ({ id, label, group: 'css filter', Component: () => <Wrap filter={filter} /> })
const m = (mode: string): Probe => ({ id: `blend-${mode}`, label: `mix-blend-mode: ${mode}`, group: 'blend mode', Component: () => <Blend mode={mode} /> })

export const PROBES: Probe[] = [
  { id: 'neutral', label: 'nothing applied', group: 'reference', Component: () => <Wrap /> },
  f('brightness', 'brightness(1.4)', 'brightness(1.4)'),
  f('contrast', 'contrast(1.5)', 'contrast(1.5)'),
  f('saturate', 'saturate(0.2)', 'saturate(0.2)'),
  f('hue-rotate', 'hue-rotate(90deg)', 'hue-rotate(90deg)'),
  f('grayscale', 'grayscale(1)', 'grayscale(1)'),
  f('sepia', 'sepia(1)', 'sepia(1)'),
  f('invert', 'invert(1)', 'invert(1)'),
  f('blur', 'blur(6px)', 'blur(6px)'),
  { id: 'drop-shadow', label: 'drop-shadow (black) on a card', group: 'css filter', Component: () => <Wrap filter="drop-shadow(0 12px 16px rgba(0,0,0,0.9))"><Card /></Wrap> },
  { id: 'glow', label: 'drop-shadow (colored glow) on a card', group: 'css filter', Component: () => <Wrap filter="drop-shadow(0 0 20px #ffee00)"><Card /></Wrap> },
  { id: 'gradient-multistop', label: 'CSS linear-gradient, 4 smooth stops', group: 'gradient', Component: () => <AbsoluteFill style={{ background: 'linear-gradient(90deg,#1e3a8a,#059669 35%,#eab308 70%,#dc2626)' }} /> },
  { id: 'box-shadow', label: 'box-shadow', group: 'css filter', Component: () => <Wrap><AbsoluteFill style={{ background: '#808080' }}><div style={{ position: 'absolute', left: 200, top: 100, width: 240, height: 160, background: '#fff', boxShadow: '0 20px 40px rgba(0,0,0,0.7)' }} /></AbsoluteFill></Wrap> },
  { id: 'text-shadow', label: 'text-shadow', group: 'css filter', Component: () => <Wrap><AbsoluteFill style={{ background: '#808080' }}><div style={{ position: 'absolute', left: 60, top: 100, fontSize: 120, fontWeight: 800, color: '#fff', fontFamily: 'sans-serif', textShadow: '0 10px 18px rgba(0,0,0,0.9)' }}>Shadow</div></AbsoluteFill></Wrap> },
  { id: 'backdrop-blur', label: 'backdrop-filter: blur', group: 'css filter', Component: () => <AbsoluteFill><Pattern /><div style={{ position: 'absolute', left: 100, top: 60, width: 440, height: 240, backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', background: 'rgba(255,255,255,0.1)' }} /></AbsoluteFill> },
  { id: 'css-radial', label: 'radial-gradient vignette (CSS)', group: 'gradient', Component: () => <AbsoluteFill><Pattern /><AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.75) 100%)' }} /></AbsoluteFill> },
  { id: 'canvas-vignette', label: 'canvas radial vignette (current product path)', group: 'gradient', Component: () => <CanvasVignette /> },
  m('multiply'), m('screen'), m('overlay'), m('soft-light'), m('color-dodge'), m('difference'), m('plus-lighter'),
  { id: 'mask-gradient', label: 'mask-image linear-gradient', group: 'mask', Component: () => <AbsoluteFill style={{ background: '#808080' }}><AbsoluteFill style={{ WebkitMaskImage: 'linear-gradient(90deg,#000 20%,transparent 80%)', maskImage: 'linear-gradient(90deg,#000 20%,transparent 80%)' }}><Pattern /></AbsoluteFill></AbsoluteFill> },
  { id: 'mask-radial', label: 'mask-image radial-gradient (product Soft Masked Image)', group: 'mask', Component: () => <MaskProbe mask="radial-gradient(ellipse at center, #000 38%, rgba(0,0,0,0) 98%)" /> },
  { id: 'mask-svg-url', label: 'mask-image: url(SVG data URI with radialGradient)', group: 'mask', Component: () => <MaskProbe mask={`url("${SVG_MASK}")`} /> },
  { id: 'mask-png-url', label: 'mask-image: url(canvas PNG with radial alpha)', group: 'mask', Component: () => <MaskProbe mask={`url("${pngMask()}")`} /> },
  { id: 'mask-linear-x2', label: 'mask-image: two linear gradients, mask-composite intersect', group: 'mask', Component: () => <MaskProbe mask="linear-gradient(90deg,transparent,#000 30%,#000 70%,transparent), linear-gradient(180deg,transparent,#000 30%,#000 70%,transparent)" composite /> },
  { id: 'clip-circle', label: 'clip-path: circle()', group: 'mask', Component: () => <AbsoluteFill style={{ background: '#808080' }}><AbsoluteFill style={{ clipPath: 'circle(35% at 50% 50%)' }}><Pattern /></AbsoluteFill></AbsoluteFill> },
  { id: 'clip-polygon', label: 'clip-path: polygon()', group: 'mask', Component: () => <AbsoluteFill style={{ background: '#808080' }}><AbsoluteFill style={{ clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }}><Pattern /></AbsoluteFill></AbsoluteFill> },
  { id: 'rounded-clip', label: 'border-radius + overflow hidden', group: 'mask', Component: () => <AbsoluteFill style={{ background: '#808080' }}><div style={{ position: 'absolute', left: 100, top: 40, width: 440, height: 280, borderRadius: 60, overflow: 'hidden' }}><Pattern /></div></AbsoluteFill> },
  { id: 'grain-canvas', label: 'film grain: canvas noise tile', group: 'grain', Component: CanvasGrain },
  { id: 'grain-svg', label: 'film grain: SVG feTurbulence', group: 'grain', Component: SvgGrain },
  { id: 'split-svg-filter', label: 'RGB split: SVG filter (feOffset)', group: 'rgb split', Component: SvgFilterSplit },
  { id: 'split-text-stack', label: 'RGB split: stacked colored text copies', group: 'rgb split', Component: TextSplit },
  { id: 'split-text-shadow', label: 'RGB split: text-shadow offsets', group: 'rgb split', Component: TextShadowSplit },
  { id: 'light-leak', label: '@remotion/light-leaks <LightLeak>', group: 'remotion', frame: 30, Component: () => <AbsoluteFill><Pattern /><LightLeak seed={3} hueShift={30} /></AbsoluteFill> },
  { id: 'motion-still', label: 'motion subject, no blur (reference)', group: 'remotion', frame: 10, Component: Moving },
  { id: 'camera-motion-blur', label: '@remotion/motion-blur <CameraMotionBlur>', group: 'remotion', frame: 10, baseline: 'motion-still', Component: () => <AbsoluteFill style={{ background: '#222' }}><CameraMotionBlur shutterAngle={180} samples={8}><MovingBox /></CameraMotionBlur></AbsoluteFill> },
  { id: 'trail', label: '@remotion/motion-blur <Trail>', group: 'remotion', frame: 10, baseline: 'motion-still', Component: () => <AbsoluteFill style={{ background: '#222' }}><Trail layers={6} lagInFrames={0.5} trailOpacity={0.6}><MovingBox /></Trail></AbsoluteFill> },
]

function CanvasVignette() {
  const ref = React.useRef<HTMLCanvasElement>(null)
  React.useLayoutEffect(() => {
    const c = ref.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const g = ctx.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) / 2)
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.75)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height)
  }, [])
  return (
    <AbsoluteFill>
      <Pattern />
      <canvas ref={ref} width={W} height={H} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
    </AbsoluteFill>
  )
}

// ---- Phase 19 compatibility probes (slice tplfix): 3D transforms, 2D transforms, SVG, gradients, text paint, WebGL ----
const FaceText: React.FC<{ bg: string; label: string; style?: React.CSSProperties }> = ({ bg, label, style }) => (
  <div style={{ position: 'absolute', left: 120, top: 60, width: 400, height: 240, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', font: '800 70px sans-serif', ...style }}>{label}</div>
)
const T3D = (id: string, label: string, Component: React.FC, frame?: number): Probe => ({ id, label, group: '3d', frame, baseline: 't3d-flat', Component })
const FlipCard: React.FC<{ angle: number; persp: 'prop' | 'fn' | 'none'; preserve: boolean }> = ({ angle, persp, preserve }) => (
  <AbsoluteFill style={{ background: '#14141f', ...(persp === 'prop' ? { perspective: 900 } : {}) }}>
    <div style={{ position: 'absolute', inset: 0, ...(preserve ? { transformStyle: 'preserve-3d' } : {}), transform: `${persp === 'fn' ? 'perspective(900px) ' : ''}rotateY(${angle}deg)` }}>
      <FaceText bg="#d97706" label="FRONT" style={{ backfaceVisibility: 'hidden' }} />
      <FaceText bg="#2563eb" label="BACK" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }} />
    </div>
  </AbsoluteFill>
)
const Tf: React.FC<{ transform?: string; origin?: string; extra?: React.CSSProperties }> = ({ transform, origin, extra }) => (
  <AbsoluteFill style={{ background: '#808080' }}><FaceText bg="#16a34a" label="Tf" style={{ transform, transformOrigin: origin, ...extra }} /></AbsoluteFill>
)
const SvgInline: React.FC = () => (
  <AbsoluteFill style={{ background: '#808080' }}>
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <linearGradient id="sg" x1="0" x2="1"><stop offset="0" stopColor="#1e3a8a" /><stop offset="1" stopColor="#dc2626" /></linearGradient>
        <clipPath id="sc"><circle cx="460" cy="120" r="70" /></clipPath>
        <mask id="sm"><rect width="640" height="360" fill="#000" /><circle cx="140" cy="260" r="70" fill="#fff" /></mask>
      </defs>
      <path d="M40 40 L260 40 Q300 120 200 160 L60 150 Z" fill="url(#sg)" stroke="#fff" strokeWidth="6" strokeLinejoin="round" />
      <rect x="380" y="40" width="160" height="160" fill="#eab308" clipPath="url(#sc)" />
      <rect x="40" y="190" width="200" height="140" fill="#0ea5e9" mask="url(#sm)" />
      <text x="300" y="300" fontSize="64" fontWeight="800" fill="#fff" fontFamily="sans-serif">SVG</text>
    </svg>
  </AbsoluteFill>
)
const WebGlCanvas: React.FC = () => {
  const ref = React.useRef<HTMLCanvasElement>(null)
  React.useLayoutEffect(() => {
    const c = ref.current
    const gl = c?.getContext('webgl', { preserveDrawingBuffer: true })
    if (!c || !gl) return
    gl.clearColor(0.1, 0.1, 0.3, 1); gl.clear(gl.COLOR_BUFFER_BIT)
    const mk = (t: number, src: string) => { const sh = gl.createShader(t)!; gl.shaderSource(sh, src); gl.compileShader(sh); return sh }
    const pr = gl.createProgram()!
    gl.attachShader(pr, mk(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 v; void main(){ v=p; gl_Position=vec4(p,0.,1.); }'))
    gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 v; void main(){ gl_FragColor=vec4(v*.5+.5,1.-v.x*.5,1.); }'))
    gl.linkProgram(pr); gl.useProgram(pr)
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.8, -0.8, 0.8, -0.8, 0, 0.8]), gl.STATIC_DRAW)
    const l = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }, [])
  return <AbsoluteFill style={{ background: '#808080' }}><canvas ref={ref} width={400} height={300} style={{ position: 'absolute', left: 120, top: 30, width: 400, height: 300 }} /></AbsoluteFill>
}
const TextPaint: React.FC<{ kind: 'clip' | 'stroke' }> = ({ kind }) => (
  <AbsoluteFill style={{ background: '#222' }}>
    <div style={{ position: 'absolute', left: 40, top: 90, font: '900 120px sans-serif', ...(kind === 'clip' ? { background: 'linear-gradient(90deg,#f43f5e,#facc15)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', WebkitTextFillColor: 'transparent' } : { color: 'transparent', WebkitTextStroke: '4px #fff' }) }}>Paint</div>
  </AbsoluteFill>
)
export const COMPAT_PROBES: Probe[] = [
  T3D('t3d-flat', 'rotateY(0) (reference)', () => <FlipCard angle={0} persp="none" preserve />),
  T3D('t3d-rotate-only', 'rotateY(50deg), no perspective', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'rotateY(50deg)' }} /></AbsoluteFill>),
  T3D('t3d-persp-fn', 'transform: perspective(900px) rotateY(50deg)', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(50deg)' }} /></AbsoluteFill>),
  T3D('t3d-persp-prop', 'perspective: 900px on the parent + child rotateY(50deg)', () => <AbsoluteFill style={{ background: '#14141f', perspective: 900 }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'rotateY(50deg)' }} /></AbsoluteFill>),
  T3D('t3d-flip-prop-50', 'card flip: perspective prop + preserve-3d + faces, 50deg', () => <FlipCard angle={50} persp="prop" preserve />),
  T3D('t3d-flip-prop-155', 'card flip: perspective prop + preserve-3d + faces, 155deg (back face expected)', () => <FlipCard angle={155} persp="prop" preserve />),
  T3D('t3d-flip-fn-50', 'card flip: perspective() in transform + preserve-3d + faces, 50deg', () => <FlipCard angle={50} persp="fn" preserve />),
  T3D('t3d-flip-fn-155', 'card flip: perspective() in transform + faces, 155deg (back face expected)', () => <FlipCard angle={155} persp="fn" preserve />),
  T3D('t3d-flip-none-155', 'card flip: no perspective, 155deg (back face expected)', () => <FlipCard angle={155} persp="none" preserve />),
  T3D('t3d-flip-fn-nopreserve-155', 'card flip: perspective() + faces WITHOUT preserve-3d, 155deg', () => <FlipCard angle={155} persp="fn" preserve={false} />),
  { id: 'tf-2d', label: '2D transform: rotate + skewX + scale', group: 'transform', baseline: 'tf-none', Component: () => <Tf transform="rotate(12deg) skewX(10deg) scale(1.1)" /> },
  { id: 'tf-none', label: 'no transform (reference)', group: 'transform', Component: () => <Tf /> },
  { id: 'tf-origin', label: 'rotate(20deg) about transform-origin: top left', group: 'transform', baseline: 'tf-none', Component: () => <Tf transform="rotate(20deg)" origin="top left" /> },
  { id: 'tf-matrix', label: 'matrix(1, 0.2, -0.3, 1, 30, 10)', group: 'transform', baseline: 'tf-none', Component: () => <Tf transform="matrix(1, 0.2, -0.3, 1, 30, 10)" /> },
  { id: 'tf-individual', label: 'individual rotate / scale / translate properties', group: 'transform', baseline: 'tf-none', Component: () => <Tf extra={{ rotate: '10deg', scale: '1.15', translate: '20px 10px' }} /> },
  { id: 'svg-inline', label: 'inline SVG: path + gradient + stroke, clipPath, mask, text', group: 'svg', Component: SvgInline },
  { id: 'gradient-conic', label: 'CSS conic-gradient', group: 'gradient', Component: () => <AbsoluteFill style={{ background: 'conic-gradient(from 0deg at 50% 50%, #ef4444, #eab308, #22c55e, #3b82f6, #ef4444)' }} /> },
  { id: 'gradient-repeating', label: 'CSS repeating-linear-gradient (hard stripes)', group: 'gradient', Component: () => <AbsoluteFill style={{ background: 'repeating-linear-gradient(45deg,#1e3a8a 0 20px,#eab308 20px 40px)' }} /> },
  { id: 'gradient-radial-2', label: 'CSS radial-gradient, 2 stops', group: 'gradient', Component: () => <AbsoluteFill style={{ background: 'radial-gradient(circle at 30% 40%, #fde047, #7c3aed)' }} /> },
  { id: 'text-bgclip', label: 'gradient text via background-clip: text', group: 'text paint', Component: () => <TextPaint kind="clip" /> },
  { id: 'text-stroke', label: '-webkit-text-stroke outline text', group: 'text paint', Component: () => <TextPaint kind="stroke" /> },
  { id: 'webgl-canvas', label: '<canvas> with a WebGL context (triangle shader)', group: 'canvas', Component: WebGlCanvas },
]
COMPAT_PROBES.push(
  T3D('t3d-bf-single-parent', 'single face, backface hidden, parent rotateY(155)', () => <AbsoluteFill style={{ background: '#14141f' }}><div style={{ position: 'absolute', inset: 0, transform: 'rotateY(155deg)' }}><FaceText bg="#d97706" label="FRONT" style={{ backfaceVisibility: 'hidden' }} /></div></AbsoluteFill>),
  T3D('t3d-bf-single-self', 'single element rotateY(155) with backface hidden on itself', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(155deg)' }} /></AbsoluteFill>),
  T3D('t3d-bf-two-self', 'two sibling elements: own rotateY(155) hidden, and rotateY(335) hidden', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(155deg)' }} /><FaceText bg="#2563eb" label="BACK" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(335deg)' }} /></AbsoluteFill>),
  T3D('t3d-bf-parent-not-flat', 'parent rotateY(155) carries the faces; faces rotateY(0) / rotateY(180)', () => <AbsoluteFill style={{ background: '#14141f' }}><div style={{ position: 'absolute', inset: 0, transform: 'rotateY(155deg)' }}><FaceText bg="#d97706" label="FRONT" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(0deg)' }} /><FaceText bg="#2563eb" label="BACK" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }} /></div></AbsoluteFill>),
)
COMPAT_PROBES.push(
  T3D('t3d-opacity-60', 'perspective() rotateY(60deg) + opacity 0.4 on the same element', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(60deg)', opacity: 0.4 }} /></AbsoluteFill>),
  T3D('t3d-opacity-parent', 'opacity 0.4 on the parent of a perspective() rotateY(60deg) child', () => <AbsoluteFill style={{ background: '#14141f' }}><div style={{ position: 'absolute', inset: 0, opacity: 0.4 }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(60deg)' }} /></div></AbsoluteFill>),
  T3D('t3d-opacity-bg-alpha', 'rgba background alpha 0.4 instead of opacity, perspective() rotateY(60deg)', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="rgba(217,119,6,0.4)" label="FRONT" style={{ transform: 'perspective(900px) rotateY(60deg)' }} /></AbsoluteFill>),
  T3D('t3d-opacity-95', 'perspective() rotateY(85deg) + opacity 0.4', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(85deg)', opacity: 0.4 }} /></AbsoluteFill>),
)
COMPAT_PROBES.push(
  T3D('t3d-95-noop', 'perspective() rotateY(85deg), no opacity', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(85deg)' }} /></AbsoluteFill>),
  T3D('t3d-75-op', 'perspective() rotateY(75deg), opacity 0.8', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(75deg)', opacity: 0.8 }} /></AbsoluteFill>),
  T3D('t3d-75-noop', 'perspective() rotateY(75deg), no opacity', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(75deg)' }} /></AbsoluteFill>),
  T3D('t3d-neg-75', 'perspective() rotateY(-75deg), no opacity', () => <AbsoluteFill style={{ background: '#14141f' }}><FaceText bg="#d97706" label="FRONT" style={{ transform: 'perspective(900px) rotateY(-75deg)' }} /></AbsoluteFill>),
)
PROBES.push(...COMPAT_PROBES)

// Slice docsapi: the official `@remotion/effects` pipeline (canvas effects), which the product does not use. Probed so the docs review can
// say whether it exports through the web renderer in this browser. `effect-*-baseline` is the same scene with no effect.
PROBES.push(
  { id: 'effect-lightleak-solid', label: '@remotion/effects lightLeak() on a <Solid> over the pattern', group: 'effects', baseline: 'effect-solid-baseline', frame: 30, Component: () => <AbsoluteFill><Pattern /><Solid color="#000000" width={640} height={360} effects={[lightLeak({ seed: 3, progress: 0.5 })]} style={{ mixBlendMode: 'screen' }} /></AbsoluteFill> },
  { id: 'effect-solid-baseline', label: 'the same <Solid> with no effect (reference)', group: 'effects', frame: 30, Component: () => <AbsoluteFill><Pattern /><Solid color="#000000" width={640} height={360} style={{ mixBlendMode: 'screen' }} /></AbsoluteFill> },
  { id: 'effect-blur-htmlincanvas', label: '@remotion/effects blur(8) on <HtmlInCanvas> wrapping the pattern', group: 'effects', baseline: 'effect-hic-baseline', frame: 30, Component: () => <HtmlInCanvas width={640} height={360} effects={[blurEffect({ radius: 8 })]}><Pattern /></HtmlInCanvas> },
  { id: 'effect-hic-baseline', label: '<HtmlInCanvas> with no effect (reference)', group: 'effects', frame: 30, Component: () => <HtmlInCanvas width={640} height={360}><Pattern /></HtmlInCanvas> },
)

// Slice docsapi: the HTML-in-canvas flavoured official transitions and motion blur (docs mark them "HTML-in-canvas"), against the plain `fade()`.
const TransScene: React.FC<{ presentation: never }> = ({ presentation }) => (
  <TransitionSeries>
    <TransitionSeries.Sequence durationInFrames={40}><AbsoluteFill><Pattern /></AbsoluteFill></TransitionSeries.Sequence>
    <TransitionSeries.Transition presentation={presentation} timing={linearTiming({ durationInFrames: 20 })} />
    <TransitionSeries.Sequence durationInFrames={40}><AbsoluteFill style={{ background: '#7c3aed', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 80, fontWeight: 800, fontFamily: 'sans-serif' }}>NEXT</AbsoluteFill></TransitionSeries.Sequence>
  </TransitionSeries>
)
const DocsMovingBox: React.FC = () => { const f = useCurrentFrame(); return <div style={{ position: 'absolute', left: 40 + f * 8, top: 120, width: 120, height: 120, background: '#ff6b6b' }} /> }
PROBES.push(
  { id: 'trans-fade-official', label: 'official fade() transition mid-way (plain DOM presentation)', group: 'transitions', frame: 30, Component: () => <TransScene presentation={fadePresentation() as never} /> },
  { id: 'trans-crosszoom-official', label: 'official crossZoom() transition mid-way (HTML-in-canvas presentation)', group: 'transitions', baseline: 'trans-fade-official', frame: 30, Component: () => <TransScene presentation={crossZoom() as never} /> },
  { id: 'trans-blurslide-official', label: 'official blurSlide() transition mid-way (HTML-in-canvas presentation)', group: 'transitions', baseline: 'trans-fade-official', frame: 30, Component: () => <TransScene presentation={blurSlide() as never} /> },
  { id: 'motionblur-hic', label: '@remotion/motion-blur HtmlInCanvasMotionBlur on a moving box', group: 'motion blur', baseline: 'motionblur-none', frame: 20, Component: () => <AbsoluteFill style={{ background: '#222' }}><HtmlInCanvasMotionBlur width={640} height={360} samples={8} shutterAngle={180}><DocsMovingBox /></HtmlInCanvasMotionBlur></AbsoluteFill> },
  { id: 'motionblur-none', label: 'the same moving box without motion blur (reference)', group: 'motion blur', frame: 20, Component: () => <AbsoluteFill style={{ background: '#222' }}><DocsMovingBox /></AbsoluteFill> },
)
// ---- slice designs2: probes behind the remaining >5% preview-vs-export designs ----
const IMG = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#2563eb"/><text x="50%" y="55%" font-size="100" fill="#fff" text-anchor="middle" font-family="sans-serif" font-weight="700">IMG</text></svg>')}`
const OpCard: React.FC<{ style?: React.CSSProperties; child?: 'img' | 'div' | 'none' | 'text'; wrapStyle?: React.CSSProperties }> = ({ style, child = 'img', wrapStyle }) => (
  <AbsoluteFill style={{ background: '#101820', ...wrapStyle }}>
    <div style={{ position: 'absolute', left: 120, top: 50, width: 400, height: 260, background: 'linear-gradient(135deg,#d9ff00,#778c00)', borderRadius: 14, opacity: 0.5, ...style }}>
      {child === 'img' && <img src={IMG} style={{ position: 'absolute', left: '14%', top: '14%', width: '72%', height: '72%', objectFit: 'cover' }} />}
      {child === 'div' && <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg,#e1ff33,#d9ff00)' }}><img src={IMG} style={{ position: 'absolute', left: '14%', top: '14%', width: '72%', height: '72%' }} /></div>}
      {child === 'text' && <div style={{ position: 'absolute', left: 30, top: 100, fontSize: 80, fontWeight: 800, color: '#fff', fontFamily: 'sans-serif' }}>Text</div>}
    </div>
  </AbsoluteFill>
)
const Mark: React.FC = () => <div aria-hidden style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, mixBlendMode: 'multiply', pointerEvents: 'none' }} />
const OpCardM: React.FC<{ style?: React.CSSProperties; child?: 'img' | 'div' }> = ({ style, child = 'img' }) => (
  <AbsoluteFill style={{ background: '#101820' }}>
    <div style={{ position: 'absolute', left: 120, top: 50, width: 400, height: 260, background: 'linear-gradient(135deg,#d9ff00,#778c00)', borderRadius: 14, opacity: 0.5, ...style }}>
      <Mark />
      {child === 'img' && <img src={IMG} style={{ position: 'absolute', left: '14%', top: '14%', width: '72%', height: '72%', objectFit: 'cover' }} />}
      {child === 'div' && <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg,#e1ff33,#d9ff00)' }}><img src={IMG} style={{ position: 'absolute', left: '14%', top: '14%', width: '72%', height: '72%' }} /></div>}
    </div>
  </AbsoluteFill>
)
const D2: Probe[] = [
  { id: 'd2-mark-ovh-img', label: 'opacity .5 + overflow hidden + img child + group marker (invisible multiply child)', group: 'designs2', Component: () => <OpCardM style={{ overflow: 'hidden' }} child="img" /> },
  { id: 'd2-mark-ovh-div', label: 'opacity .5 + overflow hidden + div+img child + group marker', group: 'designs2', Component: () => <OpCardM style={{ overflow: 'hidden' }} child="div" /> },
  { id: 'd2-mark-scale-ovh-img', label: 'opacity .5 + scale + overflow hidden + img + group marker', group: 'designs2', Component: () => <OpCardM style={{ overflow: 'hidden', transform: 'scale(0.9)' }} child="img" /> },
  { id: 'd2-op-ovh-img', label: 'opacity .5 + overflow hidden + radius + img child', group: 'designs2', Component: () => <OpCard style={{ overflow: 'hidden' }} child="img" /> },
  { id: 'd2-op-ovh-div', label: 'opacity .5 + overflow hidden + div(gradient)+img child', group: 'designs2', Component: () => <OpCard style={{ overflow: 'hidden' }} child="div" /> },
  { id: 'd2-op-noovh-img', label: 'opacity .5, no overflow, img child', group: 'designs2', Component: () => <OpCard child="img" /> },
  { id: 'd2-op-scale-ovh-img', label: 'opacity .5 + scale + overflow hidden + img', group: 'designs2', Component: () => <OpCard style={{ overflow: 'hidden', transform: 'scale(0.9)' }} child="img" /> },
  { id: 'd2-op-scale-ovh-text', label: 'opacity .5 + scale + overflow hidden + text child', group: 'designs2', Component: () => <OpCard style={{ overflow: 'hidden', transform: 'scale(0.9)' }} child="text" /> },
  { id: 'd2-op-none', label: 'opacity .5, no child', group: 'designs2', Component: () => <OpCard child="none" /> },
]
const Scan: React.FC<{ kind: 'css' | 'svg' | 'grad' | 'rects' | 'bands' }> = ({ kind }) => (
  <AbsoluteFill style={{ background: 'linear-gradient(90deg,#1e3a8a,#059669,#eab308,#dc2626)' }}>
    {kind === 'css' && <AbsoluteFill style={{ background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.32) 0px, rgba(0,0,0,0.32) 2px, transparent 2px, transparent 5px)', mixBlendMode: 'multiply', opacity: 3 > 2 ? 1 : 0.32 }} />}
    {kind === 'svg' && (
      <AbsoluteFill style={{ mixBlendMode: 'multiply' }}>
        <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
          <defs><pattern id="scan" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="translate(0 0)"><rect x="0" y="3" width="5" height="2" fill="rgba(0,0,0,0.32)" /></pattern></defs>
          <rect width="100%" height="100%" fill="url(#scan)" />
        </svg>
      </AbsoluteFill>
    )}
    {kind === 'rects' && (
      <AbsoluteFill style={{ mixBlendMode: 'multiply' }}>
        <svg width={640} height={360} viewBox="0 0 640 360" style={{ position: 'absolute', inset: 0 }}>
          {Array.from({ length: 72 }, (_, i) => <rect key={i} x={0} y={360 - 5 * i - 2} width={640} height={2} fill="rgba(0,0,0,0.32)" />)}
        </svg>
      </AbsoluteFill>
    )}
    {kind === 'bands' && (
      <AbsoluteFill style={{ mixBlendMode: 'multiply', background: `linear-gradient(0deg, ${Array.from({ length: 72 }, (_, i) => `rgba(0,0,0,0.32) ${(i * 5 / 360 * 100).toFixed(4)}%, rgba(0,0,0,0.32) ${((i * 5 + 2) / 360 * 100).toFixed(4)}%, rgba(0,0,0,0) ${((i * 5 + 2) / 360 * 100).toFixed(4)}%, rgba(0,0,0,0) ${(((i + 1) * 5) / 360 * 100).toFixed(4)}%`).join(', ')})` }} />
    )}
  </AbsoluteFill>
)
const Vig: React.FC<{ kind: 'css' | 'box' }> = ({ kind }) => (
  <AbsoluteFill style={{ background: '#e5e7eb' }}>
    {kind === 'css' && <AbsoluteFill style={{ background: 'radial-gradient(ellipse 78% 72% at 50% 48%, transparent 52%, rgba(0,0,0,0.72) 100%)' }} />}
    {kind === 'box' && (
      <AbsoluteFill style={{ overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: '-28%', top: '-24%', width: '156%', height: '144%', background: `radial-gradient(ellipse, rgba(0,0,0,0) ${0.52 * 100 / Math.SQRT2}%, rgba(0,0,0,0.72) ${100 / Math.SQRT2}%)` }} />
      </AbsoluteFill>
    )}
  </AbsoluteFill>
)
D2.push(
  { id: 'd2-scan-rects', label: 'svg rects scanlines (multiply)', group: 'designs2', Component: () => <Scan kind="rects" /> },
  { id: 'd2-scan-bands', label: 'hard-stop linear-gradient bands scanlines', group: 'designs2', Component: () => <Scan kind="bands" /> },
  { id: 'd2-scan-css', label: 'repeating-linear-gradient scanlines (multiply)', group: 'designs2', Component: () => <Scan kind="css" /> },
  { id: 'd2-scan-svg', label: 'svg pattern scanlines (multiply)', group: 'designs2', Component: () => <Scan kind="svg" /> },
  { id: 'd2-vig-css', label: 'radial-gradient(ellipse 78% 72% at 50% 48%) vignette', group: 'designs2', Component: () => <Vig kind="css" /> },
  { id: 'd2-vig-box', label: 'the same vignette as a centred gradient in a moved percent box', group: 'designs2', Component: () => <Vig kind="box" /> },
)
const GText: React.FC<{ shadow?: string; fill?: string; extra?: React.CSSProperties }> = ({ shadow, fill = 'transparent', extra }) => (
  <AbsoluteFill style={{ background: '#1a2210', alignItems: 'center', justifyContent: 'center', display: 'flex' }}>
    <span style={{ fontSize: 90, fontWeight: 800, fontFamily: 'sans-serif', color: '#ffffff', backgroundImage: 'linear-gradient(100deg, #ffffff 0%, #ffffff 20%, #28c98b 38%, #ffffff 56%, #ffffff 100%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: fill, textShadow: shadow, ...extra }}>SAME DAY</span>
  </AbsoluteFill>
)
D2.push(
  { id: 'd2-gt-plain', label: 'gradient text (clip + transparent fill), no shadow', group: 'designs2', Component: () => <GText /> },
  { id: 'd2-gt-shadow', label: 'gradient text + text-shadow 0 0 16px accent33', group: 'designs2', Component: () => <GText shadow="0 0 16px #28c98b55" /> },
  { id: 'd2-gt-shadow-solid', label: 'solid white text + the same text-shadow', group: 'designs2', Component: () => <GText shadow="0 0 16px #28c98b55" fill="#ffffff" extra={{ backgroundImage: 'none' }} /> },
)
PROBES.push(...D2)

// ---- Slice designs4: how does the web renderer apply opacity to an <svg> element? (cause of the camera-shake / thinking-bubble differences) ----
const SvgOp: React.FC<{ mode: 'svg' | 'g' | 'stroke' | 'div' | 'svgTransform' | 'svgNoChild' }> = ({ mode }) => {
  const o = 0.5
  const body = (
    <>
      <rect x={40} y={40} width={160} height={120} fill="#000" />
      <circle cx={300} cy={100} r={60} fill="#000" />
      <line x1={400} y1={40} x2={600} y2={160} stroke="#000" strokeWidth={12} />
    </>
  )
  const wrap = (kids: React.ReactNode, style?: React.CSSProperties) => <svg width={640} height={360} viewBox="0 0 640 360" style={{ position: 'absolute', inset: 0, ...style }}>{kids}</svg>
  return (
    <AbsoluteFill style={{ background: '#ffffff' }}>
      {mode === 'svg' && wrap(body, { opacity: o })}
      {mode === 'svgTransform' && wrap(body, { opacity: o, transform: 'translateY(10px)' })}
      {mode === 'g' && wrap(<g opacity={o}>{body}</g>)}
      {mode === 'stroke' && wrap(<g fillOpacity={o} strokeOpacity={o}>{body}</g>)}
      {mode === 'div' && <div style={{ position: 'absolute', inset: 0, opacity: o }}>{wrap(body)}</div>}
      {mode === 'svgNoChild' && wrap(<rect x={40} y={40} width={160} height={120} fill="#000" />, { opacity: o })}
    </AbsoluteFill>
  )
}
PROBES.push(
  { id: 'd4-svgop-svg', label: 'svg element opacity .5 (rect+circle+line, black on white)', group: 'designs4', Component: () => <SvgOp mode="svg" /> },
  { id: 'd4-svgop-svg-transform', label: 'svg element opacity .5 + translateY', group: 'designs4', Component: () => <SvgOp mode="svgTransform" /> },
  { id: 'd4-svgop-g', label: 'g opacity .5 wrapping the same shapes', group: 'designs4', Component: () => <SvgOp mode="g" /> },
  { id: 'd4-svgop-strokeop', label: 'fill-opacity / stroke-opacity .5 on a g', group: 'designs4', Component: () => <SvgOp mode="stroke" /> },
  { id: 'd4-svgop-div', label: 'div opacity .5 wrapping the svg', group: 'designs4', Component: () => <SvgOp mode="div" /> },
  { id: 'd4-svgop-single', label: 'svg element opacity .5, one rect only', group: 'designs4', Component: () => <SvgOp mode="svgNoChild" /> },
)

// Slice final1: official `@remotion/effects` beyond lightLeak, applied to a PICTURE (<Img effects>) and drawn by generators on a <Solid>.
const FXO_PIC = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g"><stop offset="0" stop-color="#1e3a8a"/><stop offset="0.33" stop-color="#059669"/><stop offset="0.66" stop-color="#eab308"/><stop offset="1" stop-color="#dc2626"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><rect x="30" y="30" width="100" height="100" fill="#ff0000"/><rect x="150" y="30" width="100" height="100" fill="#00ff00"/><rect x="270" y="30" width="100" height="100" fill="#0000ff"/><rect x="390" y="30" width="100" height="100" fill="#e0ac69"/><rect x="30" y="160" width="460" height="40" fill="#808080"/><text x="30" y="300" font-size="90" font-weight="800" font-family="sans-serif" fill="#fff">Aa Fx</text><circle cx="520" cy="270" r="60" fill="#111" stroke="#fff" stroke-width="6"/></svg>')
const fxoImg = (effects?: any[]) => () => <AbsoluteFill style={{ background: '#808080' }}><Img src={FXO_PIC} style={{ width: '100%', height: '100%' }} effects={effects} /></AbsoluteFill>
PROBES.push(
  { id: 'fxo-baseline', label: '<Img> with no effect (reference)', group: 'effects', frame: 30, Component: fxoImg() },
  { id: 'fxo-cornerpin', label: 'cornerPin: picture tilted in perspective', group: 'effects', baseline: 'fxo-baseline', frame: 30, Component: fxoImg([cornerPin({ topLeft: [0.12, 0.08], topRight: [0.95, 0], bottomRight: [0.88, 1], bottomLeft: [0.02, 0.92] })]) },
  { id: 'fxo-tile', label: 'tile on the picture', group: 'effects', baseline: 'fxo-baseline', frame: 30, Component: fxoImg([tile()]) },
  { id: 'fxo-chromatic', label: 'chromaticAberration(amount 10)', group: 'effects', baseline: 'fxo-baseline', frame: 30, Component: fxoImg([chromaticAberration({ amount: 10, angle: 0 })]) },
  { id: 'fxo-pixelate', label: 'pixelate(blockSize 16)', group: 'effects', baseline: 'fxo-baseline', frame: 30, Component: fxoImg([pixelate({ blockSize: 16 })]) },
  { id: 'fxo-scanlines', label: 'scanlines(amount 0.5, spacing 6, thickness 3)', group: 'effects', baseline: 'fxo-baseline', frame: 30, Component: fxoImg([scanlines({ amount: 0.5, spacing: 6, thickness: 3 })]) },
  { id: 'fxo-duotone', label: 'duotone(indigo to amber)', group: 'effects', baseline: 'fxo-baseline', frame: 30, Component: fxoImg([duotone({ darkColor: '#1e1b4b', lightColor: '#fde68a', threshold: 0.5 })]) },
  { id: 'fxo-halftone', label: 'halftone(dot 10)', group: 'effects', baseline: 'fxo-baseline', frame: 30, Component: fxoImg([halftone({ dotSize: 10, dotSpacing: 10 })]) },
  { id: 'fxo-gridlines', label: 'gridlines generator on a <Solid>', group: 'effects', baseline: 'fxo-solid-baseline', frame: 30, Component: () => <AbsoluteFill><Pattern /><Solid color="#000000" width={640} height={360} effects={[gridlines({ gridSize: 48, lineWidth: 2, lineColor: '#ffffff' })]} style={{ mixBlendMode: 'screen' }} /></AbsoluteFill> },
  { id: 'fxo-starburst', label: 'starburst generator on a <Solid>', group: 'effects', baseline: 'fxo-solid-baseline', frame: 30, Component: () => <AbsoluteFill><Pattern /><Solid color="#000000" width={640} height={360} effects={[starburst({ rays: 16, colors: ['#ffffff', '#000000'], rotation: 10 })]} style={{ mixBlendMode: 'screen', opacity: 0.5 }} /></AbsoluteFill> },
  { id: 'fxo-solid-baseline', label: 'pattern + black <Solid> with no effect', group: 'effects', frame: 30, Component: () => <AbsoluteFill><Pattern /><Solid color="#000000" width={640} height={360} style={{ mixBlendMode: 'screen' }} /></AbsoluteFill> },
)

// ---- Slice final2: why does the renderer blur an element that also has opacity sqrt(2) times wider (logo-blur-reveal)? Blur 12px on a white square on black. ----
const BlurOp: React.FC<{ opacity?: number; isolate?: boolean; scale?: number; blur?: number }> = ({ opacity, isolate, scale, blur }) => (
  <AbsoluteFill style={{ background: '#000' }}>
    <div style={{ position: 'absolute', left: 220, top: 100, width: 200, height: 160, background: '#fff', filter: `blur(${blur ?? 12}px)`, ...(opacity !== undefined ? { opacity } : null), ...(isolate ? { isolation: 'isolate' } : null), ...(scale ? { transform: `scale(${scale})` } : null) }} />
  </AbsoluteFill>
)
PROBES.push(
  { id: 'f2-blur-plain', label: 'blur 12px only', group: 'final2', Component: () => <BlurOp /> },
  { id: 'f2-blur-opacity1', label: 'blur 12px + opacity 1 (computed 1)', group: 'final2', Component: () => <BlurOp opacity={1} /> },
  { id: 'f2-blur-opacity', label: 'blur 12px + opacity .99', group: 'final2', Component: () => <BlurOp opacity={0.99} /> },
  { id: 'f2-blur-isolate', label: 'blur 12px + isolation:isolate', group: 'final2', Component: () => <BlurOp isolate /> },
  { id: 'f2-blur-scale', label: 'blur 12px + scale 1.5', group: 'final2', Component: () => <BlurOp scale={1.5} /> },
  { id: 'f2-blur-scale-opacity', label: 'blur 12px + scale 1.5 + opacity .99', group: 'final2', Component: () => <BlurOp scale={1.5} opacity={0.99} /> },
  { id: 'f2-blur18-scale', label: 'blur 18px + scale 1.5 (what the preview draws for blur 12 at scale 1.5, after one scale)', group: 'final2', Component: () => <BlurOp scale={1.5} blur={18} /> },
  { id: 'f2-blur18-scale-opacity', label: 'blur 18px + scale 1.5 + opacity .99', group: 'final2', Component: () => <BlurOp scale={1.5} blur={18} opacity={0.99} /> },
  { id: 'f2-blur18-opacity', label: 'blur 18px + opacity .99', group: 'final2', Component: () => <BlurOp blur={18} opacity={0.99} /> },
)

// final2: the same blur on a TEXT element inside a flex-centred AbsoluteFill (the logo-blur-reveal structure), to see where the extra sqrt(2) comes from.
const BlurText: React.FC<{ opacity?: number; scale?: number; group?: boolean }> = ({ opacity, scale, group }) => (
  <AbsoluteFill style={{ background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ filter: 'blur(12px)', ...(opacity !== undefined ? { opacity } : null), ...(scale ? { transform: `scale(${scale})` } : null), color: '#fff', fontSize: 260, fontWeight: 900, lineHeight: 1, fontFamily: 'Arial, sans-serif' }}>
      {group ? <div style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, mixBlendMode: 'multiply' }} /> : null}I
    </div>
  </AbsoluteFill>
)
PROBES.push(
  { id: 'f2-text-blur', label: 'blur 12px on big text I', group: 'final2', Component: () => <BlurText /> },
  { id: 'f2-text-blur-opacity', label: 'blur 12px + opacity .99 on text', group: 'final2', Component: () => <BlurText opacity={0.99} /> },
  { id: 'f2-text-blur-opacity-group', label: 'blur 12px + opacity .99 + ExportGroupMarker on text', group: 'final2', Component: () => <BlurText opacity={0.99} group /> },
  { id: 'f2-text-blur-op30', label: 'blur 12px + opacity .3 on text', group: 'final2', Component: () => <BlurText opacity={0.3} /> },
  { id: 'f2-text-blur-op30-scale', label: 'blur 12px + opacity .3 + scale 1.05 on text', group: 'final2', Component: () => <BlurText opacity={0.3} scale={1.05} /> },
)

// final2: gradient to `transparent` (rgba(0,0,0,0)): a browser interpolates premultiplied (stays the same hue, only fades); a canvas gradient does not.
PROBES.push(
  { id: 'f2-grad-transparent', label: 'linear-gradient(90deg, red, transparent) over white', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#fff' }}><div style={{ position: 'absolute', inset: 40, backgroundImage: 'linear-gradient(90deg, #ff0000, transparent)' }} /></AbsoluteFill> },
  { id: 'f2-grad-transparent-fixed', label: 'linear-gradient(90deg, red, rgba(255,0,0,0)) over white', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#fff' }}><div style={{ position: 'absolute', inset: 40, backgroundImage: 'linear-gradient(90deg, #ff0000, rgba(255,0,0,0))' }} /></AbsoluteFill> },
  { id: 'f2-radial-transparent', label: 'radial-gradient(circle, #28c98b, transparent 70%) over white', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#fff' }}><div style={{ position: 'absolute', inset: 40, backgroundImage: 'radial-gradient(circle, #28c98b, transparent 70%)' }} /></AbsoluteFill> },
)
PROBES.push(
  { id: 'f2-radial-fixed', label: 'radial-gradient(circle, #28c98b, rgba(40,201,139,0) 70%)', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#fff' }}><div style={{ position: 'absolute', inset: 40, backgroundImage: 'radial-gradient(circle, #28c98b, rgba(40,201,139,0) 70%)' }} /></AbsoluteFill> },
  { id: 'f2-radial-ellipse', label: 'radial-gradient(#28c98b, rgba(40,201,139,0) 70%) default ellipse farthest-corner', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#fff' }}><div style={{ position: 'absolute', inset: 40, backgroundImage: 'radial-gradient(#28c98b, rgba(40,201,139,0) 70%)' }} /></AbsoluteFill> },
)
PROBES.push(
  { id: 'f2-grad-black30', label: 'linear-gradient(180deg, #c050a0 0%, rgba(0,0,0,.3) 100%) over #222', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#222244' }}><div style={{ position: 'absolute', inset: 40, backgroundImage: 'linear-gradient(180deg, #c050a0 0%, rgba(0,0,0,0.3) 100%)' }} /></AbsoluteFill> },
  { id: 'f2-grad-black30-op', label: 'same + opacity .9 + highlight overlay', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#222244' }}><div style={{ position: 'absolute', inset: 40, opacity: 0.9, backgroundImage: 'linear-gradient(180deg, #c050a0 0%, rgba(0,0,0,0.3) 100%)', boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}><div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0) 25%)' }} /></div></AbsoluteFill> },
)
PROBES.push(
  { id: 'f2-bgcolor-under-grad', label: 'background-color #c050a0 under a gradient that ends at rgba(0,0,0,.3)', group: 'final2', Component: () => <AbsoluteFill style={{ background: '#222244' }}><div style={{ position: 'absolute', inset: 40, backgroundColor: '#c050a0', backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.25) 0%, rgba(0,0,0,0.3) 100%)' }} /></AbsoluteFill> },
)

// final2: mg:17a91a44 ("Type emphasis animation") exported blank. Same structure, one switch at a time.
const TypeEmph: React.FC<{ will?: boolean; tx?: string; vis?: boolean; filter?: string; shadow?: boolean }> = ({ will = true, tx = 'translateX(-0%)', vis = true, filter = 'none', shadow = true }) => (
  <AbsoluteFill style={{ background: '#1e3a3a' }}>
    <div style={{ position: 'absolute', top: 0, left: 0, width: 800, height: 450, transform: 'scale(0.8)', transformOrigin: 'top left' }}>
      <div style={{ transform: tx, filter, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', padding: '30px', ...(will ? { willChange: 'transform, filter' } : null) }}>
        <div style={{ lineHeight: 1.0 }}>{['Quit', 'Chasing'].map((w, i) => <span key={i} style={{ visibility: vis ? 'visible' : 'visible', fontSize: '90px', fontWeight: 900, color: '#ff77ee', ...(shadow ? { textShadow: '3px 4px 6px rgba(0,0,0,0.6)' } : null) }}>{w + '\u00A0'}</span>)}</div>
      </div>
    </div>
  </AbsoluteFill>
)
PROBES.push(
  { id: 'f2-te-full', label: 'type emphasis: will-change + translateX(-0%) + shadow', group: 'final2', Component: () => <TypeEmph /> },
  { id: 'f2-te-nowill', label: 'no will-change', group: 'final2', Component: () => <TypeEmph will={false} /> },
  { id: 'f2-te-tx0', label: 'translateX(0%) instead of -0%', group: 'final2', Component: () => <TypeEmph tx="translateX(0%)" /> },
  { id: 'f2-te-noshadow', label: 'no text-shadow', group: 'final2', Component: () => <TypeEmph shadow={false} /> },
)

// final2: hand-drawn chart templates draw a paper grain: <svg style="opacity .38; mix-blend-mode: multiply"> with <rect filter="url(#grain)"> (feTurbulence).
const Grain: React.FC<{ blend?: boolean; opacity?: number; overSvgStyle?: React.CSSProperties }> = ({ blend = true, opacity = 0.38 }) => (
  <AbsoluteFill style={{ background: '#ece6d8' }}>
    <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity, ...(blend ? { mixBlendMode: 'multiply' } : null) }}>
      <defs><filter id="gr_probe"><feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" stitchTiles="stitch" /></filter></defs>
      <rect width="100%" height="100%" filter="url(#gr_probe)" />
    </svg>
  </AbsoluteFill>
)
PROBES.push(
  { id: 'f2-grain-multiply', label: 'grain svg: opacity .38 + multiply', group: 'final2', Component: () => <Grain /> },
  { id: 'f2-grain-noblend', label: 'grain svg: opacity .38, no blend', group: 'final2', Component: () => <Grain blend={false} /> },
  { id: 'f2-grain-op1-multiply', label: 'grain svg: opacity 1 + multiply', group: 'final2', Component: () => <Grain opacity={1} /> },
)
