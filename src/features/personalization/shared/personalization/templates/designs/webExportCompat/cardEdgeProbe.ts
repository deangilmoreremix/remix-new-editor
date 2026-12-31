/**
 * Slice urlbg: the edge coverage Chromium gives a scaled card whose `url()` background is clipped by `border-radius` / `overflow: hidden`.
 *
 * Measured mechanism (docs/remotion-upgrade/slice-urlbg.md, harness/zz-*.mjs, real Chromium, software raster):
 *  1. the rounded clip of a transformed card is a path clip: its coverage is exact horizontally but quantised to quarters (4 sub-scanlines) vertically;
 *  2. the card's picture is drawn with its own anti-aliased dest rect, so on an edge where the picture's dest rect and the clip meet at the same device
 *     edge the two coverages MULTIPLY (an edge pixel .867 covered shows .75), and whether they meet depends on the 1/64 px layout fractions of the box
 *     in a way that is not a closed rule (it repeats every 1/8 px of width and flips with the position of the right edge, see the slice report).
 * No closed rule fits all edges, but Chromium itself reproduces it exactly when the same box is laid out in an SVG `foreignObject` image (0 differing edge
 * pixels on the six cards of the default scene) PROVIDED the probe uses the very numbers of the live card: the layout box in 1/64 px units and the full
 * double of the scale (writing 392.9219 for 392.921875, or the scale to 4 digits, flipped the decision on one of the six cards; shifting the whole probe by
 * integers does not). With the card's real picture embedded (a data URL) the crop of the probe IS the card's picture layer (0.02-0.07 mean abs diff against
 * the live card, vs thousands of differing pixels for a canvas `drawImage`): resampling, tile size and edge coverage included. For a picture that cannot be
 * embedded, two probes (a same-size white picture and a plain white background) give the picture's own edge factor, which the export multiplies in.
 */

export interface ProbeCard {
  /** layout box of the (untransformed) card in the stage, css px (multiples of 1/64) */
  left: number
  top: number
  width: number
  height: number
  /** the card's computed `transform: scale()` factor */
  scale: number
  /** computed `border-radius` (a css string, e.g. "14px") and `overflow` */
  borderRadius: string
  overflow: string
  /** computed single `url()` layer */
  size: string
  position: string
  repeat: string
  /** natural size of the picture */
  imageWidth: number
  imageHeight: number
  /** whole-pixel bounds (device px) the factor canvas covers */
  boundsX: number
  boundsY: number
  boundsW: number
  boundsH: number
}

/** Longest side of the white stand-in picture: Chromium's cover / contain maths depends on the aspect, the stand-in keeps it. */
export const PROBE_IMAGE_MAX = 2048

/** Size of the white stand-in picture for a natural size (same aspect, at most `PROBE_IMAGE_MAX`). */
export function probeImageSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, PROBE_IMAGE_MAX / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** Exact decimal form: the probe must lay the box out with the very numbers (1/64 px multiples, the full scale) the live card has. */
const exact = (v: number): string => `${v}`

/** The card's CSS in the probe (`background` is the whole shorthand), shifted by the whole-pixel origin of the layer bounds (an integer shift does not change the result: harness/zz-fo3.mjs). */
export function probeCardCss(p: ProbeCard, background: string): string {
  return [
    'position:absolute',
    `left:${exact(p.left - p.boundsX)}px`,
    `top:${exact(p.top - p.boundsY)}px`,
    `width:${exact(p.width)}px`,
    `height:${exact(p.height)}px`,
    `border-radius:${p.borderRadius}`,
    `overflow:${p.overflow}`,
    `transform:scale(${p.scale})`,
    'transform-origin:50% 50%',
    `background:${background}`,
  ].join(';')
}

/** A probe document (an SVG image of the layer's bounds): a stage holding the card with `background`. */
export function probeSvg(p: ProbeCard, background: string, stage = '#000'): string {
  const W = p.boundsW
  const H = p.boundsH
  const body = `<div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${stage}"><div style="${probeCardCss(p, background)}"></div></div>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${body}</foreignObject></svg>`
}

