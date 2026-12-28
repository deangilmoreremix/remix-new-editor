import { describe, expect, it } from 'vitest'
import { cleanStudioCaptions } from '../studioCaptions'
import { clearCaptions, captionsArePinned, plainCaptionBand } from '../captionReflow'
import { rectsOverlap, studioBandRect } from '../studioClearance'
import { layerBlockers } from '../captionBlockers'
import { createLayer } from '../../preview/presets'
import { DEFAULT_CAPTION_STYLE, type CaptionSettings } from '../../preview/captions'

const W = 1920, H = 1080
const brand = { businessName: 'Acme', headline: 'Hello', offer: 'Save big', cta: 'Book online today', phone: '', website: '', logoUrl: '', productUrl: '', serviceUrl: '', tagline: '' } as never
const tok = (text: string, i: number) => ({ text: (i ? ' ' : '') + text, fromMs: i * 400, toMs: i * 400 + 400 })
const studioCaps = (style: Record<string, unknown> = {}): CaptionSettings => ({
  enabled: true, cues: [], style: { ...DEFAULT_CAPTION_STYLE },
  studio: cleanStudioCaptions({ pages: [{ startMs: 0, durationMs: 1600, tokens: ['hello', 'brave', 'new', 'world'].map(tok) }], style: { fontSize: 6, position: 'bottom', ...style } })!,
})
const plainCaps = (style: object = {}): CaptionSettings => ({
  enabled: true, style: { ...DEFAULT_CAPTION_STYLE, position: 'bottom', ...style },
  cues: [{ id: 'c1', start: 0, end: 3, text: 'This is a fairly long caption line that talks about the service' }],
})
const geo = (layers: ReturnType<typeof createLayer>[]) => ({ width: W, height: H, fps: 30, layers })
const cta = { ...createLayer('cta'), x: 0.5, y: 0.9, scale: 0.05, visible: true, startFrame: 0, endFrame: 120 }
const overlapsAny = (r: { left: number; right: number; top: number; bottom: number }, g: ReturnType<typeof geo>) =>
  layerBlockers(g.layers, brand, W, H, [{ startFrame: 0, endFrame: 90 }]).some((b) => rectsOverlap(r, b))

describe('clearCaptions: Studio shrink', () => {
  it('shrinks the Studio text when no position clears but a smaller size does', () => {
    const wall = (id: string, y: number) => ({ ...cta, id, x: 0.5, y, scale: 0.14 })
    const g = geo([wall('a', 0.17), wall('b', 0.83)])
    const big = studioCaps({ fontSize: 20 })
    const band = studioBandRect(big.studio!, W, H)
    const blockers = layerBlockers(g.layers, brand, W, H, [{ startFrame: 0, endFrame: 90 }])
    const gap = Math.min(...blockers.map((r) => r.top).filter((t) => t > 0.5)) - Math.max(...blockers.map((r) => r.bottom).filter((t) => t < 0.5))
    // the band is taller than the clear gap between the two layers, so moving it cannot help
    expect(band.bottom - band.top).toBeGreaterThan(gap)
    const out = clearCaptions(big, brand, g)!
    expect(out.studio!.style.fontSize).toBeLessThan(20)
    expect(overlapsAny(studioBandRect(out.studio!, W, H), g)).toBe(false)
  })
})

describe('clearCaptions', () => {
  it('leaves captions alone when nothing is covered, and returns the same object', () => {
    const c = studioCaps()
    expect(clearCaptions(c, brand, geo([{ ...cta, y: 0.2 }]))).toBe(c)
    const p = plainCaps()
    expect(clearCaptions(p, brand, geo([{ ...cta, y: 0.2 }]))).toBe(p)
  })
  it('moves Studio captions off a CTA that sits where they go', () => {
    const g = geo([{ ...cta, y: 0.8 }])
    const out = clearCaptions(studioCaps(), brand, g)!
    expect(out).not.toBe(studioCaps())
    const y = out.studio!.style.positionY!
    expect(y).toBeDefined()
    // at the new height the captions' band is clear of the CTA (and still on the frame)
    const band = studioBandRect(out.studio!, W, H)
    expect(overlapsAny(band, g)).toBe(false)
    expect(band.bottom).toBeLessThanOrEqual(0.98 + 1e-6)
  })
  it('moves plain captions off a CTA that sits where they go, and the new band is clear', () => {
    const g = geo([cta])
    const c = plainCaps()
    expect(overlapsAny(plainCaptionBand(c, W, H)!, g)).toBe(true)
    const out = clearCaptions(c, brand, g)!
    expect(out.style.positionY).toBeDefined()
    expect(overlapsAny(plainCaptionBand(out, W, H, out.style.positionY)!, g)).toBe(false)
  })
  it('never touches captions the customer placed or protected', () => {
    const g = geo([cta])
    const dragged = studioCaps({ positionY: 0.9 })
    expect(clearCaptions(dragged, brand, g)).toBe(dragged)
    const offset = plainCaps({ offsetY: 0.05 })
    expect(clearCaptions(offset, brand, g)).toBe(offset)
    const off = plainCaps({ keepClear: false })
    expect(captionsArePinned(off)).toBe(true)
    expect(clearCaptions(off, brand, g)).toBe(off)
  })
  it('ignores layers that are not on screen while a caption is', () => {
    const late = { ...cta, startFrame: 600, endFrame: 700 }
    const c = plainCaps()
    expect(clearCaptions(c, brand, geo([late]))).toBe(c)
  })
  it('ignores disabled captions and missing brand', () => {
    const c = { ...plainCaps(), enabled: false }
    expect(clearCaptions(c, brand, geo([cta]))).toBe(c)
    const d = plainCaps()
    expect(clearCaptions(d, undefined, geo([cta]))).toBe(d)
    expect(clearCaptions(undefined, brand, geo([cta]))).toBeUndefined()
  })
})
