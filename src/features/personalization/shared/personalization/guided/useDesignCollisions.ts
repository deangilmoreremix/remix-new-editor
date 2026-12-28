'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { getRemotionDesignTemplate } from '../templates/registry'
import { resolveLayerText } from '../preview/layerContent'
import { endCardLogoDelayFor } from '../preview/endCard'
import { endCardGhostAbsoluteFrames, probeFrames } from './endCardGhostProbe'
import { collisionKey, designCollisionIssues, findDesignCollisions, measureStageItems, type DesignCollision, type MeasuredItem } from '../preview/placement/designCollision'
import { itemBelongsToLayer, planJointMoves, type InkRect, type JointLayer } from '../preview/placement/designCollisionFix'
import { isImageLayerKind } from '../preview/presets'
import { layerBoxMetrics } from './overlayGeometry'
import type { PersonalizationPreviewSettings, PreviewInputProps } from '../preview/types'
import type { QualityIssue } from '../preview/placement/types'

/** The live preview stage: the element with the composition's aspect ratio that holds the editor's drag handles. */
export function findStage(doc: Document = document): HTMLElement | null {
  // Not the first "Move ..." element: once a design is added the layer list has "Move <design> earlier / later" BUTTONS (outside the stage), and
  // picking one of those found no stage at all, so collisions inside designs were never measured. A drag handle is a DIV inside the stage.
  for (const handle of doc.querySelectorAll('[aria-label^="Move "]')) {
    if (handle.tagName === 'BUTTON') continue
    for (let e: HTMLElement | null = handle as HTMLElement; e; e = e.parentElement) {
      if (e.style?.aspectRatio) return e
    }
  }
  return null
}

const POLL_MS = 600
/** Wait after the last change before the end card's ghost frames are drawn off-screen (a change of text or position settles first). */
const PROBE_DELAY_MS = 700

/**
 * Collisions inside designs and scenes, measured from what the preview really draws (DOM text rectangles, see
 * `preview/placement/designCollision.ts`). Checked while the page is open, so frames the preview shows (playing or scrubbed) are
 * covered; a collision seen at any of them stays reported until the layers change. Reports only: nothing is moved.
 */
