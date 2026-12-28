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
 * Export only (slice final31): after every render, puts every uniformly scaled stage / block under `ref` on the whole pixel a browser paints its box at
 * (see `snapStageTransforms`). Does nothing in the preview.
 */
export function useExportStageSnap(ref: React.RefObject<HTMLElement | null>): void {
  const active = useWebExportCompat()
  React.useLayoutEffect(() => {
    const root = ref.current
    if (root && active) snapStageTransforms(root)
  })
}
