/**
 * Image metadata report: format, size, EXIF presence / orientation / GPS, and a resize + compress recommendation.
 * `buildImageReport` is pure (it takes already-read facts). `readImageFacts` reads a File in the browser using
 * `exifreader` (lazy-loaded) plus a byte-level sniff for format and pixel dimensions.
 * Anything labelled `estimated` is a rule-of-thumb guess; the measured result comes from `imageOptimize.optimizeImage`.
 */

export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'gif' | 'avif' | 'heic' | 'unknown'

export interface ExifFacts {
  /** True when an EXIF block with at least one tag was found. */
  hasExif: boolean
  hasXmp: boolean
  hasIcc: boolean
  /** EXIF orientation 1-8, when present. */
  orientation?: number
  gps?: { lat: number; lon: number }
  make?: string
  model?: string
  software?: string
  dateTime?: string
}

export interface ImageFacts {
  name: string
  bytes: number
  format: ImageFormat
  width: number
  height: number
  hasAlpha?: boolean
  exif: ExifFacts
}

export type Severity = 'info' | 'warn'
export interface ReportNote { code: string; severity: Severity; message: string }

export interface Recommendation {
  action: 'none' | 'compress' | 'resize' | 'resize-compress' | 'convert'
  targetFormat: 'jpeg' | 'webp' | 'png'
  targetWidth: number
  targetHeight: number
  quality: number
  /** A rule-of-thumb guess, not a measurement. */
  estimatedBytes: number
  estimatedSavingsPct: number
  basis: 'estimate'
  reasons: string[]
}

export interface ImageReport {
  facts: ImageFacts
  /** Size as displayed once EXIF orientation is applied. */
  displayWidth: number
  displayHeight: number
  megapixels: number
  bytesPerPixel: number
  notes: ReportNote[]
  recommendation: Recommendation
}

export const WEB_MAX_SIDE = 2048
export const HEAVY_BYTES = 500 * 1024
export const MIME: Record<ImageFormat, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heic: 'image/heic', unknown: 'application/octet-stream' }

const ascii = (b: Uint8Array, s: number, e: number) => String.fromCharCode(...b.subarray(s, e))

export function sniffFormat(b: Uint8Array): ImageFormat {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'png'
  if (b.length >= 6 && ascii(b, 0, 3) === 'GIF') return 'gif'
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp'
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12)
    if (brand === 'avif' || brand === 'avis') return 'avif'
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return 'heic'
  }
  return 'unknown'
}

/** Pixel size straight from the file header (JPEG, PNG, GIF, WebP). Null for anything else. */
export function readDimensions(b: Uint8Array): { width: number; height: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  switch (sniffFormat(b)) {
    case 'png': return b.length >= 24 ? { width: dv.getUint32(16), height: dv.getUint32(20) } : null
    case 'gif': return b.length >= 10 ? { width: dv.getUint16(6, true), height: dv.getUint16(8, true) } : null
    case 'jpeg': {
      let i = 2
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue }
        const m = b[i + 1]!
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue }
        const len = dv.getUint16(i + 2)
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: dv.getUint16(i + 7), height: dv.getUint16(i + 5) }
        i += 2 + len
      }
      return null
    }
    case 'webp': {
      const kind = ascii(b, 12, 16)
      if (kind === 'VP8X' && b.length >= 30) return { width: 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), height: 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)) }
      if (kind === 'VP8L' && b.length >= 25) { const v = dv.getUint32(21, true); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 } }
      if (kind === 'VP8 ' && b.length >= 30) return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff }
      return null
    }
    default: return null
  }
}

const swaps = (o?: number) => !!o && o >= 5 && o <= 8

/**
 * Rule-of-thumb size after a canvas re-encode. A guess, labelled as such; the real number is measured after optimising.
 * Lossy sources scale with pixel count (times 0.8 for a lower quality setting); PNG sources use typical bytes per pixel.
 */
