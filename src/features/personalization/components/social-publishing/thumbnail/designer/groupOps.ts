/**
 * Layer groups and multi-layer transforms. Pure (no DOM) so they can be unit tested.
 * A group is the set of layers that share a `groupId`; it is one level deep (grouping layers that are already in a group
 * moves them to the new group). Everything here works on a set of layer ids that is first widened to whole groups.
 */
import { newId, toRad, type DesignProject, type Layer } from './model'

export interface Box { x: number; y: number; w: number; h: number }

/** The ids, widened so that touching one member of a group means all of its members. Hidden or locked members are included in the widening, never dropped. */
export function expandToGroups(p: DesignProject, ids: readonly string[]): string[] {
  const want = new Set(ids)
  const groups = new Set(p.layers.filter((l) => want.has(l.id) && l.groupId).map((l) => l.groupId as string))
  return p.layers.filter((l) => want.has(l.id) || (l.groupId && groups.has(l.groupId))).map((l) => l.id)
}

/** The unrotated corners of a layer's box, turned about its centre. */
function corners(l: Layer): Array<[number, number]> {
  const cx = l.x + l.w / 2, cy = l.y + l.h / 2, r = toRad(l.rotation), c = Math.cos(r), s = Math.sin(r)
  return ([[-l.w / 2, -l.h / 2], [l.w / 2, -l.h / 2], [l.w / 2, l.h / 2], [-l.w / 2, l.h / 2]] as Array<[number, number]>).map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c])
}

