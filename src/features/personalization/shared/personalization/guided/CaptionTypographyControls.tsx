'use client'

import type React from 'react'
import { EMBEDDED_FONTS } from '../../../../../lib/captionStudio/fonts/captionFonts.js'
import { C, hintStyle, inputStyle, labelStyle, secondaryButtonStyle } from './tokens'
import { ColorField } from './editor/ColorField'
import { SAFE_ZONES } from '../captions/studioLayout'
import { parseColor } from '../preview/captionsFromStudio'
import type { StudioCaptionStyle } from '../captions/studioCaptions'

type Brand = { primary: string; accent: string; text: string }
const hexToRgba = (hex: string, a: number): string => {
  const h = hex.replace('#', '')
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${Math.round(a * 100) / 100})`
}

/** What the controls change when "Reset text style" is pressed: only the typography fields, never the words, times, look or position. */
export const CAPTION_TYPOGRAPHY_KEYS = ['fontFamily', 'fontSize', 'color', 'highlightColor', 'stroke', 'strokeColor', 'strokeWidth', 'shadow', 'background', 'backgroundColor', 'letterSpacing', 'textCase', 'uppercase'] as const

/**
 * Typography for Studio captions: font, size, colours, outline, shadow, background, letter spacing and letter case. Every control writes
 * `studio.style` (all new fields optional); the same layout (`captions/studioLayout.js`) then draws the preview and the exported video.
 */
export function CaptionTypographyControls({ style, onChange, brand }: { style: StudioCaptionStyle; onChange: (next: StudioCaptionStyle) => void; brand: Brand }): React.JSX.Element {
  const put = (patch: Partial<StudioCaptionStyle> & Record<string, unknown>) => {
    const next = { ...style } as Record<string, unknown>
    Object.entries(patch).forEach(([k, v]) => { if (v === undefined) delete next[k]; else next[k] = v })
    onChange(next as unknown as StudioCaptionStyle)
  }
  const id = (n: string) => `captypo-${n}`
  const slider = (key: string, label: string, value: number, min: number, max: number, step: number, show: (v: number) => string, onC: (v: number) => void) => (
    <div>
      <label style={labelStyle} htmlFor={id(key)}>{label} <span style={{ color: C.muted, fontWeight: 600 }}>{show(value)}</span></label>
      <input id={id(key)} data-testid={id(key)} type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onC(Number(e.target.value))} style={{ width: '100%', accentColor: C.cyan }} />
    </div>
  )
  const toggle = (key: string, label: string, on: boolean, onT: (v: boolean) => void) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: C.text, cursor: 'pointer' }}>
      <input type="checkbox" data-testid={id(key)} checked={on} onChange={(e) => onT(e.target.checked)} />{label}
    </label>
  )
  const hex = (v: string, fb: string) => parseColor(v)?.hex ?? fb
  const caseValue = style.textCase ?? (style.uppercase ? 'upper' : '')
  const shadowOn = style.shadow !== false && !(style.background && style.shadow === undefined)
  const shadow = style.shadow && typeof style.shadow === 'object' ? style.shadow : null
  const bg = parseColor(style.backgroundColor) ?? { hex: '#000000', alpha: 0.6 }
  const fonts = EMBEDDED_FONTS.map((f: { name: string }) => f.name)
  const fontList = fonts.includes(style.fontFamily) ? fonts : [style.fontFamily, ...fonts]
  const pct = (v: number) => `${Math.round(v * 100)}%`

  return (
    <div data-testid="caption-typography" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={labelStyle}>Caption text style</div>
      <div className="grid grid-cols-2" style={{ gap: 8 }}>
        <div>
          <label style={labelStyle} htmlFor={id('font')}>Font</label>
          <select id={id('font')} data-testid={id('font')} aria-label="Caption font" value={style.fontFamily} onChange={(e) => put({ fontFamily: e.target.value })} style={{ ...inputStyle, minHeight: 34 }}>
            {fontList.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle} htmlFor={id('case')}>Letter case</label>
          <select id={id('case')} data-testid={id('case')} aria-label="Caption letter case" value={caseValue} onChange={(e) => put({ textCase: (e.target.value || undefined) as StudioCaptionStyle['textCase'], uppercase: e.target.value === 'upper' })} style={{ ...inputStyle, minHeight: 34 }}>
            <option value="">As typed</option>
            <option value="upper">UPPERCASE</option>
            <option value="lower">lowercase</option>
            <option value="title">Title Case</option>
          </select>
        </div>
      </div>
      {slider('size', 'Size (% of the frame height)', style.fontSize, 2, 14, 0.5, (v) => `${v}%`, (v) => put({ fontSize: v }))}
      {slider('spacing', 'Letter spacing', style.letterSpacing ?? 0, -0.05, 0.3, 0.01, pct, (v) => put({ letterSpacing: v === 0 ? undefined : v }))}
      <div className="grid grid-cols-2" style={{ gap: 8 }}>
        <ColorField id={id('color')} label="Text colour" ariaLabel="Caption text colour" value={hex(style.color, '#ffffff')} onChange={(v) => put({ color: v })} brand={brand} />
        <ColorField id={id('highlight')} label="Spoken word colour" ariaLabel="Caption spoken word colour" value={hex(style.highlightColor, '#ffe14d')} onChange={(v) => put({ highlightColor: v })} brand={brand} />
      </div>
      {toggle('outline', 'Outline', style.stroke, (v) => put({ stroke: v }))}
      {style.stroke && (
        <div className="grid grid-cols-2" style={{ gap: 8 }}>
          <ColorField id={id('outline-color')} label="Outline colour" ariaLabel="Caption outline colour" value={hex(style.strokeColor, '#000000')} onChange={(v) => put({ strokeColor: v })} brand={brand} />
          {slider('outline-width', 'Outline thickness', style.strokeWidth ?? 0.06, 0.01, 0.2, 0.005, pct, (v) => put({ strokeWidth: v }))}
        </div>
      )}
      {toggle('shadow', 'Shadow', shadowOn, (v) => put({ shadow: v ? { color: '#000000', blur: 0.2, distance: 0.05 } : false }))}
      {shadowOn && (
        <div className="grid grid-cols-2" style={{ gap: 8 }}>
          <ColorField id={id('shadow-color')} label="Shadow colour" ariaLabel="Caption shadow colour" value={hex(shadow?.color ?? '#000000', '#000000')} onChange={(v) => put({ shadow: { color: v, blur: shadow?.blur ?? 0.2, distance: shadow?.distance ?? 0.05 } })} brand={brand} />
          <div style={{ display: 'grid', gap: 6 }}>
            {slider('shadow-blur', 'Shadow softness', shadow?.blur ?? 0.2, 0, 1, 0.02, pct, (v) => put({ shadow: { color: shadow?.color ?? '#000000', blur: v, distance: shadow?.distance ?? 0.05 } }))}
            {slider('shadow-distance', 'Shadow distance', shadow?.distance ?? 0.05, 0, 0.3, 0.01, pct, (v) => put({ shadow: { color: shadow?.color ?? '#000000', blur: shadow?.blur ?? 0.2, distance: v } }))}
          </div>
        </div>
      )}
      {toggle('background', 'Background box behind each line', style.background, (v) => put({ background: v }))}
      {style.background && (
        <div className="grid grid-cols-2" style={{ gap: 8 }}>
          <ColorField id={id('bg-color')} label="Background colour" ariaLabel="Caption background colour" value={bg.hex} onChange={(v) => put({ backgroundColor: hexToRgba(v, bg.alpha) })} brand={brand} />
          {slider('bg-opacity', 'Background opacity', bg.alpha, 0.05, 1, 0.05, pct, (v) => put({ backgroundColor: hexToRgba(bg.hex, v) }))}
        </div>
      )}
      <div>
        <button type="button" data-testid={id('reset')} onClick={() => put(Object.fromEntries(['letterSpacing', 'textCase', 'strokeWidth', 'shadow'].map((k) => [k, undefined])))} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, padding: '0 10px' }}>Reset spacing, case, outline thickness and shadow</button>
      </div>
      <div>
        <label style={labelStyle} htmlFor={id('safe-zone')}>Platform safe zone</label>
        <select id={id('safe-zone')} data-testid={id('safe-zone')} aria-label="Caption platform safe zone" value={style.safeZone ?? ''} onChange={(e) => put({ safeZone: e.target.value || undefined })} style={{ ...inputStyle, minHeight: 32 }}>
          <option value="">Whole frame</option>
          {Object.keys(SAFE_ZONES).map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>
      <p style={{ ...hintStyle, margin: 0 }}>Drawn the same way in the preview and in the exported video. Saved with the project.</p>
    </div>
  )
}
