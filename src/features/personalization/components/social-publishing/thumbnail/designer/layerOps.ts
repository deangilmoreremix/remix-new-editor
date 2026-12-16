/**
 * Editing helpers for one layer at a time: copy and paste (also into another design opened in the same tab), align to the
 * canvas, and flip a picture. Pure functions over the design, so each one is a single undo step in the designer.
 */
import { clampLayer, newId, type DesignProject, type ImageLayer, type Layer } from './model'

export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/** What was last copied. Kept in memory for this tab only (a copy is not sent anywhere). */
let clipboard: Layer | null = null
export const copiedLayer = (): Layer | null => clipboard
export const clearCopied = () => { clipboard = null }

export function copyLayer(p: DesignProject, id: string): boolean {
  const l = p.layers.find((x) => x.id === id)
  if (!l) return false
  clipboard = structuredClone(l)
  return true
}

/** Puts the copied layer on top, nudged so it can be seen apart from the original, and inside the canvas. */
export function pasteLayer(p: DesignProject, source: Layer | null = clipboard): { project: DesignProject; id: string | null } {
  if (!source) return { project: p, id: null }
  const nudge = Math.round(p.width * 0.02)
  const copy = clampLayer(p, { ...structuredClone(source), id: newId(source.kind), name: /copy$/.test(source.name) ? source.name : `${source.name} copy`, x: source.x + nudge, y: source.y + nudge, locked: false, hidden: false } as Layer)
  return { project: { ...p, layers: [...p.layers, copy] }, id: copy.id }
}

/** Moves a layer's box to an edge or the middle of the canvas. A rotated layer is aligned by its unrotated box. */
export function alignLayer(p: DesignProject, id: string, to: AlignTo): DesignProject {
  return {
    ...p,
    layers: p.layers.map((l) => {
      if (l.id !== id || l.locked) return l
      switch (to) {
        case 'left': return { ...l, x: 0 }
        case 'center': return { ...l, x: Math.round((p.width - l.w) / 2) }
        case 'right': return { ...l, x: Math.round(p.width - l.w) }
        case 'top': return { ...l, y: 0 }
        case 'middle': return { ...l, y: Math.round((p.height - l.h) / 2) }
        default: return { ...l, y: Math.round(p.height - l.h) }
      }
    }),
  }
}

/** Mirrors a picture layer. Text and shapes are left as they are (mirrored text would be unreadable). */
export function flipLayer(p: DesignProject, id: string, axis: 'x' | 'y'): DesignProject {
  return {
    ...p,
    layers: p.layers.map((l) => {
      if (l.id !== id || l.kind !== 'image' || l.locked) return l
      const img = l as ImageLayer
      return axis === 'x' ? { ...img, flipX: !img.flipX } : { ...img, flipY: !img.flipY }
    }),
  }
}

const movable = (p: DesignProject, ids: readonly string[]) => p.layers.filter((l) => ids.includes(l.id) && !l.locked)

/** Aligns several layers to each other (to the outer edge or middle of the box that holds them all). Locked layers stay put. */
export function alignMany(p: DesignProject, ids: readonly string[], to: AlignTo): DesignProject {
  const set = movable(p, ids)
  if (set.length < 2) return p
  const left = Math.min(...set.map((l) => l.x)), top = Math.min(...set.map((l) => l.y))
  const right = Math.max(...set.map((l) => l.x + l.w)), bottom = Math.max(...set.map((l) => l.y + l.h))
  const pos = (l: Layer): { x?: number; y?: number } => {
    switch (to) {
      case 'left': return { x: left }
      case 'center': return { x: Math.round((left + right - l.w) / 2) }
      case 'right': return { x: right - l.w }
      case 'top': return { y: top }
      case 'middle': return { y: Math.round((top + bottom - l.h) / 2) }
      default: return { y: bottom - l.h }
    }
  }
  const chosen = new Set(set.map((l) => l.id))
  return { ...p, layers: p.layers.map((l) => (chosen.has(l.id) ? { ...l, ...pos(l) } : l)) }
}

/** Spreads three or more layers so the gaps between them are equal; the two outermost stay where they are. */
export function distributeMany(p: DesignProject, ids: readonly string[], axis: 'x' | 'y'): DesignProject {
  const set = movable(p, ids)
  if (set.length < 3) return p
  const start = axis === 'x' ? 'x' : 'y', size = axis === 'x' ? 'w' : 'h'
  const sorted = [...set].sort((a, b) => a[start] - b[start])
  const first = sorted[0], last = sorted[sorted.length - 1]
  const span = last[start] + last[size] - first[start]
  const gap = (span - sorted.reduce((n, l) => n + l[size], 0)) / (sorted.length - 1)
  let cursor = first[start] + first[size] + gap
  const next = new Map<string, number>()
  for (const l of sorted.slice(1, -1)) { next.set(l.id, Math.round(cursor)); cursor += l[size] + gap }
  return { ...p, layers: p.layers.map((l) => (next.has(l.id) ? { ...l, [start]: next.get(l.id)! } : l)) }
}

/** Removes every unlocked layer in the list. */
export function removeMany(p: DesignProject, ids: readonly string[]): DesignProject {
  const gone = new Set(movable(p, ids).map((l) => l.id))
  return gone.size ? { ...p, layers: p.layers.filter((l) => !gone.has(l.id)) } : p
}