/** The smallest upright box around the layers, rotation included. Null when there are none. */
export function boundsOf(layers: readonly Layer[]): Box | null {
  if (!layers.length) return null
  const pts = layers.flatMap(corners)
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

const pick = (p: DesignProject, ids: readonly string[]) => { const set = new Set(ids); return p.layers.filter((l) => set.has(l.id)) }
const mapIds = (p: DesignProject, ids: readonly string[], f: (l: Layer) => Layer): DesignProject => { const set = new Set(ids); return { ...p, layers: p.layers.map((l) => (set.has(l.id) ? f(l) : l)) } }

/** Groups two or more layers. Returns the same project when fewer than two usable layers are given. */
export function groupLayers(p: DesignProject, ids: readonly string[], name = ''): { project: DesignProject; groupId: string | null } {
  const members = pick(p, ids)
  if (members.length < 2) return { project: p, groupId: null }
  const groupId = newId('group')
  const label = name.trim() || 'Group'
  return { project: mapIds(p, members.map((l) => l.id), (l) => ({ ...l, groupId, groupName: label }) as Layer), groupId }
}

export function ungroup(p: DesignProject, groupId: string): DesignProject {
  return { ...p, layers: p.layers.map((l) => { if (l.groupId !== groupId) return l; const { groupId: _g, groupName: _n, ...rest } = l; return rest as Layer }) }
}

export function renameGroup(p: DesignProject, groupId: string, name: string): DesignProject {
  const label = name.trim() || 'Group'
  return { ...p, layers: p.layers.map((l) => (l.groupId === groupId ? ({ ...l, groupName: label } as Layer) : l)) }
}

/** The distinct groups in the project, bottom to top, with their member ids. */
export function groupsIn(p: DesignProject): Array<{ id: string; name: string; ids: string[] }> {
  const out = new Map<string, { id: string; name: string; ids: string[] }>()
  for (const l of p.layers) if (l.groupId) { const g = out.get(l.groupId) ?? { id: l.groupId, name: l.groupName || 'Group', ids: [] }; g.ids.push(l.id); out.set(l.groupId, g) }
  return [...out.values()]
}

/** Moves the layers together. The set's centre is kept on the canvas so a group can never be lost off it. */
export function moveMany(p: DesignProject, ids: readonly string[], dx: number, dy: number): DesignProject {
  const box = boundsOf(pick(p, ids))
  if (!box) return p
  const cx = box.x + box.w / 2 + dx, cy = box.y + box.h / 2 + dy
  const ax = Math.min(p.width, Math.max(0, cx)) - (box.x + box.w / 2), ay = Math.min(p.height, Math.max(0, cy)) - (box.y + box.h / 2)
  return mapIds(p, ids, (l) => ({ ...l, x: Math.round(l.x + ax), y: Math.round(l.y + ay) }) as Layer)
}

/** Scales every layer about `anchor` by the same factor, so shapes keep their proportions. Text size scales with it. */
export function scaleMany(p: DesignProject, ids: readonly string[], anchor: { x: number; y: number }, factor: number): DesignProject {
  const f = Math.max(0.05, factor)
  return mapIds(p, ids, (l) => {
    const cx = l.x + l.w / 2, cy = l.y + l.h / 2
    const ncx = anchor.x + (cx - anchor.x) * f, ncy = anchor.y + (cy - anchor.y) * f
    const w = Math.max(4, Math.round(l.w * f)), h = Math.max(4, Math.round(l.h * f))
    const next = { ...l, w, h, x: Math.round(ncx - w / 2), y: Math.round(ncy - h / 2) } as Layer
    if (next.kind === 'text') next.fontSize = Math.max(4, Math.round(next.fontSize * f * 10) / 10)
    return next
  })
}

/** Turns the layers together about the centre of their box: positions orbit it and each layer turns by the same angle. */
export function rotateMany(p: DesignProject, ids: readonly string[], deg: number): DesignProject {
  const box = boundsOf(pick(p, ids))
  if (!box) return p
  const ox = box.x + box.w / 2, oy = box.y + box.h / 2, r = toRad(deg), c = Math.cos(r), s = Math.sin(r)
  return mapIds(p, ids, (l) => {
    const cx = l.x + l.w / 2 - ox, cy = l.y + l.h / 2 - oy
    const ncx = ox + cx * c - cy * s, ncy = oy + cx * s + cy * c
    return { ...l, x: Math.round(ncx - l.w / 2), y: Math.round(ncy - l.h / 2), rotation: Math.round(((l.rotation + deg) % 360) * 100) / 100 } as Layer
  })
}

/** Copies the layers (a whole group becomes a new group). The copies sit a little down and right and are returned selected. */
export function duplicateMany(p: DesignProject, ids: readonly string[]): { project: DesignProject; ids: string[] } {
  const src = pick(p, ids)
  if (!src.length) return { project: p, ids: [] }
  const offX = Math.round(p.width * 0.02), offY = Math.round(p.height * 0.02)
  const remap = new Map<string, string>()
  const copies = src.map((l) => {
    let groupId = l.groupId
    if (groupId) { if (!remap.has(groupId)) remap.set(groupId, newId('group')); groupId = remap.get(groupId) }
    return { ...l, id: newId(l.kind), name: `${l.name} copy`, x: l.x + offX, y: l.y + offY, locked: false, ...(groupId ? { groupId } : {}) } as Layer
  })
  const lastIdx = Math.max(...src.map((l) => p.layers.indexOf(l)))
  const layers = [...p.layers.slice(0, lastIdx + 1), ...copies, ...p.layers.slice(lastIdx + 1)]
  return { project: { ...p, layers }, ids: copies.map((l) => l.id) }
}

export const setLockedMany = (p: DesignProject, ids: readonly string[], locked: boolean) => mapIds(p, ids, (l) => ({ ...l, locked }) as Layer)
export const setHiddenMany = (p: DesignProject, ids: readonly string[], hidden: boolean) => mapIds(p, ids, (l) => ({ ...l, hidden }) as Layer)

/** Moves the block of layers one step (or to the front or back) while keeping their order among themselves. */
export function reorderMany(p: DesignProject, ids: readonly string[], dir: 'front' | 'back' | 'forward' | 'backward'): DesignProject {
  const set = new Set(ids)
  const block = p.layers.filter((l) => set.has(l.id))
  const rest = p.layers.filter((l) => !set.has(l.id))
  if (!block.length) return p
  const firstIdx = p.layers.findIndex((l) => set.has(l.id))
  const lastIdx = p.layers.length - 1 - [...p.layers].reverse().findIndex((l) => set.has(l.id))
  const restBelowLast = p.layers.slice(0, lastIdx + 1).filter((l) => !set.has(l.id)).length
  const restBelowFirst = p.layers.slice(0, firstIdx).filter((l) => !set.has(l.id)).length
  const at = dir === 'front' ? rest.length : dir === 'back' ? 0 : dir === 'forward' ? Math.min(rest.length, restBelowLast + 1) : Math.max(0, restBelowFirst - 1)
  return { ...p, layers: [...rest.slice(0, at), ...block, ...rest.slice(at)] }
}

/** Ids whose boxes touch the rectangle; hidden and locked layers never count. Used by the drag-to-select box. */
export function layersInRect(p: DesignProject, rect: Box): string[] {
  const rx2 = rect.x + rect.w, ry2 = rect.y + rect.h
  return p.layers.filter((l) => {
    if (l.hidden || l.locked) return false
    const b = boundsOf([l]) as Box
    return b.x < rx2 && b.x + b.w > rect.x && b.y < ry2 && b.y + b.h > rect.y
  }).map((l) => l.id)
}
