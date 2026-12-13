import type { DesignProject, Layer, ShapeLayer, TextLayer } from '../model'

export type PlayStyle = 'dark' | 'light' | 'brand'
const isDisc = (l: Layer): l is ShapeLayer => l.kind === 'shape' && l.name === 'Play button'
const isIcon = (l: Layer): l is TextLayer => l.kind === 'text' && l.name === 'Play icon'

export const hasPlayButton = (p: DesignProject) => p.layers.some(isDisc)
export const playSize = (p: DesignProject): number => p.layers.find(isDisc)?.w ?? 0

/** Resizes (about its centre) and restyles the play button a template drew. Everything else is untouched. */
export function setPlayButton(p: DesignProject, o: { size?: number; style?: PlayStyle; brand?: string }): DesignProject {
  const disc = p.layers.find(isDisc)
  if (!disc) return p
  const dia = Math.max(24, Math.round(o.size ?? disc.w))
  const cx = disc.x + disc.w / 2, cy = disc.y + disc.h / 2
  const style = o.style ?? 'dark'
  const brand = /^#[0-9a-f]{6}$/i.test(o.brand ?? '') ? (o.brand as string) : '#2563eb'
  const fill = style === 'light' ? 'rgba(255,255,255,0.92)' : style === 'brand' ? brand : 'rgba(0,0,0,0.62)'
  const stroke = style === 'light' ? 'rgba(0,0,0,0.35)' : '#ffffff'
  const icon = style === 'light' ? '#111111' : '#ffffff'
  return {
    ...p,
    layers: p.layers.map((l) => {
      // Only a chosen style recolours the button; a size change alone keeps whatever look it already has.
      if (isDisc(l)) return { ...l, x: cx - dia / 2, y: cy - dia / 2, w: dia, h: dia, strokeWidth: Math.max(3, Math.round(dia * 0.06)), ...(o.style ? { fill, stroke } : {}) }
      if (isIcon(l)) return { ...l, x: cx - dia / 2 + dia * 0.06, y: cy - dia * 0.3, w: dia, h: dia * 0.6, fontSize: Math.round(dia * 0.42), ...(o.style ? { color: icon } : {}) }
      return l
    }),
  }
}
