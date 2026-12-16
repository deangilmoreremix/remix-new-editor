/**
 * Technique probes: each one draws the SAME test pattern with one CSS/SVG/Remotion technique applied. fx-main mounts it twice:
 * once in the page (the browser's own rendering = what the live preview shows) and once through @remotion/web-renderer's
 * renderStillOnWeb (what the MP4/PNG export draws). Comparing the two says whether the technique exports.
 */
import React from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { LightLeak } from '@remotion/light-leaks'
import { CameraMotionBlur, Trail } from '@remotion/motion-blur'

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
