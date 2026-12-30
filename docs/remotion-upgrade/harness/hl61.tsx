/**
 * Headline-fit probe (docs/remotion-upgrade/HEADLINE_FIT_CHECK.md). Calls the product's `layerTextLayout` (the single layout source) for a
 * 127-character headline at 1920x1080 with the typography the Personalizer modal can set, in real Chromium, and reports the fitted size,
 * lines, block height and the limit that decided it. Driven by hl61.mjs. Window API: `__run(cases)`.
 */
import { layerTextLayout, createLayer } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { layerBoxMetrics, clampLayerToBounds, renderedLayerGeometry } from '../../../src/features/personalization/shared/personalization/guided/overlayGeometry'

const NAME = 'The International Association of Certified Heating, Ventilation, and Air Conditioning Contractors of Greater Metro Springfield.'
;(window as unknown as Record<string, unknown>).__run = (cases: Array<{ id: string; text?: string; kind?: string; layer?: Record<string, unknown>; typography?: Record<string, unknown>; w?: number; h?: number }>) =>
  cases.map((c) => {
    const base = createLayer((c.kind ?? 'headline') as never)
    const layer = { ...base, ...(c.layer ?? {}), text: c.text ?? NAME, typography: { ...(c.typography ?? {}) } } as never
    const w = c.w ?? 1920
    const h = c.h ?? 1080
    const r = layerTextLayout(layer, w, h, c.text ?? NAME)
    const raw = layerBoxMetrics(layer, w, h, c.text ?? NAME)
    const clamped = renderedLayerGeometry(layer, w, h)
    const cm = layerBoxMetrics(clamped, w, h, c.text ?? NAME)
    return { rawBox: { fs: raw.fontSizePx, top: raw.topPx, h: raw.heightPx }, clampedBox: { y: +(clamped as { y: number }).y.toFixed(4), scale: +(clamped as { scale: number }).scale.toFixed(4), fs: cm.fontSizePx, top: cm.topPx, h: cm.heightPx }, id: c.id, fontSizePx: r.fontSizePx, requested: r.requestedFontSizePx, lines: r.lines, widthPx: Math.round(r.widthPx), heightPx: Math.round(r.heightPx), shrunk: r.shrunk, overflow: r.overflow, source: r.source, warnings: r.warnings, y: (layer as { y: number }).y }
  })
;(window as unknown as Record<string, unknown>).__ready = true
