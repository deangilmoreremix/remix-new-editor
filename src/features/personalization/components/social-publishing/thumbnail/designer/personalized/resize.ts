import type { DesignProject, ImageLayer, Layer, TextLayer } from '../model'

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
    if (l.kind === 'image') {
      const im = l as ImageLayer
      // Borders, shadows and blur are in pixels, so they scale with the picture.
      return { ...base,
        border: im.border ? { ...im.border, width: im.border.width * k } : im.border,
        shadow: im.shadow ? { ...im.shadow, blur: im.shadow.blur * k, offsetX: im.shadow.offsetX * k, offsetY: im.shadow.offsetY * k } : im.shadow,
        adjust: im.adjust ? { ...im.adjust, blur: im.adjust.blur * k } : im.adjust } as Layer
    }
    if (l.kind === 'shape') return { ...base, strokeWidth: l.strokeWidth * k } as Layer
    return base as Layer
  })
  return { ...p, width: Math.round(p.width * k), height: Math.round(p.height * k), background: { ...p.background, blur: p.background.blur * k }, layers }
}

export const sameShape = (a: { width: number; height: number }, b: { width: number; height: number }) => Math.abs(a.width / a.height - b.width / b.height) < 0.01
/** True only when the target is the project scaled uniformly: the same shape and a height that matches the scaled one (a custom 1000x1010 is not a width-only resize). */
export const isUniformScale = (a: { width: number; height: number }, b: { width: number; height: number }) => sameShape(a, b) && Math.abs(Math.round((a.height * b.width) / a.width) - b.height) <= 1
