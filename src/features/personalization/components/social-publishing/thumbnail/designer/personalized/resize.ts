import type { DesignProject, Layer, TextLayer } from '../model'

/** Scales a whole design uniformly to a new size with the same shape (layers, type, outlines, shadows). */
export function scaleProject(p: DesignProject, width: number): DesignProject {
  const k = width / p.width
  if (!Number.isFinite(k) || k <= 0) return p
  const layers = p.layers.map((l): Layer => {
    const base = { ...l, x: l.x * k, y: l.y * k, w: l.w * k, h: l.h * k }
    if (l.kind === 'text') {
      const t = l as TextLayer
      return { ...base, fontSize: t.fontSize * k, strokeWidth: t.strokeWidth * k, letterSpacing: t.letterSpacing * k,
        shadow: t.shadow ? { ...t.shadow, blur: t.shadow.blur * k, offsetX: t.shadow.offsetX * k, offsetY: t.shadow.offsetY * k } : null,
        box: t.box ? { ...t.box, padding: t.box.padding * k, radius: t.box.radius * k } : null } as Layer
    }
    if (l.kind === 'shape') return { ...base, strokeWidth: l.strokeWidth * k } as Layer
    return base as Layer
  })
  return { ...p, width: Math.round(p.width * k), height: Math.round(p.height * k), background: { ...p.background, blur: p.background.blur * k }, layers }
}

export const sameShape = (a: { width: number; height: number }, b: { width: number; height: number }) => Math.abs(a.width / a.height - b.width / b.height) < 0.01
