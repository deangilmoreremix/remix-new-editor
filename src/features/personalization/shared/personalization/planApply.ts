/**
 * Applies the ticked items of a personalization plan through the same operations the manual controls use, and
 * returns an undo. Pure with respect to React: everything it can change is a "port" passed in, so it is tested
 * with fakes and the panel wires the real provider functions.
 *
 * Undo puts back the text, colours and end screen the plan changed, and removes the library photos the plan added.
 * Text the user typed after applying is not touched by an undo of something else: each item remembers its own
 * previous value.
 */
import type { PlanAction, PlanAlternative, PlanClient, PlanItem } from './personalizationPlan'
import type { SuggestedSection } from './profileSuggestions'
import type { BrandFonts } from './templates/brandFont'

export type LayerKey = 'headline' | 'offer' | 'cta' | 'tagline'

export interface PlanPorts {
  client: PlanClient
  updateClientForm: (patch: Partial<PlanClient>) => void
  getLayerText: (layer: LayerKey) => string | undefined
  /** Sets the text of a layer. `undefined` puts the layer back to "no text of its own" (the form's text is used again). */
  setLayerText: (layer: LayerKey, text: string | undefined) => void
  /**
   * Remembers everything `setLayerText(layer, ...)` is about to change (the layer's own text and the text of any design layer that
   * shows the same field) and returns the function that puts all of it back exactly as it was, including "not set".
   * Optional so older callers keep working; without it only the layer's own text is restored.
   */
  captureLayerText?: (layer: LayerKey) => () => void
  /** Imports one discovered photo into a section. Resolves to the library ids it created. */
  importAsset: (assetId: string, section: SuggestedSection | 'person') => Promise<string[]>
  removeLibraryAsset: (libraryId: string) => void
  brandColors: { primary?: string; accent?: string } | null | undefined
  setBrandColors: (patch: { primary?: string; accent?: string }) => void
  showEndCard: boolean
  setShowEndCard: (on: boolean) => void
  /** The brand fonts on the video now, and how to change them. Optional so older callers keep working. */
  brandFonts?: BrandFonts | null
  setBrandFonts?: (next: BrandFonts | undefined) => void
  /** Captions: whether they are on, the font they use, and how to change it. */
  captionFont?: { enabled: boolean; current?: string; set: (name: string) => void }
}

export interface PlanApplyResult {
  applied: string[]
  failed: Array<{ id: string; message: string }>
  /** Reverts everything this call changed. Safe to call once. */
  undo: () => void
}

/** The same item with one of its alternatives chosen in place of the proposal. */
export function withAlternative(item: PlanItem, alt: PlanAlternative): PlanItem {
  const a = item.action
  if (a.type === 'asset' && alt.assetId) return { ...item, assetId: alt.assetId, proposed: alt.label, sourceUrl: alt.sourceUrl ?? item.sourceUrl, action: { ...a, assetId: alt.assetId } }
  if (a.type === 'client' && alt.text) {
    const key = Object.keys(a.patch)[0]
    return { ...item, proposed: alt.text, sourceUrl: alt.sourceUrl ?? item.sourceUrl, action: { ...a, patch: { [key]: alt.text } } }
  }
  return item
}

export async function applyPlanItems(items: readonly PlanItem[], ports: PlanPorts): Promise<PlanApplyResult> {
  const applied: string[] = []
  const failed: PlanApplyResult['failed'] = []
  const undos: Array<() => void> = []

  for (const item of items) {
    const action: PlanAction = item.action
    try {
      switch (action.type) {
        case 'client': {
          const prev: Partial<PlanClient> = {}
          for (const k of Object.keys(action.patch) as Array<keyof PlanClient>) prev[k] = ports.client[k] ?? ''
          const prevLayer = action.layer ? ports.getLayerText(action.layer) : undefined
          const text = Object.values(action.patch)[0]
          // A layer with no text of its own gets one from this item; undo must take that away again, not leave it showing.
          const restoreLayer = action.layer && text ? (ports.captureLayerText?.(action.layer) ?? (() => ports.setLayerText(action.layer!, prevLayer))) : null
          ports.updateClientForm(action.patch)
          if (action.layer && text) ports.setLayerText(action.layer, text)
          undos.push(() => {
            ports.updateClientForm(prev)
            restoreLayer?.()
          })
          break
        }
        case 'asset': {
          const ids = await ports.importAsset(action.assetId, action.section)
          undos.push(() => ids.forEach((id) => ports.removeLibraryAsset(id)))
          break
        }
        case 'brandColors': {
          const prev = { primary: ports.brandColors?.primary, accent: ports.brandColors?.accent }
          const patch = { ...(action.primary ? { primary: action.primary } : {}), ...(action.accent ? { accent: action.accent } : {}) }
          ports.setBrandColors(patch)
          // only the colors this plan set are put back, including back to "not set", so a color the plan added does not stay behind
          undos.push(() => ports.setBrandColors(Object.fromEntries(Object.keys(patch).map((k) => [k, prev[k as 'primary' | 'accent']])) as { primary?: string; accent?: string }))
          break
        }
        case 'endCard': {
          const was = ports.showEndCard
          ports.setShowEndCard(true)
          undos.push(() => ports.setShowEndCard(was))
          break
        }
        case 'brandFont': {
          if (!ports.setBrandFonts) throw new Error('Brand fonts cannot be applied here')
          const prev = ports.brandFonts ? { ...ports.brandFonts } : undefined
          const prevCaption = ports.captionFont?.current
          ports.setBrandFonts({
            ...(action.heading ? { heading: action.heading } : {}), ...(action.body ? { body: action.body } : {}),
            ...(action.heading && action.headingWeight ? { headingWeight: action.headingWeight } : {}), ...(action.body && action.bodyWeight ? { bodyWeight: action.bodyWeight } : {}),
            ...(action.heading && action.headingStyle ? { headingStyle: action.headingStyle } : {}), ...(action.body && action.bodyStyle ? { bodyStyle: action.bodyStyle } : {}),
          })
          if (action.caption && ports.captionFont?.enabled) ports.captionFont.set(action.caption)
          undos.push(() => {
            ports.setBrandFonts?.(prev)
            if (action.caption && ports.captionFont?.enabled && prevCaption) ports.captionFont.set(prevCaption)
          })
          break
        }
        case 'copy':
        case 'none':
          continue // reviewable text and notes change nothing
      }
      applied.push(item.id)
    } catch (e) {
      failed.push({ id: item.id, message: e instanceof Error ? e.message : 'Could not apply' })
    }
  }

  let undone = false
  return { applied, failed, undo: () => { if (undone) return; undone = true; undos.reverse().forEach((u) => { try { u() } catch { /* best effort */ } }) } }
}
