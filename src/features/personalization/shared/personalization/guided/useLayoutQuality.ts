'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getMediaFacts } from '@ohb/data/demoLibraryRegistry'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { getRemotionDesignTemplate, isRemotionDesignTemplateSupported } from '../templates/registry'
import type { PreviewInputProps } from '../preview/types'
import { seekPreviewTo } from '../preview/PreviewControls'
import { getPresenterBounds, masksVersion, subscribeMasks } from '../preview/cutout/maskStore'
import { presenterZone } from '../preview/cutout/presenterZone'
import {
  buildPlacementInput,
  evaluateLayoutQuality,
  measureImageAspects,
  recommendPlacement,
  reflowCollisions,
  recommendRestoredPlacement,
  sampleFrames,
  getCachedSamples,
  hasCachedSamples,
  setCachedSamples,
  sampleCacheKey,
  type LumaSample,
  type PlacementInput,
  type ProtectedZone,
  type QualityIssue,
  type QualityReport,
} from '../preview/placement'
import { checkAccessibility, fixForIssue, withAccessibility } from '../preview/placement/a11y'
import { canvasGlyphProbe, correctionFor, detectLayoutIssues, movePatch, withLayoutQa } from '../preview/placement/layoutQa'
import type { DesignCollisionMove } from '../preview/placement/designCollisionFix'
import { effectiveLayerFont } from '../templates/brandFont'
import { fontStackById } from '../preview/presets'
import { PLATFORM_ZONES } from '../intelligence/safeZones'
import { effectiveZone, useSafeZoneState } from '../intelligence/safeZoneStore'
import { useSubjectFinder, type SubjectFinder } from './useSubjectFinder'
import { useDesignCollisions } from './useDesignCollisions'
import { AUTO_SUBJECT_ZONE_ID } from '../preview/placement/subjectDetect'
import { useTracking } from '../intelligence/trackStore'
import { useOcrStore } from '../intelligence/ocrStore'
import { clearTextShift, textCollisionIssues } from '../intelligence/textCollision'
import { fitLayerIntoSafeArea, layerBoxMetrics } from './overlayGeometry'
import { avoidPlanForLayer, mayAutoMove, trackFromStored, trackOverlapIssues } from '../intelligence/trackQuality'
import { splitSideFor } from '../preview/imagePresets'
import {
  compositionZones,
  profileForSource,
  rightsNeedConfirmation,
  type SourceProfile,
} from '../preview/sourceProfile'


/** Event the overlay editor listens to, to select a layer from outside (Layout Quality "Show"). */
export const SELECT_LAYER_EVENT = 'personalization:select-layer'

export type SamplingState = 'idle' | 'measuring' | 'done' | 'unavailable'

export interface LayoutQualityState {
  report: QualityReport
  profile: SourceProfile
  sampling: SamplingState
  /** Composition-space zones in effect (verified source zones + baked-in + customer-marked). */
  zones: ProtectedZone[]
  rightsNeedConfirmation: boolean
  /** Moves the preview to a time and selects the layer in the editor. */
  show: (layerId: string | undefined, tSeconds: number | undefined) => void
  /** Applies the engine's recommendation, optionally to a single layer. Never moves locked/hand-placed layers. */
  applyRecommended: (layerId?: string) => number
  /** Restore Recommended Placement: template position + footage adjustments; replaces hand placement, never locked layers. */
  restoreRecommended: () => number
  /** True when a one-click fix exists for an issue the placement engine cannot fix (contrast colour, reading time, text size). */
  canFixIssue: (issue: QualityIssue) => boolean
  /** Applies that fix to the layer. Returns whether anything changed. */
  applyIssueFix: (issue: QualityIssue) => boolean
  /** Applies every safe correction at once (never a locked or hand-placed layer). Returns how many layers changed. */
  applyAllSafe?: () => number
  /**
   * Design collisions on a layer the customer placed by hand: a manual placement is the customer's call, so these are never applied by
   * "Apply all" on its own. The panel shows each move with a preview and applies it only on confirmation (`applyManualMoves`).
   */
  manualMoves: ManualDesignMove[]
  /** Applies the confirmed manual moves (only those still planned). Returns how many layers moved. One undo step takes them back. */
  applyManualMoves: (layerIds?: readonly string[]) => number
  /** Undo / redo of the preview edits (the provider's own history). */
  undo: () => void
  canUndo: boolean
  /** Free automatic subject detection (on this device); absent where the host does not provide it. */
  subjectFinder?: SubjectFinder
  /** Customer marks where the subject is (composition space), or clears it. */
  markSubject: (where: 'left' | 'center' | 'right' | 'clear') => void
}

