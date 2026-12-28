/**
 * Still-image export of one finished frame: PNG (what the renderer draws) or JPEG (a PNG re-encoded on a canvas, over white so a
 * transparent corner never turns black). Free, in the browser, nothing uploaded. The frame itself comes from
 * `captureCompositionFrame`, i.e. the same renderer as the video download.
 */
export type StillFormat = 'png' | 'jpeg'

export const STILL_FORMATS: readonly { id: StillFormat; label: string; extension: string; mime: string }[] = [
  { id: 'png', label: 'PNG', extension: 'png', mime: 'image/png' },
  { id: 'jpeg', label: 'JPEG', extension: 'jpg', mime: 'image/jpeg' },
]

export const JPEG_QUALITY = 0.92

export type StillConvertResult = { ok: true; blob: Blob } | { ok: false; error: string }

/** Re-encodes a PNG blob as JPEG. Never throws. */
export async function pngBlobToJpeg(png: Blob, quality: number = JPEG_QUALITY): Promise<StillConvertResult> {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return { ok: false, error: 'JPEG needs a browser.' }
  try {
    const bitmap = await createImageBitmap(png)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return { ok: false, error: 'This browser could not draw the image.' }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close?.()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', Math.min(1, Math.max(0.1, quality))))
    return blob ? { ok: true, blob } : { ok: false, error: 'This browser could not encode JPEG.' }
  } catch (error) {
    return { ok: false, error: error instanceof Error && error.message ? error.message : 'The image could not be converted.' }
  }
}

/** File name for a still, e.g. `personalized-frame-42.jpg`. */
export function stillFileName(frame: number, format: StillFormat): string {
  const ext = STILL_FORMATS.find((f) => f.id === format)?.extension ?? 'png'
  return `personalized-frame-${Math.max(0, Math.round(frame)) + 1}.${ext}`
}