/** The background of the picture probe: the white stand-in with the card's own size / position / repeat. */
export function probeImageBackground(p: ProbeCard, whiteImageUrl: string): string {
  return `url(${whiteImageUrl}) ${p.position} / ${p.size} ${p.repeat}`
}

export function probeKey(p: ProbeCard): string {
  return [p.left, p.top, p.width, p.height, p.scale, p.boundsX, p.boundsY, p.boundsW, p.boundsH].map(exact).join(',') + `|${p.borderRadius}|${p.overflow}|${p.size}|${p.position}|${p.repeat}|${p.imageWidth}x${p.imageHeight}`
}

/**
 * The picture's own edge factor from the two decoded probes (RGBA of the W x H crop, white card on black): the red channel of the picture probe over the red
 * channel of the plain-background probe where the plain card shows, 1 elsewhere. Returns the alpha plane (0..255) of the W x H factor.
 */
export function edgeFactorAlpha(withPicture: ArrayLike<number>, plain: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h)
  for (let i = 0; i < w * h; i++) {
    const a = withPicture[i * 4]
    const b = plain[i * 4]
    // a plain card pixel below ~3 % coverage carries no edge to correct (and a division by an 8-bit value there is noise)
    out[i] = b < 8 ? 255 : Math.min(255, Math.round((a / b) * 255))
  }
  return out
}

/** Largest picture (as a data URL, characters) embedded in a probe; a bigger one falls back to the white stand-in and the edge factor. */
export const PROBE_PICTURE_MAX_CHARS = 600_000
/** Largest picture (natural pixels) re-encoded as a data URL for a probe. */
export const PROBE_PICTURE_MAX_PIXELS = 1_200_000

/** Whether the probe can carry this picture: a `data:` URL of bounded size (an SVG image cannot load anything else). */
export function embeddableDataUrl(url: string): boolean {
  return /^data:image\//i.test(url) && url.length <= PROBE_PICTURE_MAX_CHARS
}

const encoded = new Map<string, string | null>()
/** The picture as a data URL a probe can embed (re-encoded from the decoded element for an http(s) / blob url), null when it is too big or tainted. */
export function pictureDataUrl(url: string, img: HTMLImageElement): string | null {
  if (embeddableDataUrl(url)) return url
  if (/^data:/i.test(url)) return null
  if (encoded.has(url)) return encoded.get(url) ?? null
  let out: string | null = null
  try {
    if (img.naturalWidth * img.naturalHeight <= PROBE_PICTURE_MAX_PIXELS) {
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const x = c.getContext('2d')
      if (x) {
        x.drawImage(img, 0, 0)
        const d = c.toDataURL('image/png')
        out = d.length <= PROBE_PICTURE_MAX_CHARS ? d : null
      }
    }
  } catch {
    out = null
  }
  encoded.set(url, out)
  return out
}

export interface ProbeResult {
  /** the card's picture exactly as Chromium paints it (clip and picture edge coverage included), RGBA, transparent outside; null = use `factor` */
  picture: HTMLCanvasElement | null
  /** alpha = the picture's own edge coverage factor (white stand-in probe); null = none */
  factor: HTMLCanvasElement | null
}

interface Entry {
  img: HTMLImageElement
  plain: HTMLImageElement | null
  result: ProbeResult | null
  failed: boolean
}

const cache = new Map<string, Entry>()
const whiteImages = new Map<string, string>()
const CACHE_LIMIT = 48

let enabled = true
/** Harness/test hook: false = no probe at all (the state before slice urlbg). */
export function setCardEdgeProbeEnabled(value: boolean): void {
  enabled = value
}
export function cardEdgeProbeEnabled(): boolean {
  return enabled
}

let pictureMode = true
/** Harness/test hook: false = never embed the real picture (always the white stand-in + edge factor). */
export function setCardProbePictureEnabled(value: boolean): void {
  pictureMode = value
}

