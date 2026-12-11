/**
 * "Use N Assets": importing puts pictures in the library, but a picture only appears in the video when a layer draws it.
 * After an import, the best new product picture is placed on the product layer IF that slot is empty. A picture the customer
 * already chose, a locked layer or a hand-placed layer is never replaced; the rest of the pictures stay available in the
 * library (Step 3 shows each one's state and lets the customer assign it).
 */
import type { PersonalizationAsset } from './types'
import type { PersonalizationPreviewSettings } from './preview/types'
import { isAddedImageLayer } from './preview/presets'

export interface AssignResult { settings: PersonalizationPreviewSettings; assigned: { layerId: string; assetId: string; kind: 'productImage' }[] }

const urlOf = (a: PersonalizationAsset) => (typeof a.uploadedUrl === 'string' && a.uploadedUrl) || a.url || ''

export function assignImportedAssets(settings: PersonalizationPreviewSettings, created: PersonalizationAsset[], quality: Record<string, number> = {}): AssignResult {
  const layer = settings.layers.find((l) => l.kind === 'productImage' && !isAddedImageLayer(l))
  if (!layer || layer.imageUrl || layer.locked || layer.placementSource === 'manual') return { settings, assigned: [] }
  const candidates = created.filter((a) => a.role === 'product_reference' && urlOf(a))
  if (!candidates.length) return { settings, assigned: [] }
  const best = [...candidates].sort((a, b) => (quality[b.sourceDiscoveredAssetId ?? b.id] ?? 0) - (quality[a.sourceDiscoveredAssetId ?? a.id] ?? 0))[0]!
  return {
    settings: { ...settings, layers: settings.layers.map((l) => (l.id === layer.id ? { ...l, imageUrl: urlOf(best), visible: true } : l)) },
    assigned: [{ layerId: layer.id, assetId: best.id, kind: 'productImage' }],
  }
}
