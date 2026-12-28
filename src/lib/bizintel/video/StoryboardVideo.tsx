/**
 * Remotion composition that animates a `Storyboard` with the brand kit slots. One component serves every business video
 * template (the storyboard decides the scenes), so a new template is data, not new animation code.
 * Remotion is used under its existing licence terms in this project; see the note in the project docs about commercial use.
 */
import React from 'react'
import { AbsoluteFill, Img, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { BrandSlots } from '../visual/brandSlots'
import type { BarRow, Scene, Storyboard } from './storyboard'

export interface StoryboardVideoProps { storyboard: Storyboard; brand: BrandSlots }

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

function useEnter(delay = 0) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = spring({ frame: frame - delay, fps, config: { damping: 18, stiffness: 120 } })
  return { p, opacity: interpolate(frame - delay, [0, 10], [0, 1], clamp), y: (1 - p) * 40 }
}

function SceneFrame({ frames, children }: { frames: number; children: React.ReactNode }) {
  const frame = useCurrentFrame()
  const out = interpolate(frame, [frames - 8, frames], [1, 0], clamp)
  return <AbsoluteFill style={{ opacity: out }}>{children}</AbsoluteFill>
}

function Tag({ tag, source, brand, u }: { tag: 'fact' | 'estimate'; source?: string; brand: BrandSlots; u: number }) {
  const label = tag === 'estimate' ? 'ESTIMATE' : `Source: ${source ?? ''}`
  return <div style={{ fontFamily: brand.fontBody, fontSize: 28 * u, color: brand.text.onDark, opacity: 0.75, fontWeight: tag === 'estimate' ? 700 : 400, letterSpacing: tag === 'estimate' ? 2 : 0 }}>{label}</div>
}

