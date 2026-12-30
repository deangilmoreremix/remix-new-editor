import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { layerZIndex } from '../mediaRoles'
import { CAPTION_Z } from '../CaptionsLayer'

describe('caption stacking (final52)', () => {
  it('captions sit above every overlay layer (and its scrim) and below the end card', () => {
    expect(CAPTION_Z).toBeGreaterThan(layerZIndex('caption', 99))
    expect(CAPTION_Z).toBeLessThan(10000)
  })
  it('CaptionsLayer uses CAPTION_Z for both the line and the studio caption', () => {
    const src = readFileSync(join(process.cwd(), 'src/features/personalization/shared/personalization/preview/CaptionsLayer.tsx'), 'utf8')
    expect(src).toContain('zIndex={CAPTION_Z}')
    expect(src).toContain('zIndex: CAPTION_Z')
    expect(src).not.toMatch(/zIndex[=:]\s*\{?\s*900\b/)
  })
})
