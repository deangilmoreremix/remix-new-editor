/**
 * Lower thirds from the Timeline Editor's Animations library (HyperFrames `lt-*` blocks), drawn natively so they work in the free,
 * in-browser personalization preview and MP4 export. The look, layout and entrance timing follow the HyperFrames originals
 * (heygen-com/hyperframes, Apache-2.0); the animation is driven by the Remotion frame instead of GSAP, so no sandbox is needed.
 * The designs stay on screen once they are in (the layer's own length decides when they leave).
 */

import React from 'react'
import { DesignStage, pickColor, slotValue, truncateText, type DesignAdapterProps } from './shared'
import { useWebExportCompat } from './webExportCompat/compat'

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

// Plain math easing (no `remotion` helpers), so the module has nothing to evaluate at import time.
type Ease = (x: number) => number
const cubicOut: Ease = (x) => 1 - Math.pow(1 - x, 3)
const quadOut: Ease = (x) => 1 - (1 - x) * (1 - x)
const quartOut: Ease = (x) => 1 - Math.pow(1 - x, 4)
const backOut = (s: number): Ease => (x) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2)

/** 0..1 progress of an entrance that starts at `at` seconds and lasts `dur` seconds, eased. */
const prog = (t: number, at: number, dur: number, ease: Ease = cubicOut) => ease(clamp01((t - at) / dur))
const lerp = (from: number, to: number, p: number) => from + (to - from) * p

type Look = {
  name: string
  role: string
  accent: string
  text: string
  t: number
}

/** The width these layouts are drawn for; other compositions scale from it. */
const DESIGN_WIDTH = 1920

const NAME_MAX = 26
const ROLE_MAX = 40

/** The widest a name may run, in design pixels: the lower-third's left margin and padding are already taken off 1920. */
const NAME_FIT_WIDTH = 1500

/**
 * A font size that keeps `text` inside `maxWidth`. Text cannot be measured while a frame is built, so the width is estimated from
 * per-letter advances (wide capitals such as W and M, narrow ones such as i and l); it errs on the wide side so a long name shrinks
 * instead of being clipped. A short name keeps the design's own size.
 */
export function fitFontSize(text: string, base: number, maxWidth: number = NAME_FIT_WIDTH, uppercase = false, weight = 800): number {
  const bold = weight >= 700 ? 1.06 : 1
  let em = 0
  for (const raw of text) {
    const ch = uppercase ? raw.toUpperCase() : raw
    if (ch === ' ') em += 0.3
    else if ('WM'.includes(ch)) em += 1.0
    else if ('ilIjt.,:;\'!|'.includes(ch)) em += 0.32
    else if (ch >= 'A' && ch <= 'Z') em += 0.76
    else if ('mw'.includes(ch)) em += 0.9
    else em += 0.58
  }
  const width = em * base * bold
  return width > maxWidth ? Math.max(24, Math.floor((base * maxWidth) / width)) : base
}

const wrap = (style: React.CSSProperties): React.CSSProperties => ({ position: 'absolute', whiteSpace: 'nowrap', ...style })
const shadow = '0 2px 22px rgba(0,0,0,.5)'

function look(props: DesignAdapterProps, fallbackAccent: string): Look {
  const name = truncateText(slotValue(props, 'businessName') || slotValue(props, 'headline'), NAME_MAX)
  const role = truncateText(slotValue(props, 'offer') || slotValue(props, 'cta'), ROLE_MAX)
  return {
    name,
    role,
    accent: pickColor([props.colors?.accent, props.colors?.primary], fallbackAccent),
    text: pickColor([props.color, props.colors?.text], '#ffffff'),
    t: props.frame / Math.max(1, props.fps),
  }
}

/** HyperFrames' pale and dark card colours are part of each design's look, not brand colours. */
const INK = '#141518'

type Variant = (l: Look) => React.ReactElement

