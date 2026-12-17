/**
 * "Prepare this video from the business's website": the plan panel and the "For this video" table, with every
 * hook they need, so the Simple-mode Personalize step and Advanced mode show the same thing. Suggestions only:
 * nothing changes until a person ticks it and applies it.
 */
import { useMemo, useState } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { designPrimarySlotUpdates } from '../preview/designSlots'
import { VideoRolesPanel } from '../VideoRolesPanel'
import { PersonalizationPlanPanel } from '../PersonalizationPlanPanel'
import { buildPlan, catalogChoices, type PlanItem } from '../personalizationPlan'
import { classifyTone } from '../brandTone'
import { applyPlanItems, type LayerKey, type PlanApplyResult } from '../planApply'
import { VideoChangeNotice } from './VideoChangeNotice'
import { deriveVideoRoles, type VideoRoleId, endScreenPlan, suggestForRoles, type EndScreenPlan, type RoleSuggestion } from '../roleSuggestions'
import { setSpokenScriptDraft } from './SpokenPersonalizationPanel'
import { researchedPalette } from '../researchHelpers'
import { usePlanSelection, usePlanTone, withFeaturedItem } from '../planUiStore'
import type { DiscoveredAsset } from '../types'
import { aspectOf } from '../assetFit'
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
  // What the customer featured (shared with the Business Overview and the plan below); declared first because the role suggestions read it too.
  const [planSelection, setPlanSelection] = usePlanSelection()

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
      assets: discoveredAssets, profile: discoveredProfile, client: withFeaturedItem(clientForm, planSelection),
      placed: { logo: Boolean(assets?.primaryLogo), products: (assets?.products?.length || 0) > 0 },
      brandColors: previewSettings.brandColors,
    })
  }, [discoveredAssets, discoveredProfile, previewSettings.layers, previewSettings.showEndCard, previewSettings.audioTracks, previewSettings.brandColors, previewVideo?.kind, clientForm, planSelection, assets?.primaryLogo, assets?.products?.length])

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
  // Shared with the Business Overview, so a pick made there is the pick used here.
  // Tone: the business's own words (extracted), a guess at their tone (inferred), and the tone a person chose.
  const [tone, setTone] = usePlanTone()
  // Permission to use a customer's words, per review. Never assumed, never remembered across a new run of the website.
  const [reviewPermissions, setReviewPermissions] = useState<Record<string, boolean>>({})
  const theirWords = useMemo(() => {
    const b = discoveredProfile?.brand
    return [b?.slogan, b?.headline, b?.messaging].map((t) => (t ?? '').replace(/\s+/g, ' ').trim()).filter((t, i, all) => t && all.indexOf(t) === i).map((t) => (t.length > 120 ? `${t.slice(0, 117)}…` : t))
  }, [discoveredProfile])
  const toneGuess = useMemo(() => classifyTone({ texts: [...theirWords, discoveredProfile?.brand?.personality, discoveredProfile?.brand?.tone_of_voice], category: discoveredProfile?.category }), [theirWords, discoveredProfile])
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
      slots: { product: count('productImage'), service: count('serviceImage') }, layerKinds: previewSettings.layers.filter((l) => l.visible !== false).map((l) => l.kind),
      placed: { logo: Boolean(assets?.primaryLogo), products: (assets?.products?.length || 0) > 0, firstFrame: Boolean(assets?.firstFrame), lastFrame: Boolean(assets?.lastFrame), ctaGraphic: Boolean(assets?.ctaGraphic) },
      showEndCard: previewSettings.showEndCard, brandColors: previewSettings.brandColors, discoveredColors, selection: planSelection,
      videoAspect: aspectOf(previewSettings.aspectRatio),
      tone, reviewPermissions, brandFonts: previewSettings.brandFonts ?? null,
      captions: previewSettings.captions ? { enabled: Boolean(previewSettings.captions.enabled), font: previewSettings.captions.style?.fontFamily } : null,
    })
  }, [tone, reviewPermissions, previewSettings.brandFonts, previewSettings.captions, discoveredAssets, discoveredProfile, clientForm, planRoles, previewSettings.layers, previewSettings.showEndCard, previewSettings.brandColors, assets?.primaryLogo, assets?.products?.length, assets?.firstFrame, assets?.lastFrame, discoveredColors, planSelection, previewSettings.aspectRatio])

  const applyPlan = (items: PlanItem[]): Promise<PlanApplyResult> => {
    const layerOf = (key: LayerKey) => layers.find((l) => l.kind === key)
    return applyPlanItems(items, {
      client: clientForm,
      updateClientForm: (patch) => updateClientForm(patch),
      getLayerText: (key) => layerOf(key)?.text,
      setLayerText: (key, text) => {
        const layer = layerOf(key)
        if (layer) updatePreviewLayer(layer.id, { text })
        // With no text there is nothing to show on a design either; undo of those goes through captureLayerText.
        if (text !== undefined) for (const u of designPrimarySlotUpdates(layers, remotionDesignTemplates, key, text)) updatePreviewLayer(u.layerId, { text: u.text })
      },
      captureLayerText: (key) => {
        const own = layerOf(key)
        const ownText = own?.text
        const designs = designPrimarySlotUpdates(layers, remotionDesignTemplates, key, '').map((u) => ({ id: u.layerId, text: layers.find((l) => l.id === u.layerId)?.text }))
        return () => {
          if (own) updatePreviewLayer(own.id, { text: ownText })
          for (const d of designs) updatePreviewLayer(d.id, { text: d.text })
        }
      },
      importAsset: async (assetId, section) => (await importDiscoveredAssets?.({ ids: [assetId], section })) ?? [],
      removeLibraryAsset: (id) => deleteLibraryAsset?.(id),
      brandColors: previewSettings.brandColors,
      setBrandColors: (patch) => updatePreviewBrandColors(patch),
      showEndCard: previewSettings.showEndCard,
      setShowEndCard: (on) => updatePreviewComposition({ showEndCard: on }),
      brandFonts: previewSettings.brandFonts ?? null,
      setBrandFonts: (next) => updatePreviewComposition({ brandFonts: next }),
      captionFont: previewSettings.captions
        ? {
            enabled: Boolean(previewSettings.captions.enabled),
            current: previewSettings.captions.style?.fontFamily,
            set: (name) => updatePreviewComposition({ captions: { ...previewSettings.captions!, style: { ...previewSettings.captions!.style, fontFamily: name } } }),
          }
        : undefined,
    })
  }

  const useRole = (row: RoleSuggestion) => {
    const a = row.action
    if (a.type === 'asset') void importDiscoveredAssets?.({ ids: [a.assetId], section: a.section })
    else if (a.type === 'text') updateClientForm({ ...clientForm, [a.field]: a.text })
    else if (a.type === 'client') updateClientForm({ ...clientForm, ...a.patch })
  }

  // The roles the person has filled in, so a change of video can say which of their choices it cannot show.
  const held = useMemo(() => {
    const h = new Set<VideoRoleId>()
    if (assets?.primaryLogo) h.add('logo')
    if ((assets?.products?.length || 0) > 0) h.add('product')
    if (clientForm.offer?.trim()) h.add('offer')
    if (clientForm.callToAction?.trim() || clientForm.ctaHeadline?.trim()) h.add('cta')
    if (clientForm.phone?.trim()) h.add('phone')
    if (clientForm.website?.trim()) h.add('website')
    if (assets?.firstFrame || assets?.lastFrame) h.add('closingScene')
    return h
  }, [assets?.primaryLogo, assets?.products?.length, assets?.firstFrame, assets?.lastFrame, clientForm.offer, clientForm.callToAction, clientForm.ctaHeadline, clientForm.phone, clientForm.website])
  const notice = <VideoChangeNotice videoUrl={previewVideo?.url} roles={planRoles} held={held} />
  if (discoveredAssets.length === 0 && !discoveredProfile) return notice
  return (
    <>
      {notice}
      <PersonalizationPlanPanel plan={plan} catalog={catalog} selection={planSelection} onSelectionChange={setPlanSelection} assets={discoveredAssets} onApply={applyPlan} onEditAsset={onEditAsset} onUseAsScript={setSpokenScriptDraft} tone={{ guess: toneGuess, active: tone, onChange: setTone, theirWords }} onPermissionChange={(key, granted) => setReviewPermissions((p) => ({ ...p, [key]: granted }))} colors={colors} />
      <VideoRolesPanel rows={roleRows} assets={discoveredAssets} onUse={useRole} endScreen={endScreen} onApplyEndScreen={applyEndScreen} colors={colors} />
    </>
  )
}
