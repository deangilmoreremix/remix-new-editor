/**
 * "Prepare this video from the business's website": the plan panel and the "For this video" table, with every
 * hook they need, so the Simple-mode Personalize step and Advanced mode show the same thing. Suggestions only:
 * nothing changes until a person ticks it and applies it.
 */
import { useMemo, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { designPrimarySlotUpdates } from '../preview/designSlots'
import { VideoRolesPanel } from '../VideoRolesPanel'
import { PersonalizationPlanPanel, type PlanSelection } from '../PersonalizationPlanPanel'
import { buildPlan, catalogChoices, type PlanItem } from '../personalizationPlan'
import { applyPlanItems, type LayerKey, type PlanApplyResult } from '../planApply'
import { deriveVideoRoles, endScreenPlan, suggestForRoles, type EndScreenPlan, type RoleSuggestion } from '../roleSuggestions'
import { setSpokenScriptDraft } from './SpokenPersonalizationPanel'
import { researchedPalette } from '../researchHelpers'
import type { DiscoveredAsset } from '../types'
import type { PreviewLayerKind } from '../preview/types'

export function PrepareFromWebsite({ onEditAsset, colors }: {
  onEditAsset?: (asset: DiscoveredAsset) => void
  colors: { cyan: string; muted: string; border: string }
}): React.JSX.Element | null {
  const ctx = useDemoPersonalize()
  const {
    previewVideo, clientForm = {}, updateClientForm, assets, previewSettings, remotionDesignTemplates = [],
    updatePreviewLayer, updatePreviewBrandColors, updatePreviewComposition,
    discoveredAssets = [], discoveredProfile = null, importDiscoveredAssets, deleteLibraryAsset,
  } = ctx
  const layers = previewSettings.layers

  // "For this video": the video's own roles matched to what the business's website offers. Suggestions only.
  const roleRows = useMemo(() => {
    if (discoveredAssets.length === 0 && !discoveredProfile) return []
    const roles = deriveVideoRoles({
      layers: previewSettings.layers,
      showEndCard: previewSettings.showEndCard,
      hasSpokesperson: previewVideo?.kind === 'recast',
      hasVoiceover: (previewSettings.audioTracks ?? []).some((t) => t.kind === 'voiceover'),
    })
    return suggestForRoles(roles, {
      assets: discoveredAssets, profile: discoveredProfile, client: clientForm,
      placed: { logo: Boolean(assets?.primaryLogo), products: (assets?.products?.length || 0) > 0 },
      brandColors: previewSettings.brandColors,
    })
  }, [discoveredAssets, discoveredProfile, previewSettings.layers, previewSettings.showEndCard, previewSettings.audioTracks, previewSettings.brandColors, previewVideo?.kind, clientForm, assets?.primaryLogo, assets?.products?.length])

  const endScreen = useMemo(() => {
    if (discoveredAssets.length === 0 && !discoveredProfile) return null
    return endScreenPlan({
      assets: discoveredAssets, profile: discoveredProfile, client: clientForm,
      showEndCard: previewSettings.showEndCard, logoPlaced: Boolean(assets?.primaryLogo),
    })
  }, [discoveredAssets, discoveredProfile, clientForm, previewSettings.showEndCard, assets?.primaryLogo])

  const applyEndScreen = (plan: EndScreenPlan) => {
    if (plan.turnOn) updatePreviewComposition({ showEndCard: true })
    if (plan.logoAssetId) void importDiscoveredAssets?.({ ids: [plan.logoAssetId], section: 'logo' })
    if (Object.keys(plan.patch).length > 0) updateClientForm({ ...clientForm, ...plan.patch })
  }

  // "Prepare this video": the chosen products and services, and the plan built from them.
  const [planSelection, setPlanSelection] = useState<PlanSelection>({ products: [], services: [] })
  const catalog = useMemo(() => catalogChoices(discoveredProfile), [discoveredProfile])
  const planRoles = useMemo(() => deriveVideoRoles({
    layers: previewSettings.layers,
    showEndCard: previewSettings.showEndCard,
    hasSpokesperson: previewVideo?.kind === 'recast',
    hasVoiceover: (previewSettings.audioTracks ?? []).some((t) => t.kind === 'voiceover'),
  }), [previewSettings.layers, previewSettings.showEndCard, previewSettings.audioTracks, previewVideo?.kind])
  const discoveredColors = useMemo(() => {
    const b = discoveredProfile?.brand
    if (b?.primary_color || b?.accent_color) return { primary: b.primary_color ?? undefined, accent: b.accent_color ?? undefined }
    const pal = researchedPalette(ctx.businessResearch?.result?.brandColors)
    return pal.length ? { primary: pal[0], accent: pal[1] } : null
  }, [discoveredProfile, ctx.businessResearch?.result?.brandColors])
  const plan = useMemo(() => {
    if (discoveredAssets.length === 0 && !discoveredProfile) return []
    const count = (kind: PreviewLayerKind) => previewSettings.layers.filter((l) => l.kind === kind && l.visible !== false).length
    return buildPlan({
      assets: discoveredAssets, profile: discoveredProfile, client: clientForm, roles: planRoles,
      slots: { product: count('productImage'), service: count('serviceImage') },
      placed: { logo: Boolean(assets?.primaryLogo), products: (assets?.products?.length || 0) > 0, firstFrame: Boolean(assets?.firstFrame), lastFrame: Boolean(assets?.lastFrame) },
      showEndCard: previewSettings.showEndCard, brandColors: previewSettings.brandColors, discoveredColors, selection: planSelection,
    })
  }, [discoveredAssets, discoveredProfile, clientForm, planRoles, previewSettings.layers, previewSettings.showEndCard, previewSettings.brandColors, assets?.primaryLogo, assets?.products?.length, assets?.firstFrame, assets?.lastFrame, discoveredColors, planSelection])

  const applyPlan = (items: PlanItem[]): Promise<PlanApplyResult> => {
    const layerOf = (key: LayerKey) => layers.find((l) => l.kind === key)
    return applyPlanItems(items, {
      client: clientForm,
      updateClientForm: (patch) => updateClientForm(patch),
      getLayerText: (key) => layerOf(key)?.text,
      setLayerText: (key, text) => {
        const layer = layerOf(key)
        if (layer) updatePreviewLayer(layer.id, { text })
        for (const u of designPrimarySlotUpdates(layers, remotionDesignTemplates, key, text)) updatePreviewLayer(u.layerId, { text: u.text })
      },
      importAsset: async (assetId, section) => (await importDiscoveredAssets?.({ ids: [assetId], section })) ?? [],
      removeLibraryAsset: (id) => deleteLibraryAsset?.(id),
      brandColors: previewSettings.brandColors,
      setBrandColors: (patch) => updatePreviewBrandColors(patch),
      showEndCard: previewSettings.showEndCard,
      setShowEndCard: (on) => updatePreviewComposition({ showEndCard: on }),
    })
  }

  const useRole = (row: RoleSuggestion) => {
    const a = row.action
    if (a.type === 'asset') void importDiscoveredAssets?.({ ids: [a.assetId], section: a.section })
    else if (a.type === 'text') updateClientForm({ ...clientForm, [a.field]: a.text })
    else if (a.type === 'client') updateClientForm({ ...clientForm, ...a.patch })
  }

  if (discoveredAssets.length === 0 && !discoveredProfile) return null
  return (
    <>
      <PersonalizationPlanPanel plan={plan} catalog={catalog} selection={planSelection} onSelectionChange={setPlanSelection} assets={discoveredAssets} onApply={applyPlan} onEditAsset={onEditAsset} onUseAsScript={setSpokenScriptDraft} colors={colors} />
      <VideoRolesPanel rows={roleRows} assets={discoveredAssets} onUse={useRole} endScreen={endScreen} onApplyEndScreen={applyEndScreen} colors={colors} />
    </>
  )
}
