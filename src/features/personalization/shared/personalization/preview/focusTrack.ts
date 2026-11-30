/**
 * A moving crop anchor: where the footage is anchored (0..1) at chosen frames, so a narrow crop (9:16, 1:1, 4:5)
 * follows the subject. Pure function of (settings, frame): the live Player, the editor and the export agree.
 */
export interface FocusPoint { frame: number; x: number; y: number }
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
    byFrame.set(frame, { frame, x: clamp01(p.x), y: clamp01(p.y) })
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
