/**
 * Browser side of the free photo fixes: reads a picture into pixels, runs one fix from `photoFixes.ts`, and encodes the result as a file. Everything
 * happens on the person's device. Large pictures are scaled down to `MAX_SIDE` first so a 6000-pixel photo does not freeze the page; the fix is made on
 * that copy and the original is never touched (the caller ADDS the result as a new picture).
 */
import { loadImageBlob } from '../backgroundRemoval/loadImageBlob'
import {
  addLogoMark, autoColorCorrect, composeOnBackground, outlineCutout, hasTransparency,
  type Backdrop, type MarkOptions, type Pixels,
} from './photoFixes'

export const MAX_SIDE = 2048

export type PhotoFormat = 'png' | 'jpeg' | 'webp'
export const FORMAT_MIME: Record<PhotoFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }
const FORMAT_EXT: Record<PhotoFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }

export type PhotoFix =
  | { kind: 'color' }
  | { kind: 'outline'; color: string; radiusPx?: number }
  | { kind: 'background'; backdrop: Backdrop | { kind: 'image-url'; url: string } }
  | { kind: 'logo-mark'; logoUrl: string; options?: MarkOptions }
  | { kind: 'convert'; format: PhotoFormat }

export class PhotoFixError extends Error {}

export interface PhotoFixResult { blob: Blob; format: PhotoFormat; notes: string[]; fileName: string }

const TAG: Record<PhotoFix['kind'], string> = { color: 'colour', outline: 'outline', background: 'background', 'logo-mark': 'marked', convert: 'converted' }

/** "photo.jpg" + "colour" + "png" -> "photo-colour.png"; a repeated fix does not stack the tag. */
export function fixedFileName(name: string, kind: PhotoFix['kind'], format: PhotoFormat): string {
  const base = (name || 'image').replace(/\.[a-z0-9]{2,5}$/i, '').replace(new RegExp(`-${TAG[kind]}$`, 'i'), '')
  return `${base}-${TAG[kind]}.${FORMAT_EXT[format]}`
}

async function decode(blob: Blob): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== 'function') throw new PhotoFixError('This browser cannot read pictures for editing.')
  try { return await createImageBitmap(blob) } catch { throw new PhotoFixError('That picture could not be read.') }
}

function canvasOf(w: number, h: number): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } {
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (!ctx) throw new PhotoFixError('This browser cannot edit pictures.')
  return { canvas, ctx }
}

export async function readPixels(url: string, maxSide = MAX_SIDE): Promise<Pixels> {
  let blob: Blob
  try { blob = await loadImageBlob(url) } catch { throw new PhotoFixError('That picture could not be downloaded (the website may block it).') }
  const bmp = await decode(blob)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const { ctx } = canvasOf(w, h)
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close?.()
  const data = ctx.getImageData(0, 0, w, h)
  return { data: data.data, width: w, height: h }
}

export async function encodePixels(p: Pixels, format: PhotoFormat): Promise<Blob> {
  const { canvas, ctx } = canvasOf(p.width, p.height)
  const copy = new Uint8ClampedArray(p.data) // ImageData needs its own ArrayBuffer-backed array
  ctx.putImageData(new ImageData(copy, p.width, p.height), 0, 0)
  const mime = FORMAT_MIME[format]
  if (canvas instanceof HTMLCanvasElement) {
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoFixError('The picture could not be saved.'))), mime, 0.92))
  }
  return await (canvas as OffscreenCanvas).convertToBlob({ type: mime, quality: 0.92 })
}

/** JPEG has no transparency: a see-through picture saved as JPEG would turn black. It is laid on white first, and the note says so. */
function flattenOnWhite(p: Pixels): Pixels {
  return composeOnBackground(p, { kind: 'color', color: '#ffffff' })
}

export async function applyPhotoFix(url: string, name: string, fix: PhotoFix): Promise<PhotoFixResult> {
  const src = await readPixels(url)
  const transparent = hasTransparency(src)
  const notes: string[] = []
  let out: Pixels = src
  // The picture format follows what the fix produces: anything with transparency stays PNG, a plain photo stays PNG too unless the person asked for another.
  let format: PhotoFormat = 'png'

  switch (fix.kind) {
    case 'color': {
      const r = autoColorCorrect(src)
      if (!r.applied) throw new PhotoFixError(r.notes[0] ?? 'This picture already looks balanced.')
      out = r.image
      notes.push(...r.notes)
      break
    }
    case 'outline': {
      const longest = Math.max(src.width, src.height)
      const r = outlineCutout(src, { color: fix.color, radiusPx: fix.radiusPx ?? Math.max(2, Math.round(longest * 0.012)) })
      if (!r) throw new PhotoFixError('Remove the background first. An outline needs a see-through cutout to follow.')
      out = r.image
      notes.push(`Added a ${r.padPx}px outline.`)
      break
    }
    case 'background': {
      if (!transparent) throw new PhotoFixError('Remove the background first. There is no see-through area to fill.')
      // Another picture from the library: read it at a modest size (it is only a backdrop), then it is scaled to cover the cutout's frame.
      const backdrop: Backdrop = fix.backdrop.kind === 'image-url' ? { kind: 'image', image: await readPixels(fix.backdrop.url, 1024) } : fix.backdrop
      out = composeOnBackground(src, backdrop)
      notes.push(backdrop.kind === 'image' ? 'Placed the cutout on the other picture.' : 'Placed the cutout on the new background.')
      break
    }
    case 'logo-mark': {
      const logo = await readPixels(fix.logoUrl, 512)
      out = addLogoMark(src, logo, fix.options)
      notes.push('Added the logo as a small mark in the corner.')
      break
    }
    case 'convert': {
      format = fix.format
      if (format === 'jpeg' && transparent) { out = flattenOnWhite(src); notes.push('JPEG cannot be see-through, so the transparent area was filled with white.') }
      notes.push(`Saved as ${format.toUpperCase()}.`)
      break
    }
  }
  const blob = await encodePixels(out, format)
  return { blob, format, notes, fileName: fixedFileName(name, fix.kind, format) }
}
