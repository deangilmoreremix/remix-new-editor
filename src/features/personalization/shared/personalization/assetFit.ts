/**
 * Does a discovered photo suit the place it would fill? Two plain checks, made from the size the website declared (or the browser
 * measured), with nothing downloaded:
 *  - shape: how much of the photo is left after it is cut to the slot's shape (a wide photo in a tall frame loses most of itself);
 *  - resolution: whether the smaller side is enough to fill that slot without looking soft.
 * Photos whose size is unknown score nothing either way, so a missing size never hides or promotes a photo.
 * The app already crops a photo to a frame (imageFit.ts); this only tells the recommender which photos need little or no cropping.
 */
export type SlotKind = 'frame' | 'product' | 'logo' | 'graphic'

export interface SlotNeed { aspect: number | null; minShort: number }
export type ShapeFit = 'match' | 'crop' | 'poor' | 'unknown' | 'any'
export type SizeFit = 'ok' | 'soft' | 'low' | 'unknown'

export interface AssetFit {
  shape: ShapeFit
  /** The share of the photo that is kept after it is cut to the slot's shape (1 = nothing is lost). */
  keeps: number | null
  size: SizeFit
  /** Added to the recommender's score: negative for a poor fit, positive for a good one, 0 when the size is unknown. */
  score: number
  /** A short plain-language line, or null when the photo fits and nothing needs saying. */
  note: string | null
}

/** What each kind of slot needs. A frame fills the whole video, so it needs the video's shape and 720px on the smaller side. */
export const slotNeed = (kind: SlotKind, videoAspect = 16 / 9): SlotNeed => {
  switch (kind) {
    case 'frame': return { aspect: videoAspect, minShort: 720 }
    case 'product': return { aspect: 1, minShort: 600 }
    case 'logo': return { aspect: null, minShort: 200 }
    case 'graphic': return { aspect: null, minShort: 200 }
  }
}

const pct = (n: number) => `${Math.round(n * 100)}%`

export function assessFit(asset: { width?: number; height?: number }, need: SlotNeed): AssetFit {
  const w = asset.width ?? 0
  const h = asset.height ?? 0
  if (!(w > 0 && h > 0)) return { shape: need.aspect === null ? 'any' : 'unknown', keeps: null, size: 'unknown', score: 0, note: null }
  const short = Math.min(w, h)
  const size: SizeFit = short >= need.minShort ? 'ok' : short >= need.minShort * 0.6 ? 'soft' : 'low'
  let shape: ShapeFit = 'any'
  let keeps: number | null = null
  if (need.aspect !== null) {
    const r = w / h
    keeps = Math.min(r, need.aspect) / Math.max(r, need.aspect)
    shape = keeps >= 0.9 ? 'match' : keeps >= 0.55 ? 'crop' : 'poor'
  }
  const shapeScore = shape === 'match' ? 3 : shape === 'crop' ? Math.round(((keeps ?? 0.55) - 0.55) * 8) : shape === 'poor' ? -3 : 0
  const sizeScore = size === 'ok' ? 2 : size === 'soft' ? 0 : -4
  const bits: string[] = []
  if (shape === 'crop') bits.push(`cropped to fit, keeps ${pct(keeps ?? 0)} of the photo`)
  if (shape === 'poor') bits.push(`a different shape from the frame: only ${pct(keeps ?? 0)} of it would show`)
  if (size === 'soft') bits.push(`a little small for this place (${short}px on the short side)`)
  if (size === 'low') bits.push(`too small for this place (${short}px on the short side, ${need.minShort}px wanted)`)
  const note = bits.length ? bits.join('; ').replace(/^./, (c) => c.toUpperCase()) : null
  return { shape, keeps, size, score: shapeScore + sizeScore, note }
}

/** "16:9" -> 1.777…; anything that is not a ratio gives 16:9, the shape most videos have. */
export const aspectOf = (ratio: string | undefined | null): number => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(ratio ?? '')
  const r = m ? Number(m[1]) / Number(m[2]) : NaN
  return Number.isFinite(r) && r > 0.1 && r < 10 ? r : 16 / 9
}