const CleanBar: Variant = (l) => {
  const wipe = prog(l.t, 0.1, 0.55)
  return (
    <div style={wrap({ left: 120, bottom: 110, display: 'flex', borderRadius: 16, overflow: 'hidden', boxShadow: '0 14px 44px rgba(15,17,21,.18)', clipPath: `inset(0 ${100 - wipe * 100}% 0 0)` })}>
      <div style={{ width: 12, background: l.accent, transform: `scaleY(${prog(l.t, 0.28, 0.45, quadOut)})`, transformOrigin: '50% 0' }} />
      <div style={{ background: '#fff', padding: '22px 40px 24px 30px', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div style={{ fontSize: fitFontSize(l.name, 52, NAME_FIT_WIDTH, false, 700), fontWeight: 700, color: INK, lineHeight: 1.06, letterSpacing: '-0.015em', opacity: prog(l.t, 0.34, 0.5), transform: `translateY(${lerp(22, 0, prog(l.t, 0.34, 0.5))}px)` }}>{l.name}</div>
        {l.role ? <div style={{ fontSize: 27, color: '#5a6170', lineHeight: 1.2, opacity: prog(l.t, 0.44, 0.5), transform: `translateY(${lerp(22, 0, prog(l.t, 0.44, 0.5))}px)` }}>{l.role}</div> : null}
      </div>
    </div>
  )
}

const AccentUnderline: Variant = (l) => (
  <div style={wrap({ left: 130, bottom: 120, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 14 })}>
    <div style={{ fontSize: fitFontSize(l.name, 76, NAME_FIT_WIDTH, true, 700), fontWeight: 700, color: l.text, lineHeight: 0.96, textTransform: 'uppercase', textShadow: shadow, opacity: prog(l.t, 0.1, 0.55), transform: `translateY(${lerp(28, 0, prog(l.t, 0.1, 0.55))}px)` }}>{l.name}</div>
    <div style={{ height: 6, width: '100%', background: l.accent, borderRadius: 3, transformOrigin: '0 50%', transform: `scaleX(${prog(l.t, 0.3, 0.5, quartOut)})` }} />
    {l.role ? <div style={{ fontSize: 28, color: l.text, opacity: prog(l.t, 0.46, 0.5) * 0.92, letterSpacing: '0.04em', textShadow: shadow, transform: `translateY(${lerp(16, 0, prog(l.t, 0.46, 0.5))}px)` }}>{l.role}</div> : null}
  </div>
)

const BoldBlock: Variant = (l) => {
  const wipe = prog(l.t, 0.1, 0.5, quartOut)
  const tagUp = prog(l.t, 0.5, 0.45, backOut(2))
  return (
    <div style={wrap({ left: 120, bottom: 116 })}>
      <div style={{ background: INK, display: 'inline-flex', flexDirection: 'column', gap: 12, padding: '22px 36px 24px', clipPath: `inset(0 ${100 - wipe * 100}% 0 0)` }}>
        <div style={{ fontSize: fitFontSize(l.name, 58, NAME_FIT_WIDTH, true, 900), fontWeight: 900, color: '#fff', lineHeight: 0.98, textTransform: 'uppercase', letterSpacing: '-0.015em', opacity: prog(l.t, 0.26, 0.42), transform: `translateY(${lerp(30, 0, prog(l.t, 0.26, 0.42, backOut(1.6)))}px)` }}>{l.name}</div>
        {l.role ? (
          <div style={{ overflow: 'hidden' }}>
            <span style={{ display: 'inline-block', background: l.accent, color: INK, fontSize: 24, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '4px 14px', transform: `translateY(${lerp(40, 0, tagUp)}px)` }}>{l.role}</span>
          </div>
        ) : null}
      </div>
    </div>
  )
}

const ColorBlock: Variant = (l) => {
  const slide = prog(l.t, 0.1, 0.5, backOut(1.4))
  return (
    <div style={wrap({ left: 120, bottom: 116 })}>
      <div style={{ background: l.accent, boxShadow: `0 16px 44px ${l.accent}57`, display: 'inline-flex', flexDirection: 'column', gap: 8, padding: '22px 38px 24px', opacity: prog(l.t, 0.1, 0.3), transform: `translateX(${lerp(-80, 0, slide)}px)` }}>
        <div style={{ fontSize: fitFontSize(l.name, 84, NAME_FIT_WIDTH, true, 800), fontWeight: 800, color: '#fff', lineHeight: 0.86, textTransform: 'uppercase', letterSpacing: '0.01em', opacity: prog(l.t, 0.3, 0.42), transform: `translateY(${lerp(24, 0, prog(l.t, 0.3, 0.42))}px)` }}>{l.name}</div>
        {l.role ? <div style={{ fontSize: 24, color: 'rgba(255,255,255,.86)', letterSpacing: '0.05em', opacity: prog(l.t, 0.4, 0.42), transform: `translateY(${lerp(18, 0, prog(l.t, 0.4, 0.42))}px)` }}>{l.role}</div> : null}
      </div>
    </div>
  )
}

const DarkCard: Variant = (l) => (
  <div style={wrap({ left: 120, bottom: 110 })}>
    <div style={{ background: '#16181d', borderRadius: 14, boxShadow: '0 18px 50px rgba(0,0,0,.4)', display: 'flex', flexDirection: 'column', gap: 12, padding: '24px 40px 26px', opacity: prog(l.t, 0.1, 0.5), transform: `translateY(${lerp(60, 0, prog(l.t, 0.1, 0.5))}px)` }}>
      <div style={{ fontSize: fitFontSize(l.name, 48, NAME_FIT_WIDTH, false, 700), fontWeight: 700, color: '#fff', lineHeight: 1.02, letterSpacing: '-0.015em', opacity: prog(l.t, 0.26, 0.45), transform: `translateY(${lerp(14, 0, prog(l.t, 0.26, 0.45))}px)` }}>{l.name}</div>
      <div style={{ height: 4, width: '100%', background: l.accent, borderRadius: 2, transformOrigin: '0 50%', transform: `scaleX(${prog(l.t, 0.42, 0.5, quartOut)})` }} />
      {l.role ? <div style={{ fontSize: 25, color: '#aeb6c2', letterSpacing: '0.02em', opacity: prog(l.t, 0.56, 0.45) }}>{l.role}</div> : null}
    </div>
  </div>
)

const KickerName: Variant = (l) => (
  <div style={wrap({ left: 130, bottom: 122, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 14 })}>
    {l.role ? (
      <div style={{ overflow: 'hidden' }}>
        <span style={{ display: 'inline-block', fontSize: 22, fontWeight: 700, color: INK, background: l.accent, letterSpacing: '0.1em', textTransform: 'uppercase', padding: '4px 14px', transform: `translateY(${lerp(-40, 0, prog(l.t, 0.1, 0.42, backOut(2)))}px)` }}>{l.role}</span>
      </div>
    ) : null}
    <div style={{ fontSize: fitFontSize(l.name, 70, NAME_FIT_WIDTH, true, 900), fontWeight: 900, color: l.text, lineHeight: 0.98, textTransform: 'uppercase', letterSpacing: '-0.015em', textShadow: shadow, opacity: prog(l.t, 0.32, 0.45), transform: `translateY(${lerp(34, 0, prog(l.t, 0.32, 0.45, backOut(1.5)))}px)` }}>{l.name}</div>
    <div style={{ height: 5, width: '100%', background: l.accent, borderRadius: 3, transformOrigin: '0 50%', transform: `scaleX(${prog(l.t, 0.5, 0.5, quartOut)})` }} />
  </div>
)

const SideRule: Variant = (l) => (
  <div style={wrap({ left: 130, bottom: 120, display: 'flex', alignItems: 'stretch', gap: 26 })}>
    <div style={{ width: 8, background: l.accent, borderRadius: 4, flexShrink: 0, transformOrigin: '50% 0', transform: `scaleY(${prog(l.t, 0.1, 0.5)})` }} />
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
      <div style={{ fontSize: fitFontSize(l.name, 92, NAME_FIT_WIDTH, true, 800), fontWeight: 800, color: l.text, lineHeight: 0.86, textTransform: 'uppercase', letterSpacing: '0.01em', textShadow: shadow, opacity: prog(l.t, 0.26, 0.5), transform: `translateX(${lerp(-24, 0, prog(l.t, 0.26, 0.5))}px)` }}>{l.name}</div>
      {l.role ? <div style={{ fontSize: 26, color: l.text, letterSpacing: '0.04em', textShadow: shadow, opacity: prog(l.t, 0.38, 0.5) * 0.92, transform: `translateX(${lerp(-24, 0, prog(l.t, 0.38, 0.5))}px)` }}>{l.role}</div> : null}
    </div>
  </div>
)

const SoftPill: Variant = (l) => {
  const pop = prog(l.t, 0.1, 0.55, backOut(1.7))
  return (
    <div style={wrap({ left: 120, bottom: 120 })}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, background: '#fff', borderRadius: 999, boxShadow: '0 16px 46px rgba(15,17,21,.2)', padding: '20px 44px 20px 34px', transformOrigin: '0 100%', opacity: prog(l.t, 0.1, 0.3), transform: `translateY(${lerp(18, 0, pop)}px) scale(${lerp(0.88, 1, pop)})` }}>
        <div style={{ width: 18, height: 18, borderRadius: '50%', background: l.accent, flexShrink: 0, transform: `scale(${prog(l.t, 0.4, 0.4, backOut(3))})` }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: fitFontSize(l.name, 46, NAME_FIT_WIDTH, false, 700), fontWeight: 700, color: INK, lineHeight: 1.04, letterSpacing: '-0.015em', opacity: prog(l.t, 0.42, 0.45), transform: `translateX(${lerp(-10, 0, prog(l.t, 0.42, 0.45))}px)` }}>{l.name}</div>
          {l.role ? <div style={{ fontSize: 25, color: '#5a6170', opacity: prog(l.t, 0.5, 0.45), transform: `translateX(${lerp(-10, 0, prog(l.t, 0.5, 0.45))}px)` }}>{l.role}</div> : null}
        </div>
      </div>
    </div>
  )
}

