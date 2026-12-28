/**
 * The Look > Stylize effect as `@remotion/effects` descriptors for the footage's `effects` prop (`<Video>` and `<Img>`), or undefined when none.
 * The same descriptors are used by the live Player and the browser export (verified in the real exporter, docs/remotion-upgrade/slice-final1.md).
 * Strength 0..1 is mapped to each effect's own parameter; every value is derived from the footage's pixel size so a 1080p and a 720p
 * export of the same project look alike.
 */
import { chromaticAberration } from '@remotion/effects/chromatic-aberration'
import { pixelate } from '@remotion/effects/pixelate'
import { scanlines } from '@remotion/effects/scanlines'
import type { LookSettings, StylizeSettings } from './effects'

export function stylizeParams(s: StylizeSettings, widthPx: number) {
  const k = Math.max(0.25, widthPx / 1920)
  const a = Math.min(1, Math.max(0, s.amount))
  switch (s.kind) {
    case 'rgb-split': return { amount: Math.round((1 + a * 24) * k * 10) / 10, angle: 0 }
    case 'scanlines': return { amount: Math.round((0.12 + a * 0.6) * 100) / 100, spacing: Math.max(2, Math.round(6 * k)), thickness: Math.max(1, Math.round(3 * k)) }
    case 'pixelate': return { blockSize: Math.max(2, Math.round((3 + a * 40) * k)) }
  }
}

export function lookStyleEffects(look: LookSettings | undefined, widthPx: number) {
  const st = look?.stylize
  if (!st || st.amount <= 0) return undefined
  const p = stylizeParams(st, widthPx)
  if (st.kind === 'rgb-split') return [chromaticAberration(p as { amount: number; angle: number })]
  if (st.kind === 'scanlines') return [scanlines(p as { amount: number; spacing: number; thickness: number })]
  return [pixelate(p as { blockSize: number })]
}
