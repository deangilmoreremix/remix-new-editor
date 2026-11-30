/**
 * A moving crop anchor: where the footage is anchored (0..1) at chosen frames, so a narrow crop (9:16, 1:1, 4:5)
 * follows the subject. Pure function of (settings, frame): the live Player, the editor and the export agree.
 */
export interface FocusPoint {
  frame: number
  x: number
  y: number
  /** The subject's centre in the SOURCE footage (0..1), so the anchor can be recomputed for another video shape. */
  sx?: number
  sy?: number
}
export const MAX_FOCUS_POINTS = 48

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export function normalizeFocusTrack(raw: unknown): FocusPoint[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const byFrame = new Map<number, FocusPoint>()
  for (const r of raw) {
    const p = r as Partial<FocusPoint> | null
    if (!p || typeof p.frame !== 'number' || typeof p.x !== 'number' || typeof p.y !== 'number') continue
    if (![p.frame, p.x, p.y].every(Number.isFinite)) continue
    const frame = Math.max(0, Math.round(p.frame))
    const q = p as Partial<FocusPoint>
    byFrame.set(frame, { frame, x: clamp01(p.x), y: clamp01(p.y), ...(typeof q.sx === 'number' && typeof q.sy === 'number' && Number.isFinite(q.sx) && Number.isFinite(q.sy) ? { sx: clamp01(q.sx), sy: clamp01(q.sy) } : {}) })
  }
  const list = [...byFrame.values()].sort((a, b) => a.frame - b.frame).slice(0, MAX_FOCUS_POINTS)
  return list.length ? list : undefined
}

/** The anchor at a frame: the moving track when there is one (linear between points, held outside), else the fixed anchor. */
export function focusAt(settings: { videoFocus?: { x: number; y: number }; videoFocusTrack?: FocusPoint[] }, frame: number): { x: number; y: number } | undefined {
  const t = settings.videoFocusTrack
  if (!t || t.length === 0) return settings.videoFocus
  if (frame <= t[0]!.frame) return { x: t[0]!.x, y: t[0]!.y }
  const last = t[t.length - 1]!
  if (frame >= last.frame) return { x: last.x, y: last.y }
  let i = 0
  while (i < t.length - 2 && frame >= t[i + 1]!.frame) i++
  const a = t[i]!, b = t[i + 1]!
  const k = (frame - a.frame) / Math.max(1, b.frame - a.frame)
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
}

/** CSS `object-position` for the footage at a frame, or undefined for the default centre. */
export function focusPositionAt(settings: Parameters<typeof focusAt>[0], frame: number): string | undefined {
  const f = focusAt(settings, frame)
  return f ? `${(f.x * 100).toFixed(2)}% ${(f.y * 100).toFixed(2)}%` : undefined
}

/**
 * Where the footage is drawn (px) so the crop is anchored at `focus`, like CSS `object-fit: cover; object-position: fx fy`.
 * The browser's own object-position cannot be used: the browser export draws `cover` footage centred and ignores it, so the
 * focus crop is drawn by our own canvas code (FocusBackdrop), which preview and export both run.
 */
export function focusCoverRect(srcW: number, srcH: number, w: number, h: number, focus: { x: number; y: number }): { x: number; y: number; w: number; h: number } {
  if (!(srcW > 0 && srcH > 0 && w > 0 && h > 0)) return { x: 0, y: 0, w, h }
  const s = Math.max(w / srcW, h / srcH)
  const dw = srcW * s, dh = srcH * s
  return { x: -(dw - w) * Math.min(1, Math.max(0, focus.x)) || 0, y: -(dh - h) * Math.min(1, Math.max(0, focus.y)) || 0, w: dw, h: dh }
}

export const hasFocus = (s: { videoFocus?: unknown; videoFocusTrack?: readonly unknown[] }): boolean => Boolean(s.videoFocus) || Boolean(s.videoFocusTrack?.length)

/** The anchor that puts a subject centred at (cx, cy) of the source in the middle of a crop; 0.5 on an axis with nothing to crop. */
export function anchorForCenter(cx: number, cy: number, src: { w: number; h: number }, comp: { w: number; h: number }): { x: number; y: number } {
  const s = Math.max(comp.w / src.w, comp.h / src.h)
  const ovX = src.w * s - comp.w, ovY = src.h * s - comp.h
  return { x: ovX > 0.5 ? clamp01((cx * src.w * s - comp.w / 2) / ovX) : 0.5, y: ovY > 0.5 ? clamp01((cy * src.h * s - comp.h / 2) / ovY) : 0.5 }
}

/**
 * The follow-the-subject track for another video shape. The anchors only mean something for the shape they were planned for, so a
 * 9:16 track reused on a 1:1 export would frame the wrong part. Points that remember the subject's centre are recomputed; a track
 * that cannot be recomputed (older projects) is dropped, which gives a centred crop rather than a wrong one.
 */
export function retargetFocusTrack<T extends { videoFocusTrack?: FocusPoint[]; videoFocusSrc?: { w: number; h: number } }>(s: T, comp: { w: number; h: number }): T {
  const t = s.videoFocusTrack
  if (!t?.length) return s
  const src = s.videoFocusSrc
  if (!src || !t.every((p) => typeof p.sx === 'number' && typeof p.sy === 'number')) { const { videoFocusTrack: _drop, ...rest } = s; return rest as T }
  return { ...s, videoFocusTrack: t.map((p) => ({ ...p, ...anchorForCenter(p.sx!, p.sy!, src, comp) })) }
}
