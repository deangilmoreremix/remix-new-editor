'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { getRemotionDesignTemplate } from '../templates/registry'
import { resolveLayerText } from '../preview/layerContent'
import { collisionKey, designCollisionIssues, findDesignCollisions, measureStageItems, type DesignCollision } from '../preview/placement/designCollision'
import type { PersonalizationPreviewSettings, PreviewInputProps } from '../preview/types'
import type { QualityIssue } from '../preview/placement/types'

/** The live preview stage: the element with the composition's aspect ratio that holds the editor's drag handles. */
export function findStage(doc: Document = document): HTMLElement | null {
  const handle = doc.querySelector('[aria-label^="Move "]')
  for (let e: HTMLElement | null = handle as HTMLElement | null; e; e = e.parentElement) {
    if (e.style?.aspectRatio) return e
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
  const seen = useRef(new Map<string, DesignCollision>())
  const [tick, setTick] = useState(0)
  const sigRef = useRef(signature)
  if (sigRef.current !== signature) { sigRef.current = signature; seen.current = new Map() }

  useEffect(() => {
    if (!hasDesign || typeof document === 'undefined') return
    const measure = () => {
      const stage = findStage()
      if (!stage) return
      let changed = false
      for (const c of findDesignCollisions(measureStageItems(stage, settings.width, settings.height))) {
        const key = collisionKey(c)
        if (!seen.current.has(key)) { seen.current.set(key, c); changed = true }
      }
      if (changed) setTick((n) => n + 1)
    }
    measure()
    const id = window.setInterval(measure, POLL_MS)
    return () => window.clearInterval(id)
  }, [hasDesign, signature, settings.width, settings.height])

  return useMemo(() => {
    if (!hasDesign) return []
    const byText = new Map<string, string>()
    for (const l of settings.layers) {
      if (l.kind === 'design' || !l.visible) continue
      const text = (resolveLayerText(l, brand) ?? '').trim()
      if (text) byText.set(text, l.id)
    }
    return designCollisionIssues([...seen.current.values()], {
      designName: (id) => getRemotionDesignTemplate(id)?.name ?? id,
      layerIdForText: (text) => byText.get(text),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasDesign, tick, signature, brand])
}
