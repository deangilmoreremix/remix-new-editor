'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { getRemotionDesignTemplate } from '../templates/registry'
import { resolveLayerText } from '../preview/layerContent'
import { collisionKey, designCollisionIssues, findDesignCollisions, measureStageItems, type DesignCollision, type MeasuredItem } from '../preview/placement/designCollision'
import { itemBelongsToLayer, planDesignCollisionMove } from '../preview/placement/designCollisionFix'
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

/**
 * Collisions inside designs and scenes, measured from what the preview really draws (DOM text rectangles, see
 * `preview/placement/designCollision.ts`). Checked while the page is open, so frames the preview shows (playing or scrubbed) are
 * covered; a collision seen at any of them stays reported until the layers change. Reports only: nothing is moved.
 */
export function useDesignCollisions(settings: PersonalizationPreviewSettings, brand: PreviewInputProps['brand']): QualityIssue[] {
  const hasDesign = settings.layers.some((l) => l.kind === 'design' && l.visible)
  // What the measurements depend on: which layers exist, their text and timing, and the frame shape.
  const signature = useMemo(() => JSON.stringify([settings.width, settings.height, settings.layers.map((l) => [l.id, l.kind, l.designId, l.visible, l.x, l.y, l.scale, l.startFrame, l.endFrame, l.text])]), [settings.layers, settings.width, settings.height])
  // Each collision keeps the measured items of the frame it was seen in, which the move that clears it is planned from.
  const seen = useRef(new Map<string, { c: DesignCollision; items: MeasuredItem[] }>())
  const [tick, setTick] = useState(0)
  const sigRef = useRef(signature)
  if (sigRef.current !== signature) { sigRef.current = signature; seen.current = new Map() }

  useEffect(() => {
    if (!hasDesign || typeof document === 'undefined') return
    const measure = () => {
      const stage = findStage()
      if (!stage) return
      let changed = false
      const items = measureStageItems(stage, settings.width, settings.height)
      for (const c of findDesignCollisions(items)) {
        const key = collisionKey(c)
        if (!seen.current.has(key)) { seen.current.set(key, { c, items }); changed = true }
      }
      if (changed) setTick((n) => n + 1)
    }
    measure()
    const id = window.setInterval(measure, POLL_MS)
    return () => window.clearInterval(id)
  }, [hasDesign, signature, settings.width, settings.height])

  return useMemo(() => {
    if (!hasDesign) return []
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
    const itemByCollision = new Map(entries.map((e) => [e.c, e.items]))
    return designCollisionIssues(entries.map((e) => e.c), {
      designName: (id) => getRemotionDesignTemplate(id)?.name ?? id,
      layerIdForText: (text, item) => layerOf(item ?? ({ text, rects: [{ left: 0, right: 0, top: 0, bottom: 0 }] } as MeasuredItem))?.layer.id,
      planFor: (c, layerId) => {
        const x = textLayers.find((t) => t.layer.id === layerId)
        const items = itemByCollision.get(c)
        return x && items ? planDesignCollisionMove({ layerId, layerText: x.text, items, width: settings.width, height: settings.height }) : null
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasDesign, tick, signature, brand])
}