function whiteImageUrl(w: number, h: number): string | null {
  const key = `${w}x${h}`
  const known = whiteImages.get(key)
  if (known) return known
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d')
  if (!x) return null
  x.fillStyle = '#fff'
  x.fillRect(0, 0, w, h)
  const url = c.toDataURL('image/png')
  whiteImages.set(key, url)
  return url
}

const svgImage = (svg: string): HTMLImageElement => {
  const im = new Image()
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  return im
}

function readCrop(im: HTMLImageElement, p: ProbeCard): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const c = document.createElement('canvas')
  c.width = p.boundsW
  c.height = p.boundsH
  const x = c.getContext('2d', { willReadFrequently: true })
  if (!x) return null
  x.drawImage(im, 0, 0)
  return { canvas: c, ctx: x }
}

/**
 * The probe of a card: with `pictureUrl` (a data URL of the real picture) the card is laid out and painted by Chromium itself and the crop is the exact
 * picture layer; without it, the white stand-in pair gives the picture's edge factor. null while the probe loads (its images are pushed to `pending`, the
 * caller paints again once they have loaded) or when it cannot be made (the picture is then drawn as before).
 */
export function cardProbe(p: ProbeCard, pictureUrl: string | null, pending: HTMLImageElement[]): ProbeResult | null {
  if (!enabled || typeof document === 'undefined') return null
  const real = pictureMode ? pictureUrl : null
  const key = (real ? `P${real.length}:${real.slice(-48)}|` : 'F|') + probeKey(p)
  let entry = cache.get(key)
  if (!entry) {
    if (real) {
      entry = { img: svgImage(probeSvg(p, `url(${real}) ${p.position} / ${p.size} ${p.repeat}`, 'transparent')), plain: null, result: null, failed: false }
    } else {
      const size = probeImageSize(p.imageWidth, p.imageHeight)
      const white = whiteImageUrl(size.w, size.h)
      if (!white) return null
      entry = { img: svgImage(probeSvg(p, probeImageBackground(p, white))), plain: svgImage(probeSvg(p, '#fff')), result: null, failed: false }
    }
    cache.set(key, entry)
    if (cache.size > CACHE_LIMIT) { const first = cache.keys().next().value; if (first !== undefined) cache.delete(first) }
  } else {
    // most recently used last
    cache.delete(key)
    cache.set(key, entry)
  }
  if (entry.result) return entry.result
  if (entry.failed) return null
  const imgs = entry.plain ? [entry.img, entry.plain] : [entry.img]
  const waiting = imgs.filter((im) => !im.complete)
  if (waiting.length) { pending.push(...waiting); return null }
  if (imgs.some((im) => im.naturalWidth === 0)) { entry.failed = true; return null }
  try {
    const a = readCrop(entry.img, p)
    if (!a) { entry.failed = true; return null }
    if (!entry.plain) {
      entry.result = { picture: a.canvas, factor: null }
      return entry.result
    }
    const b = readCrop(entry.plain, p)
    if (!b) { entry.failed = true; return null }
    const alpha = edgeFactorAlpha(a.ctx.getImageData(0, 0, p.boundsW, p.boundsH).data, b.ctx.getImageData(0, 0, p.boundsW, p.boundsH).data, p.boundsW, p.boundsH)
    const out = document.createElement('canvas')
    out.width = p.boundsW
    out.height = p.boundsH
    const octx = out.getContext('2d')
    if (!octx) { entry.failed = true; return null }
    const id = octx.createImageData(p.boundsW, p.boundsH)
    for (let i = 0; i < alpha.length; i++) id.data[i * 4 + 3] = alpha[i]
    octx.putImageData(id, 0, 0)
    entry.result = { picture: null, factor: out }
    return entry.result
  } catch {
    entry.failed = true
    return null
  }
}

/** Test hook: empties the probe caches. */
export function clearCardEdgeProbeCache(): void {
  cache.clear()
  whiteImages.clear()
  encoded.clear()
}
