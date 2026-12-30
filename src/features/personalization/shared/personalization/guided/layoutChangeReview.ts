/**
 * Review of what an automatic layout correction changed: compares the layers before and after "Apply correction" / "Apply all safe
 * corrections" / "Improve layout" and says, in plain words, what moved, resized or changed colour. Pure; the quality panel shows the
 * result with an undo (the provider's own history takes the whole correction back in one step).
 */
import type { PreviewLayer } from '../preview/types'

export interface LayerChange { id: string; label: string; changes: string[] }

const LABEL: Record<string, string> = {
  businessName: 'Business name', headline: 'Headline', tagline: 'Tagline', offer: 'Offer', cta: 'Call to action',
  logo: 'Logo', productImage: 'Product image', serviceImage: 'Service image', endCard: 'End card', design: 'Design',
}
const pct = (v: number): string => `${Math.max(1, Math.round(Math.abs(v) * 100))}%`

export function describeLayerChanges(before: readonly PreviewLayer[], after: readonly PreviewLayer[]): LayerChange[] {
  const out: LayerChange[] = []
  for (const b of before) {
    const a = after.find((l) => l.id === b.id)
    if (!a) continue
    const c: string[] = []
    const dy = a.y - b.y
    const dx = a.x - b.x
    if (Math.abs(dy) >= 0.004) c.push(`moved ${dy < 0 ? 'up' : 'down'} ${pct(dy)}`)
    if (Math.abs(dx) >= 0.004) c.push(`moved ${dx < 0 ? 'left' : 'right'} ${pct(dx)}`)
    if (b.scale > 0 && Math.abs(a.scale / b.scale - 1) >= 0.01) c.push(a.scale < b.scale ? `${pct(1 - a.scale / b.scale)} smaller` : `${pct(a.scale / b.scale - 1)} larger`)
    if ((a.color ?? '') !== (b.color ?? '')) c.push(`colour changed${a.color ? ` to ${a.color}` : ''}`)
    if (Math.abs(a.opacity - b.opacity) >= 0.01) c.push(`opacity ${Math.round(b.opacity * 100)}% to ${Math.round(a.opacity * 100)}%`)
    if (a.visible !== b.visible) c.push(a.visible ? 'shown' : 'hidden')
    if (a.textAlign !== b.textAlign || a.verticalAlign !== b.verticalAlign) c.push('alignment changed')
    if (a.maxLines !== b.maxLines) c.push(a.maxLines ? `limited to ${a.maxLines} line${a.maxLines === 1 ? '' : 's'}` : 'line limit removed')
    if (JSON.stringify(a.typography ?? null) !== JSON.stringify(b.typography ?? null)) c.push('typography changed')
    if ((a.scrimStrength ?? 0) !== (b.scrimStrength ?? 0)) c.push((a.scrimStrength ?? 0) > (b.scrimStrength ?? 0) ? 'soft dark band behind the text made stronger' : 'soft dark band behind the text made weaker')
    if (a.startFrame !== b.startFrame || a.endFrame !== b.endFrame) c.push('timing changed')
    if (c.length) out.push({ id: b.id, label: LABEL[b.kind] ?? b.kind, changes: c })
  }
  return out
}