const StackBars: Variant = (l) => (
  <div style={wrap({ left: 120, bottom: 116, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 })}>
    <div style={{ background: INK, padding: '14px 30px', clipPath: `inset(0 ${100 - prog(l.t, 0.1, 0.5, quartOut) * 100}% 0 0)` }}>
      <div style={{ fontSize: fitFontSize(l.name, 52, NAME_FIT_WIDTH, true, 900), fontWeight: 900, color: '#fff', lineHeight: 1, textTransform: 'uppercase', letterSpacing: '-0.015em' }}>{l.name}</div>
    </div>
    {l.role ? (
      <div style={{ background: l.accent, padding: '8px 24px', clipPath: `inset(0 0 0 ${100 - prog(l.t, 0.34, 0.5, quartOut) * 100}%)` }}>
        <div style={{ fontSize: 23, fontWeight: 700, color: INK, lineHeight: 1, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{l.role}</div>
      </div>
    ) : null}
  </div>
)

export interface LibraryLowerThirdSpec {
  id: string
  /** The HyperFrames block this follows. */
  block: string
  name: string
  description: string
  accent: string
  render: Variant
}

export const LIBRARY_LOWER_THIRD_SPECS: LibraryLowerThirdSpec[] = [
  { id: 'lib-lt-clean-bar', block: 'lt-clean-bar', name: 'Clean Bar Lower Third', description: 'A white name bar that wipes in with an accent tab.', accent: '#ff5a36', render: CleanBar },
  { id: 'lib-lt-accent-underline', block: 'lt-accent-underline', name: 'Accent Underline Lower Third', description: 'A bold name with a growing accent underline.', accent: '#46e5b7', render: AccentUnderline },
  { id: 'lib-lt-bold-block', block: 'lt-bold-block', name: 'Bold Block Lower Third', description: 'A dark block with a bouncing tag line.', accent: '#ffd23f', render: BoldBlock },
  { id: 'lib-lt-color-block', block: 'lt-color-block', name: 'Colour Block Lower Third', description: 'A solid brand-colour block that slides in.', accent: '#2756ff', render: ColorBlock },
  { id: 'lib-lt-dark-card', block: 'lt-dark-card', name: 'Dark Card Lower Third', description: 'A dark card that rises with an accent underline.', accent: '#f5b942', render: DarkCard },
  { id: 'lib-lt-kicker-name', block: 'lt-kicker-name', name: 'Kicker and Name Lower Third', description: 'A small label drops in above a big name.', accent: '#46e5b7', render: KickerName },
  { id: 'lib-lt-side-rule', block: 'lt-side-rule', name: 'Side Rule Lower Third', description: 'A tall name with an accent rule at its side.', accent: '#46e5b7', render: SideRule },
  { id: 'lib-lt-soft-pill', block: 'lt-soft-pill', name: 'Soft Pill Lower Third', description: 'A rounded white pill that pops in with a dot.', accent: '#ff5a36', render: SoftPill },
  { id: 'lib-lt-stack-bars', block: 'lt-stack-bars', name: 'Stacked Bars Lower Third', description: 'Two bars wipe in from opposite sides.', accent: '#ffd23f', render: StackBars },
]

/** Builds the component for one spec: a composition-sized stage scaled into the design box, like every other design. */
export function makeLibraryLowerThird(spec: LibraryLowerThirdSpec): React.FC<DesignAdapterProps> {
  const Component: React.FC<DesignAdapterProps> = (props) => {
    // The layouts are drawn in pixels for a 1920-wide picture (like the HyperFrames originals). On a narrower or lower-resolution
    // composition they are scaled by the width ratio, so a long business name still fits instead of running off the canvas.
    const scale = Math.max(0.05, props.width / DESIGN_WIDTH)
    // Export only: the web renderer skips a faded group whose LAYOUT rectangle does not meet the frame (`doRectsIntersect(precomposeRect, parentRect)`, both unscaled). On a frame
    // narrower than 1920 this virtual canvas is taller than the frame (3413 px at 9:16), so the bottom-anchored block of every lower third laid out at y ~ 3300 and its entrance
    // fade (opacity < 1 = a group) was not drawn at all (lib-lt-color-block 9:16 frame 4: 3.3 %). Anchoring the canvas at its BOTTOM-left, with a whole-pixel height, puts the
    // block back inside the frame in layout space and paints it at the same place (the bottom edge stays on the frame's bottom edge).
    const exporting = useWebExportCompat()
    const tall = props.height / scale
    const anchorBottom = exporting && tall > props.height + 1
    const canvasHeight = anchorBottom ? Math.ceil(tall) : tall
    return (
      <DesignStage designId={spec.id} props={props} credit="Animation: HyperFrames (Apache-2.0)">
        <div
          data-library-lower-third-canvas
          style={{ position: 'absolute', left: 0, top: anchorBottom ? props.height - canvasHeight : 0, width: DESIGN_WIDTH, height: canvasHeight, transform: `scale(${scale})`, transformOrigin: anchorBottom ? '0 100%' : '0 0', fontFamily: 'inherit' }}
        >
          {spec.render(look(props, spec.accent))}
        </div>
      </DesignStage>
    )
  }
  Component.displayName = `LibraryLowerThird(${spec.id})`
  return Component
}
