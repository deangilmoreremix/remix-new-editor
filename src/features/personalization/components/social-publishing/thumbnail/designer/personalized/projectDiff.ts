/** Plain-words list of what changed between two versions of a design (read from the saved data, not guessed). */
import type { DesignProject, Layer } from '../model'

const kindWord: Record<string, string> = { text: 'text', image: 'picture', shape: 'shape' }
const q = (s: string) => `"${s.length > 40 ? `${s.slice(0, 37)}…` : s}"`

function layerChanges(a: Layer, b: Layer): string[] {
  const out: string[] = []
  if (a.kind === 'text' && b.kind === 'text') {
    if (a.text !== b.text) out.push(`wording changed from ${q(a.text)} to ${q(b.text)}`)
    if (a.color !== b.color) out.push('text colour changed')
    if (a.fontFamily !== b.fontFamily || a.fontSize !== b.fontSize || a.fontWeight !== b.fontWeight) out.push('font changed')
  }
  if (a.kind === 'image' && b.kind === 'image' && a.src !== b.src) out.push('picture replaced')
  if (a.kind === 'shape' && b.kind === 'shape') {
    if (a.fill !== b.fill || a.stroke !== b.stroke) out.push('colour changed')
    if (a.label !== b.label) out.push(`label changed from ${q(a.label)} to ${q(b.label)}`)
  }
  if (a.x !== b.x || a.y !== b.y) out.push('moved')
  if (a.w !== b.w || a.h !== b.h) out.push('resized')
  if (a.rotation !== b.rotation) out.push('turned')
  if (a.opacity !== b.opacity) out.push('opacity changed')
  if (!!a.hidden !== !!b.hidden) out.push(b.hidden ? 'hidden' : 'shown')
  if (!!a.locked !== !!b.locked) out.push(b.locked ? 'locked' : 'unlocked')
  return out
}

/** Changes from `a` (older) to `b` (newer). Empty when the two are the same. Capped so a big rewrite stays readable. */
export function diffProjects(a: DesignProject, b: DesignProject, cap = 40): string[] {
  const out: string[] = []
  if (a.width !== b.width || a.height !== b.height) out.push(`Size changed from ${a.width} × ${a.height} to ${b.width} × ${b.height}`)
  const ba = a.background, bb = b.background
  if (ba.mode !== bb.mode) out.push(`Background changed from ${ba.mode} to ${bb.mode}`)
  else if (JSON.stringify(ba) !== JSON.stringify(bb)) out.push(ba.imageSrc !== bb.imageSrc ? 'Background picture replaced' : 'Background colours or look changed')
  // Pair layers by id; a layer whose id changed (a template applied again makes new ids) is paired with the same-named layer of the same kind.
  const pairs = new Map<Layer, Layer>()
  const usedOld = new Set<Layer>()
  const oldById = new Map(a.layers.map((l) => [l.id, l]))
  for (const l of b.layers) { const o = oldById.get(l.id); if (o) { pairs.set(l, o); usedOld.add(o) } }
  for (const l of b.layers) {
    if (pairs.has(l)) continue
    const o = a.layers.find((x) => !usedOld.has(x) && x.kind === l.kind && x.name === l.name)
    if (o) { pairs.set(l, o); usedOld.add(o) }
  }
  for (const l of b.layers) {
    const old = pairs.get(l)
    if (!old) { out.push(`Added ${kindWord[l.kind] ?? 'layer'} ${q(l.name)}`); continue }
    const ch = layerChanges(old, l)
    if (ch.length) out.push(`${q(l.name)}: ${ch.join(', ')}`)
  }
  for (const l of a.layers) if (!usedOld.has(l)) out.push(`Removed ${kindWord[l.kind] ?? 'layer'} ${q(l.name)}`)
  const orderOf = (p: DesignProject, other: Map<Layer, Layer>, flip: boolean) => p.layers.map((l) => (flip ? l : other.get(l))).filter((l): l is Layer => !!l)
  const newOrder = orderOf(b, pairs, true).filter((l) => pairs.has(l)).map((l) => a.layers.indexOf(pairs.get(l) as Layer))
  if (newOrder.some((v, i) => i > 0 && v < newOrder[i - 1])) out.push('Layer order changed')
  return out.length > cap ? [...out.slice(0, cap), `…and ${out.length - cap} more changes`] : out
}
