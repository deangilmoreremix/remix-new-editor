/**
 * Keeps text beside a product / service picture in its own column.
 *
 * A text box is as wide as 90% of the frame, centred on the layer's x and slid back inside the frame. With a picture on one side that
 * box ran across the picture as soon as a headline or a two-line call to action was long (Bulk Create rows with long business names).
 * `withTextColumns` finds, for each text layer that sits beside a picture, the part of the frame between the safe margin and the
 * picture (or between the picture and the other margin) and stamps it on the layer as `column`. `toBox` / `layerTextLayout` (presets.ts)
 * then wrap and shrink the text inside that column, so the preview, the editor's box and the exported frame all draw the same thing.
 *
 * Pure and idempotent: it clears any earlier `column` first, so it can be run again after the layers move (a new aspect ratio).
 * Settings without a picture beside text come back as the same object, and text that is not beside a picture is never touched, so a
 * master without a product tile keeps its wide layout exactly.
 */
import type { PersonalizationPreviewSettings, PreviewLayer } from './types'
import { toBox } from './presets'

const TEXT_KINDS: ReadonlySet<string> = new Set(['headline', 'offer', 'cta', 'tagline', 'businessName'])
const PICTURE_KINDS: ReadonlySet<string> = new Set(['productImage', 'serviceImage'])
/** Safe margin on each side of the frame (fraction), and the clear gap kept between the text column and the picture. */
const MARGIN = 0.02
const GAP = 0.025
/** A column narrower than this fraction of the frame is not worth squeezing text into: the text keeps its own layout. */
const MIN_COLUMN = 0.3

export function withTextColumns(settings: PersonalizationPreviewSettings): PersonalizationPreviewSettings {
  const layers = Array.isArray(settings.layers) ? settings.layers : []
  const W = settings.width
  const H = settings.height
  if (!(W > 0) || !(H > 0)) return settings
  const pictures = layers
    .filter((l) => l.visible && PICTURE_KINDS.has(l.kind))
    .map((l) => { const b = toBox(l, W, H); return { left: b.leftPx / W, right: (b.leftPx + b.widthPx) / W, top: b.topPx / H, bottom: (b.topPx + (b.heightPx ?? b.widthPx)) / H } })
  const texts = layers.filter((l) => l.visible && TEXT_KINDS.has(l.kind))

  const columnFor = (layer: PreviewLayer): PreviewLayer['column'] | undefined => {
    // Text hangs down from its y; it is "beside" a picture when it starts within the picture's height and its centre is outside the picture's width.
    for (const p of pictures) {
      if (layer.y < p.top - 0.12 || layer.y > p.bottom) continue
      if (layer.x >= p.left && layer.x <= p.right) continue // deliberately drawn over the picture
      const left = layer.x < p.left ? MARGIN : p.right + GAP
      const right = layer.x < p.left ? p.left - GAP : 1 - MARGIN
      if (right - left < MIN_COLUMN) continue
      // Stay clear of the next text block below on the same side, so a taller (wrapped) block shrinks instead of running into it.
      const below = texts.filter((t) => t !== layer && t.y > layer.y + 0.04 && (t.x < p.left) === (layer.x < p.left)).map((t) => t.y).sort((a, b) => a - b)[0]
      const bottom = below !== undefined && below - 0.035 - layer.y >= 0.08 ? below - 0.035 : undefined
      return { left, right, ...(bottom !== undefined ? { bottom } : {}) }
    }
    return undefined
  }

  let changed = false
  const next = layers.map((layer) => {
    if (!TEXT_KINDS.has(layer.kind)) return layer
    const column = pictures.length > 0 && layer.visible ? columnFor(layer) : undefined
    if (!column && !layer.column) return layer
    changed = true
    const { column: _old, ...rest } = layer
    return column ? { ...rest, column } : rest
  })
  return changed ? { ...settings, layers: next } : settings
}