export interface ManualDesignMove {
  layerId: string
  /** The layer's name for the person ("Headline"). */
  label: string
  move: DesignCollisionMove
  message: string
}

const KIND_LABEL: Record<string, string> = { businessName: 'Business name', headline: 'Headline', tagline: 'Tagline', offer: 'Offer', cta: 'Call to action' }

const EMPTY_BRAND: PreviewInputProps['brand'] = {
  businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null,
}

const SUBJECT_ZONES: Record<'left' | 'center' | 'right', Omit<ProtectedZone, 'id' | 'label' | 'source'>> = {
  left: { x: 0.02, y: 0.08, w: 0.34, h: 0.84 },
  center: { x: 0.33, y: 0.08, w: 0.34, h: 0.84 },
  right: { x: 0.64, y: 0.08, w: 0.34, h: 0.84 },
}

export function useLayoutQuality(inputProps: PreviewInputProps): LayoutQualityState {
  const ctx = useDemoPersonalize()
  const { previewSettings: settings, source, setPreviewProtectedZones, applyPreviewPlacements, updatePreviewLayer, updatePreviewComposition, undoPreview, canUndoPreview } = ctx
  const brand = inputProps?.brand ?? EMPTY_BRAND
  const videoUrl = inputProps?.videoUrl ?? null
  const isImageSource = Boolean(inputProps?.isImageSource)

  const stored = useTracking(videoUrl && !isImageSource ? videoUrl : null)
  const track = useMemo(() => trackFromStored(stored), [stored])
  const [samples, setSamples] = useState<LumaSample[]>([])
  const [sampling, setSampling] = useState<SamplingState>('idle')
  const [aspects, setAspects] = useState<Record<string, number>>({})

  useEffect(() => {
    let live = true
    if (!videoUrl || isImageSource) { setSamples([]); setSampling('idle'); return }
    // The footage is shown with objectFit: 'cover', so it is measured on that crop; the same clip in a
    // different frame shape is a different measurement (shared cache keyed by URL + frame shape).
    const cacheKey = sampleCacheKey(videoUrl, settings.width, settings.height) as string
    if (hasCachedSamples(cacheKey)) {
      const cached = getCachedSamples(cacheKey)
      setSamples(cached ?? []); setSampling(cached ? 'done' : 'unavailable'); return
    }
    setSampling('measuring')
    void sampleFrames(videoUrl, { composition: { width: settings.width, height: settings.height } }).then((res) => {
      setCachedSamples(cacheKey, res?.samples ?? null)
      if (!live) return
      setSamples(res?.samples ?? []); setSampling(res ? 'done' : 'unavailable')
    })
    return () => { live = false }
  }, [videoUrl, isImageSource, settings.width, settings.height])

  const imageUrls = [brand.logoUrl, brand.productUrl, brand.serviceUrl, ...settings.layers.map((l) => l.imageUrl)]
    .filter((u): u is string => !!u)
    .join('|')
  useEffect(() => {
    let live = true
    const urls = imageUrls ? imageUrls.split('|') : []
    if (!urls.length) { setAspects({}); return }
    void measureImageAspects(urls).then((a) => { if (live) setAspects(a) })
    return () => { live = false }
  }, [imageUrls])

  // The profile follows the video that is actually previewed/rendered: a demo picked
  // in Step 2 lives in the preview video, not in `source.sourceMedia`.
  const sourcePath =
    typeof videoUrl === 'string' && videoUrl
      ? videoUrl
      : typeof source?.sourceMedia === 'string'
        ? source.sourceMedia
        : null
  const profile = useMemo(() => {
    const facts = sourcePath ? getMediaFacts(sourcePath) : undefined
    return profileForSource({ videoSrc: sourcePath, title: source?.title, width: facts?.width, height: facts?.height })
  }, [sourcePath, source?.title])

  // With the presenter cut out, the person is a known subject: keep the logo and text off them. The zone follows the presenter's
  // size and position, is recomputed (never saved), and appears once their masks are measured.
  const masksTick = useSyncExternalStore(subscribeMasks, masksVersion, masksVersion)
  const cutout = settings.cutout
  const presenterZones = useMemo(() => {
    if (!cutout?.enabled || !videoUrl) return []
    const found = getPresenterBounds(videoUrl)
    if (!found) return []
    const z = presenterZone(found.bounds, found.aspect, cutout.presenter, settings.width, settings.height)
    return z.w > 0.02 && z.h > 0.02 ? [{ id: 'cutout-presenter', label: 'Presenter', source: 'template' as const, ...z }] : []
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cutout?.enabled, cutout?.presenter, videoUrl, settings.width, settings.height, masksTick])

  const zones = useMemo(
    // 'cover': PersonalizationComposition fills the frame with the footage (objectFit: 'cover'), so the
    // subject zones must be mapped with the same crop, not the letterboxed 'contain' default.
    // With the subject followed through the whole video, the one zone merged from a few sampled frames is replaced by the real,
    // time-aware check below (a merged zone flags overlays that the subject is never actually near).
    () => [...compositionZones(profile, settings.width, settings.height, 'cover'), ...(settings.protectedZones ?? []).filter((z) => !(track && z.id === AUTO_SUBJECT_ZONE_ID)), ...presenterZones],
    [profile, settings.width, settings.height, settings.protectedZones, presenterZones, track],
  )

  const input: PlacementInput = useMemo(
    () =>
      buildPlacementInput({
        settings,
        brand,
        zones,
        samples,
        imageAspects: aspects,
        source: { rights: profile.rights, rightsNote: profile.rightsNote, bakedStatus: profile.baked.status },
        designFacts: (id) => {
          const d = getRemotionDesignTemplate(id)
          return d ? { id: d.id, category: d.category, supported: isRemotionDesignTemplateSupported(id, settings.aspectRatio).supported } : undefined
        },
      }),
    [settings, brand, zones, samples, aspects, profile],
  )

  // Free readability checks (worst-case contrast, reading speed) join the placement report; review-only, never blocking.
  const geo = useMemo(() => ({ width: settings.width, height: settings.height, fps: settings.fps, durationInFrames: settings.durationInFrames, videoFocus: settings.videoFocus, videoFocusTrack: settings.videoFocusTrack }), [settings.width, settings.height, settings.fps, settings.durationInFrames, settings.videoFocus, settings.videoFocusTrack])
  const ocrEntries = useOcrStore()
  const textIssues = useMemo(() => textCollisionIssues(settings.layers, { entries: ocrEntries }, { width: settings.width, height: settings.height, durationInFrames: settings.durationInFrames }), [settings.layers, settings.width, settings.height, settings.durationInFrames, ocrEntries, ocrEntries.size])
  const trackIssues = useMemo(() => (track ? trackOverlapIssues(track, settings.layers, geo) : []), [track, settings.layers, geo])
  // The social app whose safe area the customer is guarding (Safe zones tool); none selected = no platform check.
  const safeState = useSafeZoneState()
  const platformZone = useMemo(() => {
    const base = PLATFORM_ZONES.find((z) => z.id === safeState.platformId && z.aspect === settings.aspectRatio)
    return base ? effectiveZone(base, safeState) : null
  }, [safeState, settings.aspectRatio])
  // Collisions inside designs and scenes, measured from the preview's own rendered text; reported with a suggested fix, never auto-moved.
  const designIssues = useDesignCollisions(settings, brand)
  const qaIssues = useMemo(
    () => [...detectLayoutIssues(input, { glyphProbe: canvasGlyphProbe, fontFor: (layer) => fontStackById(effectiveLayerFont(layer, settings.brandFonts)), platformZone }), ...designIssues],
    [input, platformZone, settings.brandFonts, designIssues],
  )
  const report = useMemo(() => {
    const base = withAccessibility(evaluateLayoutQuality(input), checkAccessibility(settings, brand))
    const withText = textIssues.length ? { ...base, issues: [...base.issues, ...textIssues], status: base.status === 'ready' ? ('needs-adjustment' as const) : base.status } : base
    if (!track) return withLayoutQa(withText, qaIssues)
    return withLayoutQa({
      ...withText,
      issues: [...withText.issues, ...trackIssues],
      status: withText.status === 'ready' && trackIssues.length ? ('needs-adjustment' as const) : withText.status,
      notes: [...withText.notes, `Overlays were checked against the subject followed through ${Math.round(track.coverage * 100)}% of the sampled frames${track.lostSpans.length ? ', apart from the moments it could not be found' : ''}.`],
      analysis: { ...withText.analysis, subjectVerified: true },
    }, qaIssues)
  }, [input, settings, brand, track, trackIssues, textIssues, qaIssues])

  // With a VERIFIED subject area (a reviewed clip or one the customer marked), the
  // recommended placement is applied automatically so the default layout does not
  // sit on the subject. It runs once per (layout, shape, video, zones, assigned images)
  // and never moves hand-placed or locked layers. Without a verified area nothing is
  // moved: that stays "Review required" and the customer decides.
  const autoKeyRef = useRef<string>('')
  const autoKey = [
    settings.layout, settings.aspectRatio, videoUrl ?? '', imageUrls, sampling === 'measuring' ? 'm' : 'r',
    zones.map((z) => `${z.id}:${z.x.toFixed(3)},${z.y.toFixed(3)},${z.w.toFixed(3)},${z.h.toFixed(3)}`).join(';'),
  ].join('|')
  useEffect(() => {
    if (sampling === 'measuring' || zones.length === 0) return
    if (autoKeyRef.current === autoKey) return
    autoKeyRef.current = autoKey
    const result = recommendPlacement(input)
    const items = result.proposals.filter((p) => p.moved)
    if (items.length) applyPreviewPlacements(items)
    // Split Screen takes the side that overlaps the verified subject least. A side the customer
    // chose explicitly (no `splitSideAuto`) is never overridden.
    const side = splitSideFor(zones, settings.width, settings.height)
    for (const layer of settings.layers) {
      const st = layer.imageStyle
      if (st?.presetId !== 'split-screen') continue
      if (st.splitSide && st.splitSideAuto !== true) continue
      if (st.splitSide === side) continue
      updatePreviewLayer(layer.id, { imageStyle: { ...st, splitSide: side, splitSideAuto: true } })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey])

  // Overlays that collide because of THIS business's copy, images or video shape (a long name wrapping into the headline, a logo or picture
  // on the headline) are taken apart automatically, with or without a marked subject. Only layers that really overlap, and that the
  // customer has not placed or locked, move; a clean layout is never touched. Runs again when the copy, the pictures, the layout or the
  // shape change.
  const reflowKeyRef = useRef<string>('')
  const reflowKey = [settings.layout, settings.aspectRatio, settings.width, settings.height,
    input.layers.map((l) => `${l.layer.id}:${l.text}:${l.layer.scale}:${l.imageUrl ?? ''}:${l.imageAspect?.toFixed(2) ?? ''}`).join('\u0001')].join('|')
  useEffect(() => {
    if (reflowKeyRef.current === reflowKey) return
    reflowKeyRef.current = reflowKey
    const items = reflowCollisions(input)
    if (items.length) applyPreviewPlacements(items)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reflowKey])

  const show = useCallback((layerId: string | undefined, t: number | undefined) => {
    if (typeof t === 'number' && Number.isFinite(t)) seekPreviewTo(Math.round(t * settings.fps))
    if (layerId && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SELECT_LAYER_EVENT, { detail: { layerId } }))
  }, [settings.fps])

  const applyRecommended = useCallback((layerId?: string) => {
    const result = recommendPlacement(input)
    const items = result.proposals.filter((p) => p.moved && (!layerId || p.layerId === layerId))
    if (items.length) applyPreviewPlacements(items)
    return items.length
  }, [input, applyPreviewPlacements])

  const restoreRecommended = useCallback(() => {
    const result = recommendRestoredPlacement(input)
    applyPreviewPlacements(result.proposals, { overrideManual: true })
    return result.proposals.length
  }, [input, applyPreviewPlacements])

  // A layer that breaches the safe margin (headline-fit check): moved, or shrunk when its block is taller than the room, until its measured box
  // is inside. This also covers a hand-placed layer: it is a bounds correction (placement stays "manual"), never a locked one.
  const safeAreaPatch = useCallback((issue: QualityIssue) => {
    if (issue.code !== 'off-frame' || !issue.layerId) return null
    const pl = input.layers.find((x) => x.layer.id === issue.layerId)
    if (!pl || pl.layer.locked) return null
    return fitLayerIntoSafeArea(pl.layer, input.width, input.height, pl.text || undefined, input.brandFonts)
  }, [input])
  const canFixIssue = useCallback((issue: QualityIssue) => {
    if (safeAreaPatch(issue)) return true
    if (issue.source === 'track') { const l = settings.layers.find((x) => x.id === issue.layerId); return Boolean(track && l && mayAutoMove(l)) }
    if (issue.source === 'ocr') { const l = settings.layers.find((x) => x.id === issue.layerId); return Boolean(l && !l.locked && l.placementSource !== 'manual') }
    // The end card's logo can be held back until what ghosts through it has faded out (no layer or design is touched).
    if (issue.endCardFix && !issue.move) return (settings.endCardLogoDelay ?? 0) < issue.endCardFix.logoDelay
    // A planned move clears a design collision; it may also move a layer the customer placed by hand (with a preview, see `manualMoves`), never a locked one.
    if (issue.code === 'design-collision') { const l = settings.layers.find((x) => x.id === issue.layerId); return Boolean(issue.move && l && !l.locked) }
    if (correctionFor(issue, input, platformZone)) return true
    return fixForIssue(issue, settings, brand) !== null
  }, [settings, brand, track, input, platformZone, safeAreaPatch])
  const applyIssueFix = useCallback((issue: QualityIssue) => {
    const bounds = safeAreaPatch(issue)
    if (bounds && issue.layerId) { updatePreviewLayer(issue.layerId, bounds); return true }
    if (issue.source === 'ocr') {
      const l = settings.layers.find((x) => x.id === issue.layerId)
      const regions = (issue as unknown as { regions?: { x: number; y: number; w: number; h: number }[] }).regions
      if (!l || l.locked || l.placementSource === 'manual' || !regions?.length) return false
      const m = layerBoxMetrics(l, settings.width, settings.height, l.text)
      const shift = clearTextShift({ x: m.leftPx / settings.width, y: m.topPx / settings.height, w: m.widthPx / settings.width, h: m.heightPx / settings.height }, regions)
      if (!shift) return false
      updatePreviewLayer(l.id, { x: l.x + shift.dx, y: l.y + shift.dy, placementSource: 'recommended' })
      return true
    }
    if (issue.source === 'track') {
      const l = settings.layers.find((x) => x.id === issue.layerId)
      if (!track || !l || !mayAutoMove(l)) return false
      const plan = avoidPlanForLayer(l, track, geo)
      if (!plan.moved) return false
      updatePreviewLayer(l.id, { keyframes: plan.keyframes })
      return true
    }
    if (issue.endCardFix && !issue.move) {
      if ((settings.endCardLogoDelay ?? 0) >= issue.endCardFix.logoDelay) return false
      updatePreviewComposition({ endCardLogoDelay: issue.endCardFix.logoDelay })
      return true
    }
    if (issue.code === 'design-collision') {
      const l = settings.layers.find((x) => x.id === issue.layerId)
      if (!issue.move || !l || l.locked || issue.move.layerId !== l.id) return false
      updatePreviewLayer(l.id, movePatch(l, issue.move))
      return true
    }
    const fix = correctionFor(issue, input, platformZone) ?? fixForIssue(issue, settings, brand)
    if (!fix) return false
    updatePreviewLayer(fix.layerId, fix.patch)
    return true
  }, [settings, brand, updatePreviewLayer, updatePreviewComposition, track, geo, input, platformZone, safeAreaPatch])

  // One click for every correction that is safe: layer-by-layer, never a locked or hand-placed layer, one correction per layer so
  // two fixes never fight over the same layer (the rest are offered again on the next check).
  const applyAllSafe = useCallback(() => {
    const touched = new Set<string>()
    // Layers past the safe margin, hand-placed ones included: pulled back inside (and shrunk only when the block is taller than the room).
    for (const issue of report.issues) {
      const id = issue.layerId
      if (!id || touched.has(id)) continue
      const bounds = safeAreaPatch(issue)
      if (!bounds) continue
      updatePreviewLayer(id, bounds)
      touched.add(id)
    }
    // Other corrections on a layer just brought inside are offered again on the next check.
    for (const issue of report.issues) {
      const id = issue.layerId
      if (!id || touched.has(id) || issue.fixable || issue.source) continue
      const layer = settings.layers.find((l) => l.id === id)
      if (!layer || layer.locked || layer.placementSource === 'manual') continue
      const fix = correctionFor(issue, input, platformZone) ?? fixForIssue(issue, settings, brand)
      if (!fix) continue
      updatePreviewLayer(fix.layerId, fix.patch)
      touched.add(id)
    }
    // Placement problems (collisions, off-frame, over the subject): the engine's own recommendation, again skipping touched layers.
    const result = recommendPlacement(input)
    const items = result.proposals.filter((p) => p.moved && !touched.has(p.layerId))
    if (items.length) { applyPreviewPlacements(items); for (const p of items) touched.add(p.layerId) }
    // A ghost at the end card's fade that no layer move clears (a design's own text, or a layer with no room): the logo enters later.
    const hold = report.issues.reduce((m, i) => (i.endCardFix && !i.move ? Math.max(m, i.endCardFix.logoDelay) : m), 0)
    if (hold > (settings.endCardLogoDelay ?? 0)) { updatePreviewComposition({ endCardLogoDelay: hold }); touched.add('end-card') }
    return touched.size
  }, [report.issues, settings, brand, input, platformZone, updatePreviewLayer, updatePreviewComposition, applyPreviewPlacements, safeAreaPatch])

  const manualMoves = useMemo<ManualDesignMove[]>(() => {
    const out: ManualDesignMove[] = []
    const seenLayer = new Set<string>()
    for (const issue of report.issues) {
      if (issue.code !== 'design-collision' || !issue.move || !issue.layerId || seenLayer.has(issue.layerId)) continue
      const layer = settings.layers.find((l) => l.id === issue.layerId)
      if (!layer || layer.locked || layer.placementSource !== 'manual') continue
      seenLayer.add(issue.layerId)
      out.push({ layerId: layer.id, label: KIND_LABEL[layer.kind] ?? layer.kind, move: issue.move, message: issue.message })
    }
    return out
  }, [report.issues, settings.layers])
  const applyManualMoves = useCallback((layerIds?: readonly string[]) => {
    let n = 0
    for (const m of manualMoves) {
      if (layerIds && !layerIds.includes(m.layerId)) continue
      const layer = settings.layers.find((l) => l.id === m.layerId)
      if (!layer || layer.locked) continue
      updatePreviewLayer(layer.id, movePatch(layer, m.move))
      n += 1
    }
    return n
  }, [manualMoves, settings.layers, updatePreviewLayer])

  const subjectFinder = useSubjectFinder({ settings, videoUrl, isImageSource, setZones: setPreviewProtectedZones })

  const markSubject = useCallback((where: 'left' | 'center' | 'right' | 'clear') => {
    // Marking by hand replaces any automatic result too: the customer's call wins.
    const others = (settings.protectedZones ?? []).filter((z) => z.id !== 'customer-subject' && z.id !== 'auto-subject')
    if (where === 'clear') { setPreviewProtectedZones(others); return }
    setPreviewProtectedZones([...others, { id: 'customer-subject', label: 'Subject you marked', source: 'user', ...SUBJECT_ZONES[where] }])
  }, [settings.protectedZones, setPreviewProtectedZones])

  return { report, profile, sampling, zones, rightsNeedConfirmation: rightsNeedConfirmation(profile), show, applyRecommended, restoreRecommended, markSubject, canFixIssue, applyIssueFix, applyAllSafe, manualMoves, applyManualMoves, undo: undoPreview, canUndo: canUndoPreview, subjectFinder }
}
