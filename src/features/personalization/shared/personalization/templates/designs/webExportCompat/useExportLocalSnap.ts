import React from 'react'
import { applyExportLocalSnap } from './localSnap'
import { snapStageTransforms } from './pixelAlign'
import { useWebExportCompat } from './compat'

/**
 * Export only: after every render, moves the text blocks under `ref` to the whole local pixel a browser paints them at (see `localSnap.ts`).
 * Does nothing in the preview (`active` false).
 */
export function useExportLocalSnap(ref: React.RefObject<HTMLElement | null>, active: boolean): void {
  React.useLayoutEffect(() => {
    const root = ref.current
    if (root && active) applyExportLocalSnap(root)
  })
}

/**
 * Designs whose stage also rounds its text blocks to the local pixel of the scaled stage (`applyExportLocalSnap`, the rule social-reel already used), export
 * only. Measured one switch at a time in the same build (docs/remotion-upgrade/slice-final35.md, 6 frames at 4:5, 4:3, 21:9 and 16:9 / 9:16 where sampled):
 * each is better with the rule (up to 0.65 points) and never worse by more than 0.05. Every other stage keeps its text where the layout puts it, because the
 * rule made brito-promo 0.5 -> 3.9 %, the chart designs +0.5, rve-countdown-timer 21:9 0.2 -> 2.0 % and camera-shake 21:9 0.75 -> 4.3 %.
 */
export const STAGE_TEXT_SNAP_DESIGNS: ReadonlySet<string> = new Set([
  'animated-headline', 'brush-stroke-reveal', 'chapter-title', 'community-chat', 'logo-blur-reveal', 'rve-bounce-text', 'rve-floating-bubble-text',
  'rve-logo-fade-reveal', 'rve-logo-scale-rotate', 'rve-popping-text', 'rve-progress-steps', 'rve-rotating-carousel', 'rve-sound-wave', 'rve-title-split',
  'rve-zoom-through', 'scene-kinetic-word-stack', 'scramble-text', 'wave-text',
])

export type StageTextSnapMode = 'off' | 'listed' | 'all'
let stageTextSnapMode: StageTextSnapMode = 'listed'

/** Harness hook: `off` = the final31 behaviour, `listed` (default) = only `STAGE_TEXT_SNAP_DESIGNS`, `all` = every stage (to measure a design). */
export function setStageTextSnapMode(mode: StageTextSnapMode): void {
  stageTextSnapMode = mode
}

export function stageTextSnapApplies(designId: string | null): boolean {
  return stageTextSnapMode === 'all' || (stageTextSnapMode === 'listed' && designId !== null && STAGE_TEXT_SNAP_DESIGNS.has(designId))
}

/**
 * Export only (slice final31): after every render, puts every uniformly scaled stage / block under `ref` on the whole pixel a browser paints its box at
 * (see `snapStageTransforms`). Does nothing in the preview.
 */
export function useExportStageSnap(ref: React.RefObject<HTMLElement | null>): void {
  const active = useWebExportCompat()
  React.useLayoutEffect(() => {
    const root = ref.current
    if (root && active) {
      snapStageTransforms(root)
      if (stageTextSnapApplies(root.getAttribute('data-remotion-design'))) applyExportLocalSnap(root)
    }
  })
}
