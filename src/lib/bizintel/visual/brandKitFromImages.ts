/**
 * Brand colours from a business's own logo and hero images, in the browser.
 * Decodes each image to a small canvas, runs the in-house palette quantiser (`imageIntel.extractPalette`), merges the
 * palettes (logo counts double) and assigns roles with `buildBrandRoles`. No network except fetching the image URLs the
 * caller passes, no model, no new dependency.
 */
import { extractPalette, type PaletteColor, type PixelBuffer } from '../../../features/personalization/shared/personalization/intelligence/imageIntel'
import { buildBrandRoles, mergePalettes, type BrandRoles } from './colorRoles'

export type BrandImageKind = 'logo' | 'hero'
export interface BrandImageSource { kind: BrandImageKind; source: Blob | string }
export interface BrandKitExtraction { roles: BrandRoles | null; palette: PaletteColor[]; used: number; failed: string[] }

/** Longest side decoded for palette work; plenty for colour, keeps big heroes cheap. */
export const SAMPLE_SIDE = 160
export const LOGO_WEIGHT = 2

/** Pure: palette from raw RGBA pixels (a thin wrapper so tests and callers share one entry point). */
export function paletteFromPixels(buf: PixelBuffer, count = 6): PaletteColor[] {
  return extractPalette(buf, count).palette
}

/** Browser: decode a Blob or URL to RGBA pixels at most `SAMPLE_SIDE` on the long edge. */
export async function pixelsFromSource(source: Blob | string, side = SAMPLE_SIDE): Promise<PixelBuffer> {
  const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source
  const bmp = await createImageBitmap(blob)
  try {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k))
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
    const ctx = (canvas as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D
    ctx.drawImage(bmp, 0, 0, w, h)
    const img = ctx.getImageData(0, 0, w, h)
    return { data: img.data, width: w, height: h }
  } finally {
    bmp.close?.()
  }
}

export async function extractBrandKitFromImages(images: BrandImageSource[], load: (s: Blob | string) => Promise<PixelBuffer> = pixelsFromSource): Promise<BrandKitExtraction> {
  const inputs: { colors: PaletteColor[]; weight: number }[] = []
  const failed: string[] = []
  for (const img of images) {
    try {
      const buf = await load(img.source)
      inputs.push({ colors: paletteFromPixels(buf), weight: img.kind === 'logo' ? LOGO_WEIGHT : 1 })
    } catch {
      failed.push(typeof img.source === 'string' ? img.source : 'uploaded image')
    }
  }
  const palette = mergePalettes(inputs)
  return { roles: buildBrandRoles(palette), palette, used: inputs.length, failed }
}
