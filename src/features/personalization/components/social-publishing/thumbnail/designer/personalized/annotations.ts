/**
 * Annotation layers for a website screenshot: highlight box or circle, arrow, numbered marker, underline, spotlight
 * (dims everything but one region), callout text and a website label. They are ordinary design layers (movable, resizable,
 * rotatable, recolourable, exported like everything else); this only builds them with sensible starting looks.
 */
import { makeShapeLayer, makeTextLayer, type DesignProject, type Layer, type ShapeLayer, type TextLayer } from '../model'

export type AnnotationKind = 'box' | 'circle' | 'arrow' | 'marker' | 'underline' | 'spotlight' | 'callout' | 'url'

export const ANNOTATIONS: { kind: AnnotationKind; label: string; tip: string }[] = [
  { kind: 'box', label: 'Highlight box', tip: 'An outline round the part of the page you want them to look at' },
  { kind: 'circle', label: 'Highlight circle', tip: 'A round outline for a button or a logo' },
  { kind: 'arrow', label: 'Arrow', tip: 'Points at something. Drag the ends with the squares and turn it with the round knob' },
  { kind: 'marker', label: 'Numbered marker', tip: 'A numbered dot (1, 2, 3 …) for a step or an issue; each new one takes the next number' },
  { kind: 'underline', label: 'Underline', tip: 'A thick line under a headline or a price' },
  { kind: 'spotlight', label: 'Spotlight', tip: 'Dims everything except one region so it stands out' },
  { kind: 'callout', label: 'Callout text', tip: 'A short note in a coloured box' },
  { kind: 'url', label: 'Website label', tip: "The business's web address in a small box" },
]

const ACCENT = '#ef4444'

const countNamed = (p: DesignProject, prefix: string) => p.layers.filter((l) => l.name.startsWith(prefix)).length

/** The layer for one annotation. `text` is the callout wording or the web address; `color` recolours the line / fill. */
export function makeAnnotation(p: DesignProject, kind: AnnotationKind, opts: { text?: string; color?: string } = {}): Layer {
  const color = /^#[0-9a-f]{6}$/i.test(opts.color || '') ? (opts.color as string) : ACCENT
  const side = Math.round(p.height * 0.09)
  switch (kind) {
    case 'box': {
      const l = makeShapeLayer(p, 'rect')
      return { ...l, name: `Highlight box ${countNamed(p, 'Highlight box') + 1}`, fill: 'rgba(0,0,0,0)', stroke: color, radius: 0.08 }
    }
    case 'circle': {
      const l = makeShapeLayer(p, 'circle')
      return { ...l, name: `Highlight circle ${countNamed(p, 'Highlight circle') + 1}`, stroke: color }
    }
    case 'arrow': {
      const l = makeShapeLayer(p, 'arrow')
      return { ...l, name: `Arrow ${countNamed(p, 'Arrow') + 1}`, stroke: color, strokeWidth: Math.max(8, Math.round(p.height * 0.016)) }
    }
    case 'marker': {
      const n = countNamed(p, 'Marker') + 1
      const l: ShapeLayer = makeShapeLayer(p, 'badge')
      return { ...l, name: `Marker ${n}`, label: String(n), fill: color, w: side, h: side, x: Math.round((p.width - side) / 2), y: Math.round((p.height - side) / 2) }
    }
    case 'underline': {
      const l = makeShapeLayer(p, 'divider')
      return { ...l, name: `Underline ${countNamed(p, 'Underline') + 1}`, fill: color, h: Math.max(6, Math.round(p.height * 0.012)) }
    }
    case 'spotlight': {
      const l = makeShapeLayer(p, 'spotlight')
      return { ...l, name: `Spotlight ${countNamed(p, 'Spotlight') + 1}`, stroke: '#ffffff' }
    }
    case 'callout': {
      const t: TextLayer = makeTextLayer(p, 'subtitle', (opts.text || 'Look at this').slice(0, 80))
      return { ...t, name: `Callout ${countNamed(p, 'Callout') + 1}`, color: '#ffffff', box: { color, padding: Math.round(t.fontSize * 0.35), radius: 10 }, shadow: null, strokeWidth: 0 }
    }
    default: {
      const t: TextLayer = makeTextLayer(p, 'subtitle', (opts.text || '').slice(0, 60) || 'yourwebsite.com')
      return { ...t, name: 'Website label', color: '#ffffff', fontSize: Math.round(t.fontSize * 0.7), box: { color: 'rgba(15,23,42,0.88)', padding: Math.round(t.fontSize * 0.3), radius: 8 }, shadow: null, strokeWidth: 0, x: Math.round(p.width * 0.04), y: Math.round(p.height * 0.05) }
    }
  }
}