export function useDesignCollisions(settings: PersonalizationPreviewSettings, brand: PreviewInputProps['brand']): QualityIssue[] {
  const hasDesign = settings.layers.some((l) => l.kind === 'design' && l.visible)
  // The end card's fade-in is checked too (exactly, see endCardGhostProbe.ts), so a video with an end card is covered even without a design.
  const active = hasDesign || settings.showEndCard
  // What the measurements depend on: which layers exist, their text and timing, the frame shape, and what the end card shows.
  const signature = useMemo(() => JSON.stringify([settings.width, settings.height, settings.showEndCard, settings.endCardLogoDelay ?? 0, settings.fps, settings.durationInFrames, brand.logoUrl, brand.businessName, brand.phone, brand.website, brand.cta, settings.layers.map((l) => [l.id, l.kind, l.designId, l.visible, l.x, l.y, l.scale, l.startFrame, l.endFrame, l.text])]), [settings.layers, settings.width, settings.height, settings.showEndCard, settings.endCardLogoDelay, settings.fps, settings.durationInFrames, brand.logoUrl, brand.businessName, brand.phone, brand.website, brand.cta])
  // Each collision keeps the measured items of the frame it was seen in, which the move that clears it is planned from.
  const seen = useRef(new Map<string, { c: DesignCollision; items: MeasuredItem[] }>())
  // Everything drawn at any frame measured so far (deduplicated): a layer is moved clear of what is there at ANY time, not just in the frame it was seen in.
  const everything = useRef(new Map<string, MeasuredItem>())
  const [tick, setTick] = useState(0)
  const sigRef = useRef(signature)
  if (sigRef.current !== signature) { sigRef.current = signature; seen.current = new Map(); everything.current = new Map() }

  useEffect(() => {
    if (!active || typeof document === 'undefined') return
    // What one frame shows: remembered, and checked for collisions. The live stage (any frame the customer scrubs or plays to) and the end card's exact ghost
    // frames (probed below) go through the same path.
    const ingest = (items: MeasuredItem[]): boolean => {
      let changed = false
      for (const it of items) {
        const key = `${it.kind}|${it.owner}|${it.text}|${it.rects.map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')).join(';')}`
        if (!everything.current.has(key) && everything.current.size < 800) { everything.current.set(key, it); changed = true }
      }
      for (const c of findDesignCollisions(items)) {
        const key = collisionKey(c)
        if (!seen.current.has(key)) { seen.current.set(key, { c, items }); changed = true }
      }
      return changed
    }
    const measure = () => {
      // A poll can fire after its document is gone (a test environment torn down, a page unloading): nothing to measure then.
      if (typeof document === 'undefined') return
      const stage = findStage()
      if (!stage) return
      if (ingest(measureStageItems(stage, settings.width, settings.height))) setTick((n) => n + 1)
    }
    measure()
    const id = window.setInterval(measure, POLL_MS)
    // The end card's ghost frames, from its own timing: a short wait after the last change, then each of those frames is drawn once off-screen and read.
    let live = true
    const probeTimer = window.setTimeout(() => {
      const frames = endCardGhostAbsoluteFrames(settings)
      if (!frames.length) return
      probeFrames(settings, brand, frames).then((results) => {
        if (!live) return
        let changed = false
        for (const r of results) changed = ingest(r.items) || changed
        if (changed) setTick((n) => n + 1)
      }).catch((e) => { console.warn('pz end-card ghost probe failed', e) })
    }, PROBE_DELAY_MS)
    return () => { live = false; window.clearInterval(id); window.clearTimeout(probeTimer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, signature, settings.width, settings.height])

  return useMemo(() => {
    if (!active) return []
    const textLayers = settings.layers
      .filter((l) => l.kind !== 'design' && l.visible)
      .map((l) => ({ layer: l, text: (resolveLayerText(l, brand) ?? '').trim() }))
      .filter((x) => x.text)
    // A measured text node is a piece of its layer's text (a line, or one word of a word-by-word entrance). Which layer: the one whose text holds it
    // and, when several do, the one whose box the piece sits in.
    const layerOf = (item: MeasuredItem) => {
      const cands = textLayers.filter((x) => itemBelongsToLayer(item.text, x.text))
      if (cands.length <= 1) return cands[0]
      const r = item.rects[0]
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2
      return cands.find((x) => {
        const m = layerBoxMetrics(x.layer, settings.width, settings.height, x.text, settings.brandFonts)
        return cx >= m.leftPx - 4 && cx <= m.leftPx + m.widthPx + 4 && cy >= m.topPx - 4 && cy <= m.topPx + m.heightPx + 4
      }) ?? cands[0]
    }
    const entries = [...seen.current.values()]
    const { width, height } = settings
    // A measured picture belongs to the image layer whose box holds its centre (closest centre wins).
    const imageLayers = settings.layers.filter((l) => l.kind !== 'design' && l.visible && isImageLayerKind(l.kind))
    const pictureLayer = (item: MeasuredItem) => {
      const r = item.rects[0]
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2
      let best: { id: string; d: number } | undefined
      for (const l of imageLayers) {
        const m = layerBoxMetrics(l, width, height, '', settings.brandFonts)
        if (cx < m.leftPx - 6 || cx > m.leftPx + m.widthPx + 6 || cy < m.topPx - 6 || cy > m.topPx + m.heightPx + 6) continue
        const d = Math.hypot(cx - (m.leftPx + m.widthPx / 2), cy - (m.topPx + m.heightPx / 2))
        if (!best || d < best.d) best = { id: l.id, d }
      }
      return best?.id
    }
    const layerIdOf = (item: MeasuredItem): string | undefined => item.endCard ? undefined : item.kind === 'picture' ? pictureLayer(item) : layerOf(item)?.layer.id
    // The layers colliding with a design, and every measured item of each; their moves are planned together (an end card is a stack).
    const colliding = new Set<string>()
    for (const e of entries) {
      for (const it of [e.c.a, e.c.b]) if (!it.owner) { const id = layerIdOf(it); if (id) colliding.add(id) }
    }
    const everyItem = [...everything.current.values()]
    const ownItems = new Map<string, MeasuredItem[]>()
    const fixed: InkRect[] = []
    for (const it of everyItem) {
      const id = !it.owner ? layerIdOf(it) : undefined
      const layer = id ? settings.layers.find((l) => l.id === id) : undefined
      if (id && colliding.has(id) && layer && !layer.locked) { (ownItems.get(id) ?? ownItems.set(id, []).get(id)!).push(it); continue }
      // A design's own pictures sit behind its text on purpose; everything else is something the moved layers must stay clear of.
      if (it.kind === 'picture' && it.owner) continue
      for (const r of it.rects) fixed.push(it.kind === 'picture' ? { ...r, noTrim: true } : r)
    }
    const jointLayers: JointLayer[] = []
    for (const [id, items] of ownItems) {
      const layer = settings.layers.find((l) => l.id === id)!
      const text = textLayers.find((t) => t.layer.id === id)?.text ?? ''
      const own: InkRect[] = items.flatMap((i) => i.rects.map((r) => (i.kind === 'picture' ? { ...r, noTrim: true } : r)))
      const m0 = layerBoxMetrics(layer, width, height, text, settings.brandFonts)
      jointLayers.push({
        layerId: id,
        own,
        rectsAt: (s) => {
          const next = Math.round(layer.scale * s * 10000) / 10000
          if (next < 0.05) return null
          const m1 = layerBoxMetrics({ ...layer, scale: next }, width, height, text, settings.brandFonts)
          if (!(m0.widthPx > 0) || !(m1.widthPx > 0)) return null
          const k = m1.widthPx / m0.widthPx
          return own.map((r) => ({ left: m1.leftPx + (r.left - m0.leftPx) * k, right: m1.leftPx + (r.right - m0.leftPx) * k, top: m1.topPx + (r.top - m0.topPx) * k, bottom: m1.topPx + (r.bottom - m0.topPx) * k, ...(r.noTrim ? { noTrim: true } : {}) }))
        },
      })
    }
    const moves = planJointMoves({ layers: jointLayers, fixed, width, height })
    return designCollisionIssues(entries.map((e) => e.c), {
      logoDelay: endCardLogoDelayFor(settings.fps),
      designName: (id) => getRemotionDesignTemplate(id)?.name ?? id,
      layerIdForText: (text, item) => layerIdOf(item ?? ({ kind: 'overlay-text', owner: '', nodeId: -1, text, rects: [{ left: 0, right: 0, top: 0, bottom: 0 }] } as MeasuredItem)),
      planFor: (_c, layerId) => moves.get(layerId) ?? null,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, tick, signature, brand])
}