function Bars({ rows, brand, u, w }: { rows: BarRow[]; brand: BrandSlots; u: number; w: number }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26 * u, width: w }}>
      {rows.map((r, i) => {
        const grow = spring({ frame: frame - 8 - i * 6, fps, config: { damping: 20, stiffness: 90 } })
        return (
          <div key={i} style={{ fontFamily: brand.fontBody, color: brand.text.onDark }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 34 * u, marginBottom: 8 * u }}>
              <span style={{ fontWeight: r.highlight ? 700 : 400 }}>{r.label}</span>
              <span style={{ fontWeight: 700 }}>{r.value}{r.unit ? ` ${r.unit}` : ''}</span>
            </div>
            <div style={{ height: 34 * u, borderRadius: 17 * u, background: 'rgba(255,255,255,0.12)' }}>
              <div style={{ height: '100%', width: `${(r.value / max) * 100 * grow}%`, borderRadius: 17 * u, background: r.highlight ? brand.accent : brand.secondary }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SceneView({ scene, brand, w, h }: { scene: Scene; brand: BrandSlots; w: number; h: number }) {
  const u = Math.min(w, h) / 1080
  const pad = Math.round(Math.min(w, h) * 0.08)
  const a = useEnter()
  const head: React.CSSProperties = { fontFamily: brand.fontHeading, fontWeight: 800, color: brand.text.onDark, lineHeight: 1.1 }
  const placeholderStyle = (ph?: boolean): React.CSSProperties => (ph ? { opacity: 0.55, border: `${3 * u}px dashed ${brand.secondary}`, padding: 16 * u, borderRadius: 18 * u } : {})
  const box: React.CSSProperties = { position: 'absolute', inset: pad, display: 'flex', flexDirection: 'column', justifyContent: 'center' }
  const enter: React.CSSProperties = { opacity: a.opacity, transform: `translateY(${a.y}px)` }

  switch (scene.kind) {
    case 'title':
      return (
        <div style={{ ...box, alignItems: 'center', textAlign: 'center', gap: 28 * u }}>
          {scene.imageUrl ? <Img src={scene.imageUrl} style={{ maxHeight: h * 0.28, maxWidth: w * 0.5, objectFit: 'contain', ...enter }} /> : null}
          <div style={{ ...head, fontSize: 104 * u, ...enter, ...placeholderStyle(scene.placeholder) }}>{scene.title}</div>
          {scene.subtitle ? <div style={{ fontFamily: brand.fontBody, fontSize: 44 * u, color: brand.accent, opacity: a.opacity }}>{scene.subtitle}</div> : null}
        </div>
      )
    case 'bullets':
      return (
        <div style={{ ...box, gap: 30 * u }}>
          <div style={{ ...head, fontSize: 70 * u, ...enter }}>{scene.heading}</div>
          {scene.items.map((it, i) => <Bullet key={i} i={i} text={it.text} ph={it.placeholder} brand={brand} u={u} />)}
        </div>
      )
    case 'stat':
      return (
        <div style={{ ...box, alignItems: 'center', textAlign: 'center', gap: 20 * u }}>
          <div style={{ ...head, color: brand.accent, fontSize: 190 * u, transform: `scale(${0.85 + 0.15 * a.p})`, opacity: a.opacity, ...placeholderStyle(scene.placeholder) }}>{scene.value}</div>
          <div style={{ fontFamily: brand.fontBody, fontSize: 52 * u, color: brand.text.onDark, opacity: a.opacity }}>{scene.label}</div>
          <Tag tag={scene.tag} source={scene.source} brand={brand} u={u} />
        </div>
      )
    case 'bars':
      return (
        <div style={{ ...box, gap: 36 * u }}>
          <div style={{ ...head, fontSize: 64 * u, ...enter, ...placeholderStyle(scene.placeholder) }}>{scene.heading}</div>
          <Bars rows={scene.rows} brand={brand} u={u} w={w - pad * 2} />
          {scene.rows.length ? <Tag tag={scene.tag} source={scene.source} brand={brand} u={u} /> : null}
        </div>
      )
    case 'split': {
      const horizontal = w >= h
      return (
        <div style={{ ...box, gap: 28 * u }}>
          <div style={{ ...head, fontSize: 56 * u, ...enter }}>{scene.heading}</div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: horizontal ? 'row' : 'column', gap: 28 * u }}>
            <SplitCell label={scene.leftLabel} src={scene.leftUrl} delay={6} hl={false} brand={brand} u={u} />
            <SplitCell label={scene.rightLabel} src={scene.rightUrl} delay={18} hl brand={brand} u={u} />
          </div>
        </div>
      )
    }
    case 'cta':
      return (
        <div style={{ ...box, alignItems: 'center', textAlign: 'center', gap: 30 * u }}>
          <div style={{ ...head, fontSize: 84 * u, ...enter, ...placeholderStyle(scene.placeholder) }}>{scene.title}</div>
          {scene.line ? <div style={{ fontFamily: brand.fontBody, fontSize: 44 * u, color: brand.accent, opacity: a.opacity }}>{scene.line}</div> : null}
        </div>
      )
  }
}

function SplitCell({ label, src, delay, hl, brand, u }: { label: string; src?: string; delay: number; hl: boolean; brand: BrandSlots; u: number }) {
  const e = useEnter(delay)
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 * u, opacity: e.opacity, transform: `translateY(${e.y}px)`, minWidth: 0, minHeight: 0 }}>
      <div style={{ fontFamily: brand.fontHeading, fontWeight: 700, fontSize: 36 * u, color: hl ? brand.accent : brand.text.onDark }}>{label}</div>
      {src
        ? <Img src={src} style={{ flex: 1, minHeight: 0, width: '100%', objectFit: 'cover', objectPosition: 'top', borderRadius: 16 * u, border: `${3 * u}px solid ${hl ? brand.accent : brand.secondary}` }} />
        : <div style={{ flex: 1, borderRadius: 16 * u, border: `${3 * u}px dashed ${brand.secondary}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: brand.secondary, fontFamily: brand.fontBody, fontSize: 32 * u }}>[Add image]</div>}
    </div>
  )
}

function Bullet({ i, text, ph, brand, u }: { i: number; text: string; ph?: boolean; brand: BrandSlots; u: number }) {
  const e = useEnter(10 + i * 14)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 22 * u, opacity: (ph ? 0.55 : 1) * e.opacity, transform: `translateX(${-e.y}px)` }}>
      <div style={{ width: 22 * u, height: 22 * u, borderRadius: '50%', background: brand.accent, flex: 'none' }} />
      <div style={{ fontFamily: brand.fontBody, fontSize: 46 * u, color: brand.text.onDark }}>{text}</div>
    </div>
  )
}

export function StoryboardVideo({ storyboard, brand }: StoryboardVideoProps) {
  let from = 0
  const { width, height } = storyboard
  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${brand.neutralDark} 0%, ${brand.primary} 160%)` }}>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: Math.min(width, height) * 0.012, background: brand.accent }} />
      {storyboard.scenes.map((s, i) => {
        const start = from
        from += s.frames
        return (
          <Sequence key={i} from={start} durationInFrames={s.frames}>
            <SceneFrame frames={s.frames}><SceneView scene={s} brand={brand} w={width} h={height} /></SceneFrame>
          </Sequence>
        )
      })}
      {brand.name ? <div style={{ position: 'absolute', right: Math.min(width, height) * 0.05, bottom: Math.min(width, height) * 0.035, fontFamily: brand.fontBody, fontSize: Math.min(width, height) * 0.024, color: brand.text.onDark, opacity: 0.6 }}>{brand.name}</div> : null}
    </AbsoluteFill>
  )
}
