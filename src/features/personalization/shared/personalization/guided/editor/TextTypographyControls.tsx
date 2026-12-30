'use client'

import type React from 'react'
import { C, chipStyle, hintStyle, labelStyle, secondaryButtonStyle, inputStyle } from '../tokens'
import { ColorField } from './ColorField'
import {
  REFERENCE_FRAME_HEIGHT, TEXT_ANCHORS, isNeutralTypography, patchTypography,
  type LayerTypography, type TextAnchor, type TextCase,
} from '../../preview/textTypography'
import type { PreviewLayer } from '../../preview/types'

type Brand = { primary: string; accent: string; text: string }

const ANCHOR_LABEL: Record<TextAnchor, string> = {
  'top-left': 'Top left', 'top-center': 'Top center', 'top-right': 'Top right',
  'middle-left': 'Middle left', center: 'Center', 'middle-right': 'Middle right',
  'bottom-left': 'Bottom left', 'bottom-center': 'Bottom center', 'bottom-right': 'Bottom right',
}

/**
 * Advanced typography for one text layer: spacing, case, opacity, size and fit, nine-point anchor, outline, shadow, background box and
 * gradient. Shown in Advanced mode only. Every control writes `layer.typography` (all fields optional); "Reset typography" removes it so
 * the layer is drawn exactly as an untouched one.
 */
