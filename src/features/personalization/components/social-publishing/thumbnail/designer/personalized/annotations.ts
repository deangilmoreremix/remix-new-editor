/**
 * Annotation layers for a website screenshot: highlight box or circle, arrow, numbered marker, underline, spotlight
 * (dims everything but one region), callout text and a website label. They are ordinary design layers (movable, resizable,
 * rotatable, recolourable, exported like everything else); this only builds them with sensible starting looks.
 */
import { makeShapeLayer, makeTextLayer, newId, type DesignProject, type Layer, type ShapeLayer, type TextLayer } from '../model'

export type AnnotationKind = 'box' | 'circle' | 'arrow' | 'curve' | 'scribble' | 'marker' | 'note' | 'underline' | 'highlight' | 'spotlight' | 'callout' | 'url'

export const ANNOTATIONS: { kind: AnnotationKind; label: string; tip: string }[] = [
  { kind: 'box', label: 'Highlight box', tip: 'An outline round the part of the page you want them to look at' },
  { kind: 'circle', label: 'Highlight circle', tip: 'A round outline for a button or a logo' },
  { kind: 'arrow', label: 'Arrow', tip: 'Points at something. Drag the ends with the squares and turn it with the round knob' },
  { kind: 'curve', label: 'Curved arrow', tip: 'An arrow that bows round something. The Bend slider changes how much' },
  { kind: 'scribble', label: 'Handwritten arrow', tip: 'A hand-drawn style arrow that looks sketched on the page' },
  { kind: 'marker', label: 'Numbered marker', tip: 'A numbered dot (1, 2, 3 …) for a step or an issue; each new one takes the next number' },
  { kind: 'note', label: 'Numbered note', tip: 'A numbered dot with a short note beside it. Edit the note text, and move the two together' },
  { kind: 'underline', label: 'Underline', tip: 'A thick line under a headline or a price' },
  { kind: 'highlight', label: 'Highlighter', tip: 'A see-through coloured band over a heading, a price or a button, like a highlighter pen' },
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
    case 'curve': {
      const l = makeShapeLayer(p, 'curve')
      return { ...l, name: `Curved arrow ${countNamed(p, 'Curved arrow') + 1}`, stroke: color, strokeWidth: Math.max(8, Math.round(p.height * 0.016)), bend: 0.45 }
    }
    case 'scribble': {
      const l = makeShapeLayer(p, 'scribble')
      return { ...l, name: `Handwritten arrow ${countNamed(p, 'Handwritten arrow') + 1}`, stroke: color, strokeWidth: Math.max(7, Math.round(p.height * 0.014)) }
    }
    case 'highlight': {
      const l = makeShapeLayer(p, 'rect')
      const [r, g, b] = rgbOf(/^#[0-9a-f]{6}$/i.test(opts.color || '') ? (opts.color as string) : '#facc15')
      return { ...l, name: `Highlighter ${countNamed(p, 'Highlighter') + 1}`, fill: `rgba(${r},${g},${b},0.4)`, stroke: 'rgba(0,0,0,0)', strokeWidth: 0, radius: 0.18, h: Math.round(l.h * 0.4) }
    }
    case 'marker':
    case 'note': {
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

const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]

/**
 * The layers for one annotation. Most are one layer; a numbered note is a numbered dot and a text box with the note (both stay
 * separate layers, so the number and the wording are each editable) grouped so they move, scale and hide together.
 */
export function makeAnnotationLayers(p: DesignProject, kind: AnnotationKind, opts: { text?: string; color?: string } = {}): Layer[] {
  if (kind !== 'note') return [makeAnnotation(p, kind, opts)]
  const marker = makeAnnotation(p, 'marker', opts) as ShapeLayer
  const note = makeAnnotation(p, 'callout', { text: opts.text || 'Add your note here', color: opts.color }) as TextLayer
  const side = marker.w
  const gap = Math.round(side * 0.35)
  const x = Math.round(p.width * 0.1)
  const y = Math.round(p.height * 0.38)
  const textX = Math.max(0, Math.min(x + side + gap, p.width - note.w - Math.round(p.width * 0.02)))
  const groupId = newId('group')
  const label = `Note ${marker.label}`
  return [
    { ...marker, x, y, groupId, groupName: label } as Layer,
    { ...note, name: `Note text ${marker.label}`, x: textX, y: Math.round(y + (side - note.h) / 2), groupId, groupName: label } as Layer,
  ]
}

/** The annotation layers that can move for an animated thumbnail: lines, arrows, outlines, highlights and numbered dots (not text, not the dimming spotlight). */
const MOVING_ANNOTATION = /^(Highlight box|Highlight circle|Arrow|Curved arrow|Handwritten arrow|Marker|Underline|Highlighter)\b/
export const isMovingAnnotation = (l: Layer): boolean => l.kind === 'shape' && !l.hidden && MOVING_ANNOTATION.test(l.name)
