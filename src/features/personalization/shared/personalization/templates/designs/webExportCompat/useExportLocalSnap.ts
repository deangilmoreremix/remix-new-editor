import React from 'react'
import { applyExportLocalSnap } from './localSnap'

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
