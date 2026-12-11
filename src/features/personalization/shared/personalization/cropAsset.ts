/**
 * Crops a discovered photo to a target aspect ratio, on the device, for free. The photo is read the same way background
 * removal reads it (a data URL as it is, a website image directly or through the same-origin download proxy), then cut with
 * `cropToAspect`. The original is never changed: the caller stores the result as an edit and can restore the original.
 */
import { loadImageBlob } from './backgroundRemoval/loadImageBlob'
import { cropToAspect } from './imageFit'

/** The largest side of a saved crop. Big enough for a 1080p frame, small enough to keep a data URL light. */
export const CROP_MAX_SIDE = 2048

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('This image could not be read.'))
    reader.readAsDataURL(blob)
  })

/** The picture a crop starts from. A photo that was already cropped starts again from the untouched original, so changing
 *  the video's shape never cuts further into an earlier crop; anything else starts from what is shown now. */
export const cropSourceUrl = (asset: {
  previewUrl: string
  originalPreviewUrl?: string
  editedDataUrl?: string
  editMetadata?: { operation?: string }
}): string =>
  asset.editMetadata?.operation === 'crop'
    ? asset.originalPreviewUrl || asset.previewUrl
    : asset.editedDataUrl || asset.previewUrl

const throwIfAborted = (signal?: AbortSignal) => {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
}

/** The cropped data URL, or null when the photo already has that shape and size (nothing to change, nothing to save). */
export async function cropAssetToAspect(
  url: string,
  aspect: string,
  opts: { signal?: AbortSignal; anonymous?: boolean; transparent?: boolean } = {},
): Promise<string | null> {
  throwIfAborted(opts.signal)
  const input = url.startsWith('data:') ? url : await blobToDataUrl(await loadImageBlob(url, { signal: opts.signal, anonymous: opts.anonymous }))
  // The caller may have closed the viewer while the photo was loading: save nothing for a crop nobody wants any more.
  throwIfAborted(opts.signal)
  // A cutout keeps its transparent edges (PNG); a photo is saved smaller as JPEG.
  const out = await cropToAspect(input, aspect, opts.transparent
    ? { maxSide: CROP_MAX_SIDE, type: 'image/png' }
    : { maxSide: CROP_MAX_SIDE, type: 'image/jpeg', quality: 0.92 })
  // And once more after the cut, so a stopped crop never reaches the caller's save.
  throwIfAborted(opts.signal)
  return out === input ? null : out
}