function estimateBytes(src: { format: ImageFormat; bytes: number; pixels: number; flat: boolean }, target: { width: number; height: number; format: 'jpeg' | 'webp' | 'png'; quality: number }): number {
  const tpx = target.width * target.height
  if (src.format === 'jpeg' || src.format === 'webp') return Math.max(512, Math.round(src.bytes * (tpx / Math.max(1, src.pixels)) * (target.format === 'webp' && src.format === 'jpeg' ? 0.7 : 0.8)))
  const bpp = target.format === 'png' ? (src.flat ? 0.3 : 2.2) : target.format === 'webp' ? 0.04 + 0.2 * target.quality : 0.06 + 0.3 * target.quality
  return Math.max(512, Math.round(tpx * bpp * (src.flat && target.format !== 'png' ? 0.4 : 1)))
}

export function buildImageReport(facts: ImageFacts, opts: { maxSide?: number } = {}): ImageReport {
  const maxSide = opts.maxSide ?? WEB_MAX_SIDE
  const { exif } = facts
  const flip = swaps(exif.orientation)
  const displayWidth = flip ? facts.height : facts.width
  const displayHeight = flip ? facts.width : facts.height
  const px = Math.max(1, displayWidth * displayHeight)
  const bytesPerPixel = facts.bytes / px
  const notes: ReportNote[] = []
  const note = (code: string, severity: Severity, message: string) => notes.push({ code, severity, message })

  if (exif.gps) note('gps-present', 'warn', `Contains GPS location (${exif.gps.lat.toFixed(4)}, ${exif.gps.lon.toFixed(4)}). Publishing this file shares where it was taken; the optimised copy has all location data stripped.`)
  else if (exif.hasExif) note('gps-absent', 'info', 'No GPS location in the EXIF data (it may have been stripped already).')
  else note('no-exif', 'info', 'No EXIF block found: location, camera and orientation data are absent.')
  if (exif.orientation && exif.orientation !== 1) note('orientation', 'warn', `EXIF orientation is ${exif.orientation}: some viewers show it rotated. The optimised copy bakes the rotation into the pixels.`)
  if (exif.make || exif.model) note('camera', 'info', `Camera: ${[exif.make, exif.model].filter(Boolean).join(' ')}.`)
  if (exif.software) note('software', 'info', `Edited with: ${exif.software}.`)
  if (exif.hasXmp) note('xmp', 'info', 'Contains XMP metadata (may include author or edit history).')
  if (exif.hasIcc) note('icc', 'info', 'Has an embedded colour profile; re-encoding converts to sRGB, which suits the web.')
  if (facts.format === 'gif') note('gif', 'info', 'Animated GIFs are not re-encoded (a canvas re-encode keeps only the first frame).')
  if (facts.format === 'heic' || facts.format === 'avif') note('format', 'info', 'This format may not decode in every browser; re-encoding needs a browser that can decode it.')

  const reasons: string[] = []
  const longSide = Math.max(displayWidth, displayHeight)
  const needsResize = longSide > maxSide * 1.15
  const k = needsResize ? maxSide / longSide : 1
  const targetWidth = Math.max(1, Math.round(displayWidth * k)), targetHeight = Math.max(1, Math.round(displayHeight * k))
  const flat = facts.format === 'png' && bytesPerPixel < 1.2
  const hasAlpha = facts.hasAlpha ?? facts.format === 'png'
  // Photos stored as PNG gain the most from a lossy format; transparency forces webp/png.
  const photoPng = facts.format === 'png' && !flat
  let targetFormat: Recommendation['targetFormat'] = facts.format === 'png' ? (hasAlpha ? (photoPng ? 'webp' : 'png') : 'jpeg') : facts.format === 'webp' ? 'webp' : 'jpeg'
  const quality = 0.82
  if (needsResize) reasons.push(`Long side is ${longSide}px; ${maxSide}px is plenty for the web.`)
  if (photoPng) reasons.push(`A photo saved as PNG is ${bytesPerPixel.toFixed(1)} bytes per pixel; a lossy format is far smaller.`)
  const heavy = facts.bytes > HEAVY_BYTES
  if (heavy && !needsResize && !photoPng) reasons.push(`File is ${(facts.bytes / 1024).toFixed(0)} KB; re-encoding at quality ${Math.round(quality * 100)} usually shrinks it.`)
  if (facts.format === 'gif' || facts.format === 'unknown') targetFormat = facts.format === 'gif' ? 'png' : 'jpeg'

  const estimatedBytes = estimateBytes({ format: facts.format, bytes: facts.bytes, pixels: px, flat }, { width: targetWidth, height: targetHeight, format: targetFormat, quality })
  // A canvas re-encode does not compress PNG any better than the file already is; only a resize or a format change helps.
  const pngNoGain = facts.format === 'png' && targetFormat === 'png' && !needsResize
  if (pngNoGain && heavy) reasons.push('A canvas re-encode does not shrink PNG files; use a PNG optimiser, or convert to WebP if the picture does not need exact pixels.')
  const skip = facts.format === 'gif' || facts.format === 'unknown' || pngNoGain || (!needsResize && !photoPng && !heavy) || estimatedBytes >= facts.bytes * 0.95
  const action: Recommendation['action'] = skip ? 'none' : needsResize ? 'resize-compress' : photoPng ? 'convert' : 'compress'
  if (skip && !reasons.length) reasons.push('Already small enough for the web.')
  if (skip && estimatedBytes >= facts.bytes * 0.95 && (needsResize || photoPng || heavy)) reasons.push('Re-encoding is not expected to make it meaningfully smaller.')
  const finalBytes = skip ? facts.bytes : estimatedBytes
  return {
    facts, displayWidth, displayHeight, megapixels: Math.round((px / 1e6) * 100) / 100, bytesPerPixel: Math.round(bytesPerPixel * 100) / 100, notes,
    recommendation: {
      action, targetFormat, targetWidth: skip ? displayWidth : targetWidth, targetHeight: skip ? displayHeight : targetHeight, quality,
      estimatedBytes: finalBytes, estimatedSavingsPct: Math.max(0, Math.round((1 - finalBytes / Math.max(1, facts.bytes)) * 100)), basis: 'estimate', reasons,
    },
  }
}