export function TextTypographyControls({
  layer, onChange, brand, posterUrl,
}: {
  layer: PreviewLayer
  onChange: (typography: LayerTypography | undefined) => void
  brand: Brand
  posterUrl?: string | null
}): React.JSX.Element {
  const t: LayerTypography = layer.typography ?? {}
  const isCta = layer.kind === 'cta'
  const set = (patch: { [K in keyof LayerTypography]?: LayerTypography[K] | null }) => onChange(patchTypography(layer.typography, patch))
  const id = (n: string) => `typo-${n}`
  const slider = (key: string, label: string, value: number, min: number, max: number, step: number, show: (v: number) => string, onC: (v: number) => void) => (
    <div>
      <label style={labelStyle} htmlFor={id(key)}>{label} <span style={{ color: C.muted, fontWeight: 600 }}>{show(value)}</span></label>
      <input id={id(key)} data-testid={id(key)} type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onC(Number(e.target.value))} style={{ width: '100%', accentColor: C.cyan }} />
    </div>
  )
  const toggle = (key: string, label: string, on: boolean, onT: (next: boolean) => void) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: C.text, cursor: 'pointer' }}>
      <input type="checkbox" data-testid={id(key)} checked={on} onChange={(e) => onT(e.target.checked)} />
      {label}
    </label>
  )
  const pct = (v: number) => `${Math.round(v * 100)}%`
  // The reference size the manual field is expressed in is a 1080-px-tall frame; show the size the layer is drawn at now.
  const autoPx = Math.round(layer.scale * REFERENCE_FRAME_HEIGHT)
  const shownPx = t.fontSizePx ?? autoPx

  return (
    <div data-testid="text-typography" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={labelStyle}>Typography</div>

      <div className="grid grid-cols-2" style={{ gap: 8 }}>
        <div>
          <label style={labelStyle} htmlFor={id('case')}>Letter case</label>
          <select id={id('case')} aria-label="Letter case" value={t.textCase ?? ''} onChange={(e) => set({ textCase: (e.target.value || null) as TextCase | null })} style={{ ...inputStyle, minHeight: 34 }}>
            <option value="">As typed</option>
            <option value="upper">UPPERCASE</option>
            <option value="lower">lowercase</option>
            <option value="title">Title Case</option>
          </select>
        </div>
        <div>
          <label style={labelStyle} htmlFor={id('font-size')}>Font size (px at 1080 tall)</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              id={id('font-size')} data-testid={id('font-size')} aria-label="Font size" type="number" min={8} max={600} step={1}
              value={Math.round(shownPx)}
              onChange={(e) => { const v = Number(e.target.value); set({ fontSizePx: Number.isFinite(v) && v > 0 ? v : null }) }}
              style={{ ...inputStyle, minHeight: 34, minWidth: 0 }}
            />
            <button type="button" data-testid={id('font-size-auto')} disabled={t.fontSizePx === undefined} onClick={() => set({ fontSizePx: null })} style={{ ...secondaryButtonStyle, minHeight: 34, fontSize: 11, padding: '0 8px', opacity: t.fontSizePx === undefined ? 0.5 : 1 }}>Auto</button>
          </div>
        </div>
      </div>

      {toggle('fit', 'Fit text to its box (shrink long text instead of overflowing)', t.fitText !== false, (on) => set({ fitText: on ? null : false }))}

      {slider('letter-spacing', 'Letter spacing', t.letterSpacing ?? 0, -0.1, 0.5, 0.005, (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`, (v) => set({ letterSpacing: v === 0 ? null : v }))}
      {slider('line-spacing', 'Line spacing', t.lineHeight ?? 0, 0, 2.5, 0.01, (v) => (v === 0 ? 'Auto' : v.toFixed(2)), (v) => set({ lineHeight: v < 0.7 ? null : v }))}
      {slider('paragraph-spacing', 'Paragraph spacing (space after each line break)', t.paragraphSpacing ?? 0, 0, 1.5, 0.01, (v) => (v === 0 ? 'None' : `${Math.round(v * 100)}%`), (v) => set({ paragraphSpacing: v <= 0 ? null : v }))}
      <div className="grid grid-cols-2" style={{ gap: 8, alignItems: 'end' }}>
        <div>
          <label style={labelStyle} htmlFor={id('weight')}>Font weight</label>
          <select id={id('weight')} data-testid={id('weight')} aria-label="Font weight" value={t.fontWeight ?? ''} onChange={(e) => set({ fontWeight: e.target.value ? Number(e.target.value) : null })} style={{ ...inputStyle, minHeight: 34 }}>
            <option value="">Automatic</option>
            {[300, 400, 500, 600, 700, 800, 900].map((w) => <option key={w} value={w}>{w === 400 ? 'Regular (400)' : w === 700 ? 'Bold (700)' : String(w)}</option>)}
          </select>
        </div>
        {toggle('italic', 'Italic', t.italic === true, (on) => set({ italic: on ? true : null }))}
      </div>
      {slider('text-opacity', 'Text opacity', t.textOpacity ?? 1, 0.05, 1, 0.01, pct, (v) => set({ textOpacity: v >= 1 ? null : v }))}

      {!isCta && (
        <div>
          <div style={labelStyle}>Anchor (which point of the text sits at its position)</div>
          <div role="radiogroup" aria-label="Text anchor" data-testid="text-anchor-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 28px)', gap: 4 }}>
            {TEXT_ANCHORS.map((a) => (
              <button
                key={a} type="button" role="radio" aria-checked={t.anchor === a} aria-label={ANCHOR_LABEL[a]} title={ANCHOR_LABEL[a]} data-testid={`anchor-${a}`}
                onClick={() => set({ anchor: t.anchor === a ? null : a })}
                style={{ ...chipStyle(t.anchor === a), width: 28, height: 28, padding: 0, minHeight: 0, fontSize: 10 }}
              >
                {t.anchor === a ? '●' : '·'}
              </button>
            ))}
          </div>
        </div>
      )}

      {toggle('outline', 'Outline', Boolean(t.outline), (on) => set({ outline: on ? { color: '#000000', width: 0.04 } : null }))}
      {t.outline && (
        <div className="grid grid-cols-2" style={{ gap: 8 }}>
          <ColorField id="typo-outline-color" label="Outline color" ariaLabel="Outline color" value={t.outline.color} onChange={(hex) => set({ outline: { ...t.outline!, color: hex } })} brand={brand} posterUrl={posterUrl} />
          {slider('outline-width', 'Outline width', t.outline.width, 0.005, 0.15, 0.005, (v) => `${(v * 100).toFixed(1)}%`, (v) => set({ outline: { ...t.outline!, width: v } }))}
        </div>
      )}

      {toggle('shadow', 'Custom shadow (replaces the default soft shadow)', Boolean(t.shadow), (on) => set({ shadow: on ? { color: '#000000', distance: 0.06, softness: 0.1 } : null }))}
      {t.shadow && (
        <div className="grid grid-cols-2" style={{ gap: 8 }}>
          <ColorField id="typo-shadow-color" label="Shadow color" ariaLabel="Shadow color" value={t.shadow.color} onChange={(hex) => set({ shadow: { ...t.shadow!, color: hex } })} brand={brand} posterUrl={posterUrl} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {slider('shadow-distance', 'Shadow distance', t.shadow.distance, 0, 0.4, 0.005, (v) => `${(v * 100).toFixed(1)}%`, (v) => set({ shadow: { ...t.shadow!, distance: v } }))}
            {slider('shadow-softness', 'Shadow softness', t.shadow.softness, 0, 0.6, 0.005, (v) => `${(v * 100).toFixed(1)}%`, (v) => set({ shadow: { ...t.shadow!, softness: v } }))}
          </div>
        </div>
      )}

      {!isCta && (
        <>
          {toggle('background', 'Text background box', Boolean(t.background), (on) => set({ background: on ? { color: '#000000', opacity: 0.7, padding: 0.3, radius: 0.3 } : null }))}
          {t.background && (
            <div className="grid grid-cols-2" style={{ gap: 8 }}>
              <ColorField id="typo-bg-color" label="Background color" ariaLabel="Background color" value={t.background.color} onChange={(hex) => set({ background: { ...t.background!, color: hex } })} brand={brand} posterUrl={posterUrl} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {slider('bg-opacity', 'Background opacity', t.background.opacity, 0.05, 1, 0.01, pct, (v) => set({ background: { ...t.background!, opacity: v } }))}
                {slider('bg-padding', 'Background padding', t.background.padding, 0, 1.2, 0.01, pct, (v) => set({ background: { ...t.background!, padding: v } }))}
                {slider('bg-radius', 'Corner radius', t.background.radius, 0, 1, 0.01, pct, (v) => set({ background: { ...t.background!, radius: v } }))}
              </div>
            </div>
          )}

          {toggle('gradient', 'Gradient text', Boolean(t.gradient), (on) => set({ gradient: on ? { from: brand.accent, to: brand.primary, angle: 90 } : null }))}
          {t.gradient && (
            <div className="grid grid-cols-2" style={{ gap: 8 }}>
              <ColorField id="typo-grad-from" label="Gradient start" ariaLabel="Gradient start color" value={t.gradient.from} onChange={(hex) => set({ gradient: { ...t.gradient!, from: hex } })} brand={brand} posterUrl={posterUrl} />
              <ColorField id="typo-grad-to" label="Gradient end" ariaLabel="Gradient end color" value={t.gradient.to} onChange={(hex) => set({ gradient: { ...t.gradient!, to: hex } })} brand={brand} posterUrl={posterUrl} />
              <div style={{ gridColumn: '1 / -1' }}>{slider('grad-angle', 'Gradient angle', t.gradient.angle, 0, 360, 5, (v) => `${v}°`, (v) => set({ gradient: { ...t.gradient!, angle: v } }))}</div>
            </div>
          )}
        </>
      )}

      <p style={{ ...hintStyle, margin: 0 }}>Drawn the same in the preview and the exported video. On a call-to-action button the outline, shadow and opacity apply to the label only.</p>
      <button type="button" data-testid="typography-reset" disabled={isNeutralTypography(layer.typography)} onClick={() => onChange(undefined)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, alignSelf: 'flex-start', opacity: isNeutralTypography(layer.typography) ? 0.5 : 1 }}>Reset typography</button>
    </div>
  )
}
