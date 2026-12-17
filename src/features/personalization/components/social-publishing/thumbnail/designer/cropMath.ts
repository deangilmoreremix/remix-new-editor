/**
 * Crop and reposition a picture before it is placed: which part of the source picture is kept.
 * Pure arithmetic, so the same result is drawn in the preview and written to the final picture.
 */

export interface CropView {
  /** Wanted width / height of the result. null keeps the picture's own shape (zoom and move only). */
  aspect: number | null
  /** 1 = the whole picture fits; 4 = a quarter of its width and height. */
  zoom: number
  /** Where the middle of the crop sits in the picture, 0 to 1 on each side. */
  cx: number
  cy: number
}

export interface CropRect { sx: number; sy: number; sw: number; sh: number }

export const ASPECTS: ReadonlyArray<{ id: string; label: string; value: number | null }> = [
  { id: 'original', label: 'Original shape', value: null },
  { id: 'square', label: 'Square', value: 1 },
  { id: 'wide', label: 'Wide 16:9', value: 16 / 9 },
  { id: 'photo', label: 'Photo 4:3', value: 4 / 3 },
  { id: 'tall', label: 'Tall 3:4', value: 3 / 4 },
]

export const MIN_ZOOM = 1
export const MAX_ZOOM = 5
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** The part of an `iw` x `ih` picture that is kept. It always lies inside the picture and has the wanted shape. */
export function cropRect(iw: number, ih: number, view: CropView): CropRect {
  const zoom = clamp(Number.isFinite(view.zoom) ? view.zoom : 1, MIN_ZOOM, MAX_ZOOM)
  const target = view.aspect && view.aspect > 0 ? view.aspect : iw / ih
  // The largest rectangle of the wanted shape that fits the picture, then shrunk by the zoom.
  let w = iw
  let h = iw / target
  if (h > ih) { h = ih; w = ih * target }
  w /= zoom; h /= zoom
  const cx = Number.isFinite(view.cx) ? view.cx : 0.5
  const cy = Number.isFinite(view.cy) ? view.cy : 0.5
  const sx = clamp(cx * iw - w / 2, 0, iw - w)
  const sy = clamp(cy * ih - h / 2, 0, ih - h)
  return { sx, sy, sw: w, sh: h }
}

/** Moves the crop by a drag of (dx, dy) screen pixels over a preview `pw` x `ph` pixels wide, keeping it inside the picture. */
export function dragView(iw: number, ih: number, view: CropView, dx: number, dy: number, pw: number, ph: number): CropView {
  const r = cropRect(iw, ih, view)
  // Dragging the picture right shows more of its left side, so the crop moves the other way.
  const cx = (r.sx + r.sw / 2 - (dx / pw) * r.sw) / iw
  const cy = (r.sy + r.sh / 2 - (dy / ph) * r.sh) / ih
  const next = { ...view, cx: clamp(cx, 0, 1), cy: clamp(cy, 0, 1) }
  const n = cropRect(iw, ih, next)
  return { ...next, cx: (n.sx + n.sw / 2) / iw, cy: (n.sy + n.sh / 2) / ih }
}

/** The result's size in pixels: the kept part at full resolution, limited to `maxEdge` on its longer side. */
export function outputSize(rect: CropRect, maxEdge = 1600): { w: number; h: number } {
  const scale = Math.min(1, maxEdge / Math.max(rect.sw, rect.sh))
  return { w: Math.max(1, Math.round(rect.sw * scale)), h: Math.max(1, Math.round(rect.sh * scale)) }
}