/** Maps the `expanded` output of `ExifReader.load` onto `ExifFacts`. Tolerant of missing pieces. */
export function exifFactsFromTags(tags: any): ExifFacts {
  const t = tags ?? {}
  const exif = t.exif ?? {}
  const str = (v: any) => { const s = v?.description ?? v?.value; return typeof s === 'string' && s.trim() ? s.trim() : Array.isArray(s) && typeof s[0] === 'string' ? s[0].trim() : undefined }
  const o = Number(exif.Orientation?.value)
  const lat = Number(t.gps?.Latitude), lon = Number(t.gps?.Longitude)
  const hasGps = Number.isFinite(lat) && Number.isFinite(lon)
  return {
    hasExif: Object.keys(exif).length > 0 || hasGps,
    hasXmp: !!t.xmp && Object.keys(t.xmp).length > 0,
    hasIcc: !!t.icc && Object.keys(t.icc).length > 0,
    orientation: o >= 1 && o <= 8 ? o : undefined,
    gps: hasGps ? { lat, lon } : undefined,
    make: str(exif.Make), model: str(exif.Model), software: str(exif.Software), dateTime: str(exif.DateTimeOriginal) ?? str(exif.DateTime),
  }
}

/** Browser/worker: reads a File's facts. `exifreader` is imported lazily and a failure to parse EXIF never blocks the report. */
export async function readImageFacts(file: Blob & { name?: string }): Promise<ImageFacts> {
  const buf = await file.arrayBuffer()
  const bytes = new Uint8Array(buf)
  const format = sniffFormat(bytes)
  let exif: ExifFacts = { hasExif: false, hasXmp: false, hasIcc: false }
  try {
    const mod: any = await import('exifreader')
    const ExifReader = mod.default ?? mod
    exif = exifFactsFromTags(ExifReader.load(buf, { expanded: true }))
  } catch { /* no readable metadata: reported as "No EXIF block found" */ }
  let dims = readDimensions(bytes)
  if (!dims && typeof createImageBitmap !== 'undefined') {
    try { const bmp = await createImageBitmap(file, { imageOrientation: 'none' }); dims = { width: bmp.width, height: bmp.height }; bmp.close?.() } catch { /* undecodable */ }
  }
  return { name: file.name ?? 'image', bytes: bytes.length, format, width: dims?.width ?? 0, height: dims?.height ?? 0, hasAlpha: format === 'png' ? bytes[25] === 4 || bytes[25] === 6 : format === 'jpeg' ? false : undefined, exif }
}
