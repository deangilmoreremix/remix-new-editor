import React, { useEffect, useState } from 'react'
import { AbsoluteFill, continueRender, delayRender } from 'remotion'
import { embeddedFont, fontStack, loadEmbeddedFont, resolveWeight } from '../captions/studioFonts'
import { activePageAt, layoutCaptionFrame, WEIGHT_MOTION, HEAVY_WEIGHT } from '../captions/studioLayout'
import type { StudioCaptions } from '../captions/studioCaptions'
import { canvasMeasurer } from '../captions/studioMeasure'
import { analyzeRuns, DIGIT_JOINER, realRuns } from './OutlineStrokeUnderlay'
import { placeForOverrides } from './studioBidi'

/**
 * Inter (the studio's default face) raises a bracket that touches a capital letter with a contextual alternate ("(HVAC)", "[Smart"): the browser shapes the word whole and
 * does it, the exporter draws "(", "HVAC" and ")" as three tokens of their own and cannot, so the export drew the brackets about 2.6% of the font size lower than the preview
 * (measured: 4 px at 1080p, the 107 sub-pixel "hot pixels" of the final15 studio check). A word where it can happen is drawn without contextual alternates in both.
 */
export const CAPS_BRACKET = /[(\[{<\u00AB\u2039)\]}>\u00BB\u203A]\p{Lu}|\p{Lu}[(\[{<\u00AB\u2039)\]}>\u00BB\u203A]/u
const NO_CONTEXTUAL = { fontFeatureSettings: '"calt" 0', fontVariantLigatures: 'no-contextual' } as const

/** Hard 8-direction outline (no filters, so it rasterizes reliably in the browser exporter), plus the soft shadow. */
function textShadow(outlinePx: number, outlineColor: string | null, shadow: { color: string; blur: number; offsetY: number; offsetX?: number } | null): string | undefined {
  const parts: string[] = []
  if (outlinePx > 0 && outlineColor) {
    const d = outlinePx
    ;[[-d, -d], [0, -d], [d, -d], [-d, 0], [d, 0], [-d, d], [0, d], [d, d]].forEach(([x, y]) => parts.push(`${x}px ${y}px 0 ${outlineColor}`))
  }
  if (shadow) parts.push(`${shadow.offsetX ?? 0}px ${shadow.offsetY}px ${shadow.blur}px ${shadow.color}`)
  return parts.length ? parts.join(', ') : undefined
}

/**
 * Captions made in the Caption Studio, drawn as DOM. The same pure layout (captions/studioLayout.js) that the Studio draws on a canvas
 * decides where every word goes, so colours, font, outline, motion and the dragged height carry over to the preview and every export.
 * Plain absolutely-positioned boxes and text: no canvas, no clip-path, no network.
 */
export const StudioCaptionLine: React.FC<{ studio: StudioCaptions; ms: number; width: number; height: number; fallbackStack: string; zIndex: number }> = ({ studio, ms, width, height, fallbackStack, zIndex }) => {
  const st = studio.style
  const weight = resolveWeight(st)
  const motion = WEIGHT_MOTION[st.weightTransition as keyof typeof WEIGHT_MOTION]
  const italic = !!st.italic
  // An embedded font is registered on demand; the render (preview frame or export) waits for it, then lays the words out again with it.
  const [, setFontReady] = useState(0)
  useEffect(() => {
    if (!embeddedFont(st.fontFamily)) return undefined
    let handle: number | null = null
    try { handle = delayRender(`caption font ${st.fontFamily}`) } catch { handle = null }
    let done = false
    const finish = () => { if (done) return; done = true; setFontReady((n) => n + 1); if (handle !== null) continueRender(handle) }
    Promise.all((motion || [weight]).map((wt) => loadEmbeddedFont(st.fontFamily, { weight: wt, italic }))).then(finish, finish)
    return () => { if (!done) { done = true; if (handle !== null) continueRender(handle) } }
  }, [st.fontFamily, weight, italic, motion])
  const page = activePageAt(studio.pages, ms)
  if (!page) return null
  const fontPx = (Math.max(1, st.fontSize) / 100) * height
  const stack = fontStack(st.fontFamily, fallbackStack)
  const measure = canvasMeasurer(`${italic ? 'italic ' : ''}${motion ? HEAVY_WEIGHT : weight} ${fontPx}px ${stack}`)
  if (!measure) return null
  const frame = layoutCaptionFrame({ page, style: st, ms, width, height, measure })
  if (!frame) return null
  // A forced direction typed into the text (LRO / RLO) also orders the words of a line and reaches the words after it.
  const placed = placeForOverrides(frame.words, frame.lineH)
  // frame.fontPx is the size the words are laid out at: smaller than `fontPx` when the style limits the lines (maxLines).
  const text: React.CSSProperties = {
    position: 'absolute', left: 0, top: 0, whiteSpace: 'nowrap', fontFamily: stack, fontSize: frame.fontPx, fontWeight: weight, fontStyle: italic ? 'italic' : 'normal', lineHeight: `${frame.lineH}px`, height: frame.lineH,
  }
  return (
    <AbsoluteFill style={{ zIndex, pointerEvents: 'none' }}>
      <div data-testid="captions-layer" data-caption-source="studio" data-caption-text={frame.words.map((w) => w.text).join(' ')} style={{ position: 'absolute', inset: 0 }}>
        {frame.lineBoxes.map((b, i) => (
          <div key={`lb${i}`} style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, borderRadius: b.r, background: b.color }} />
        ))}
        {(placed?.words ?? frame.words).map((w, i) => {
          const shadow = textShadow(w.outlinePx, w.outlineColor, w.shadow)
          // Each word is a paragraph of its own here (left to right); an explicit embedding in it can still put a bracket at an odd level, which the exporter would not mirror (see `realRuns`).
          const wordText = w.text
          const shown = placed?.forcedWord[i] ? realRuns(wordText, placed.starts[i] ?? 0, placed.analysis) : realRuns(wordText, 0, analyzeRuns(wordText, false))
          // A hyphen or slash between digits is raised the same way ("123-45", see DIGIT_JOINER): the exporter draws the digits and the hyphen as separate tokens.
          const plainBrackets = CAPS_BRACKET.test(wordText) || DIGIT_JOINER.test(wordText) ? NO_CONTEXTUAL : undefined
          return (
            <div key={`w${i}`} style={{ position: 'absolute', left: w.cx, top: w.cy, width: w.width, height: frame.lineH, transform: `translate(-50%, -50%) scale(${w.scale})` }}>
              {w.box && <div style={{ position: 'absolute', left: w.width / 2 + w.box.x, top: frame.lineH / 2 + w.box.y, width: w.box.w, height: w.box.h, borderRadius: w.box.r, background: w.box.color }} />}
              <span style={{ ...text, ...(w.weight ? { fontWeight: w.weight, width: '100%', textAlign: 'center' as const } : {}), color: w.color, textShadow: shadow, ...plainBrackets, ...(w.spacingPx ? { letterSpacing: w.spacingPx } : {}) }}>{shown}</span>
              {w.wipe && (
                <div style={{ position: 'absolute', ...(w.rtl ? { right: 0 } : { left: 0 }), top: 0, width: w.width * w.wipe.fraction, height: frame.lineH, overflow: 'hidden' }}>
                  <span style={{ ...text, ...(w.weight ? { fontWeight: w.weight, width: '100%', textAlign: 'center' as const } : {}), ...(w.rtl ? { left: 'auto', right: 0 } : {}), color: w.wipe.color, textShadow: shadow, ...plainBrackets, ...(w.spacingPx ? { letterSpacing: w.spacingPx } : {}) }}>{shown}</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
