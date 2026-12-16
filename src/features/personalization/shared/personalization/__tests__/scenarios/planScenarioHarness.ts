/**
 * Shared by the scenario tests: carries a saved worker response through the app the way the modal does (server mapping, saved-profile
 * cleaning, the personalization plan) and applies the plan to a recording stand-in for the video's controls.
 */
import { normalizeBeamResult } from '../../../../../../../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import { sanitizeProfile } from '../../savedProfile'
import { applyPlanItems, type PlanPorts } from '../../planApply'
import { buildPlan, type PlanClient, type PlanContext, type PlanItem } from '../../personalizationPlan'
import { deriveVideoRoles, type RoleInput } from '../../roleSuggestions'
import type { BrandFonts } from '../../templates/brandFont'
import type { BeamBusinessProfile } from '../../beamProfileContent'
import type { DiscoveredAsset } from '../../types'

export function fromWorker(fixture: unknown) {
  const r = normalizeBeamResult(fixture as never) as { discoveredAssets: DiscoveredAsset[]; businessProfile: unknown }
  return { assets: r.discoveredAssets, profile: sanitizeProfile(r.businessProfile) as BeamBusinessProfile }
}

/** The colours the modal proposes from a profile (the same rule as guided/PrepareFromWebsite). */
export const colorsOf = (p: BeamBusinessProfile | null | undefined) => (p?.brand?.primary_color || p?.brand?.accent_color ? { primary: p.brand.primary_color ?? undefined, accent: p.brand.accent_color ?? undefined } : null)

export function planFor(found: ReturnType<typeof fromWorker>, o: { layers: RoleInput['layers']; slots: PlanContext['slots']; selection: PlanContext['selection']; client?: PlanClient; showEndCard?: boolean; tone?: PlanContext['tone']; placed?: PlanContext['placed']; hasVoiceover?: boolean }): PlanItem[] {
  return buildPlan({
    assets: found.assets, profile: found.profile, client: o.client ?? {}, roles: deriveVideoRoles({ layers: o.layers, showEndCard: Boolean(o.showEndCard), hasVoiceover: o.hasVoiceover ?? true }),
    slots: o.slots, placed: o.placed ?? {}, showEndCard: Boolean(o.showEndCard), discoveredColors: colorsOf(found.profile), selection: o.selection, tone: o.tone, now: new Date('2026-12-13'),
  })
}

/** What the video's controls hold, recorded, so a test can read the result of applying a plan. */
export function recordingVideo(start: { client?: PlanClient; layers?: Record<string, string>; colors?: { primary?: string; accent?: string } } = {}) {
  const state = {
    form: { ...(start.client ?? {}) } as Record<string, string>,
    layers: { ...(start.layers ?? {}) } as Record<string, string | undefined>,
    imported: [] as Array<{ assetId: string; section: string }>,
    colors: { ...(start.colors ?? {}) } as { primary?: string; accent?: string },
    fonts: undefined as BrandFonts | undefined,
    endCard: false,
  }
  const ports: PlanPorts = {
    client: state.form,
    updateClientForm: (p) => { Object.assign(state.form, p) },
    getLayerText: (l) => state.layers[l],
    setLayerText: (l, t) => { state.layers[l] = t },
    importAsset: async (assetId, section) => { state.imported.push({ assetId, section }); return [`lib-${assetId}`] },
    removeLibraryAsset: (id) => { state.imported = state.imported.filter((x) => `lib-${x.assetId}` !== id) },
    brandColors: state.colors,
    setBrandColors: (p) => { Object.assign(state.colors, p) },
    showEndCard: false,
    setShowEndCard: (on) => { state.endCard = on },
    brandFonts: state.fonts,
    setBrandFonts: (n) => { state.fonts = n },
  }
  return { state, ports }
}

/** Applies what the modal ticks by default, as the "Apply" button does. */
export const applyDefaults = (plan: PlanItem[], ports: PlanPorts) => applyPlanItems(plan.filter((i) => i.selectedByDefault && i.status === 'ready'), ports)
