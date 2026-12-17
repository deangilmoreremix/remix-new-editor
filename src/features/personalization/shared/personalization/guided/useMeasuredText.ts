'use client'

import { useEffect, useState } from 'react'
import { layerBoxMetrics } from './overlayGeometry'
import { effectiveLayerTypography } from '../templates/brandFont'
import { fontStackById } from '../preview/presets'
import { isSingleLineBox, isTextStyleKind, roleFontWeight, roleLetterSpacing, type TextStyleKind } from '../preview/textStyle'
import { measureWrappedText, type MeasuredText } from '../preview/placement/measuredText'
import type { PlacementInput } from '../preview/placement/types'

/**
 * Measures the REAL width of each text layer's drawn text with Remotion Layout Utils (`measureText`), so the layout check can see a wide brand font
 * run onto an extra line or off the edge, which the character-count estimate cannot. It waits for the fonts, measures after they are ready, and
 * measures again when more fonts finish loading. Where measuring is not possible (no browser layout, or a font that is not ready and measures as
 * zero) a layer is simply left out and the check falls back to its estimate. This only feeds the check; it never changes how text is drawn.
 */
export function useMeasuredText(input: PlacementInput): Record<string, MeasuredText> | undefined {
  const [measured, setMeasured] = useState<Record<string, MeasuredText> | undefined>(undefined)
  // What the measurements depend on, as a string, so an unrelated re-render does not measure again.
  const key = JSON.stringify([input.width, input.height, input.brandFonts ?? null, input.layers.filter((l) => l.layer.visible && l.text).map((l) => [l.layer.id, l.layer.kind, l.text, l.layer.scale, l.layer.x, l.layer.fontFamily ?? null])])

  useEffect(() => {
    if (typeof document === 'undefined') return
    let cancelled = false
    const run = async () => {
      let measureText: typeof import('@remotion/layout-utils').measureText
      try { ({ measureText } = await import('@remotion/layout-utils')) } catch { return }
      const out: Record<string, MeasuredText> = {}
      for (const l of input.layers) {
        if (!l.layer.visible || !l.text || !isTextStyleKind(l.layer.kind)) continue
        const kind = l.layer.kind as TextStyleKind
        const m = layerBoxMetrics(l.layer, input.width, input.height, l.text, input.brandFonts)
        if (!(m.fontSizePx > 0)) continue
        const typo = effectiveLayerTypography(l.layer, input.brandFonts, roleFontWeight(kind))
        const fontFamily = fontStackById(typo.fontFamily)
        const fontWeight = typo.fontWeight ?? roleFontWeight(kind)
        const italic = typo.fontStyle === 'italic'
        try { await document.fonts?.load?.(`${italic ? 'italic ' : ''}${fontWeight} ${Math.round(m.fontSizePx)}px ${fontFamily}`, l.text) } catch { /* measure with what is loaded */ }
        const measure = (s: string): number => measureText({ text: s, fontFamily, fontSize: m.fontSizePx, fontWeight, letterSpacing: roleLetterSpacing(kind), ...(italic ? { additionalStyles: { fontStyle: 'italic' } } : {}) }).width
        const probe = measure('MMMM')
        if (!(probe > 0)) continue // nothing was laid out (no browser layout here): leave the layer to the estimate
        const wrap = !isSingleLineBox(m.widthPx, input.width)
        const r = measureWrappedText(l.text, m.widthPx, measure, wrap)
        if (r) out[l.layer.id] = r
      }
      if (!cancelled) setMeasured(Object.keys(out).length ? out : undefined)
    }
    void run()
    const again = () => { void run() }
    document.fonts?.addEventListener?.('loadingdone', again)
    return () => { cancelled = true; document.fonts?.removeEventListener?.('loadingdone', again) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return measured
}
