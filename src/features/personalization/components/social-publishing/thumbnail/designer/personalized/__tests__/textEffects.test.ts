// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { compileThumbnail, animationFrames, TEMPLATES, SAMPLE_DATA, type ThumbData, type AnimationKind } from '..'

const measure = (text: string, font: string) => { const c = createCanvas(10, 10).getContext('2d'); c.font = font; return c.measureText(text).width }
const real = (over: Partial<ThumbData> = {}): ThumbData => ({ ...SAMPLE_DATA, isSample: false, ...over })
const find = (frames: ReturnType<typeof animationFrames>, i: number, name: string) => frames[i].layers.find((l) => l.name === name) as any

describe('animated text effects', () => {
  const tpl = TEMPLATES.find((t) => t.id === 'personal-greeting')!
  const c = compileThumbnail(tpl, real({ presenterUrl: 'https://x/p.png' }), { width: 600, height: 338, measure })
  for (const kind of ['headline-pop', 'headline-drift'] as AnimationKind[]) {
    it(`${kind}: first frame is the plain design and the headline moves later`, () => {
      const f = animationFrames(c, 12, { kind })
      expect(f[0].layers).toEqual(c.project.layers)
      const a = find(f, 0, 'Headline'); const b = find(f, 6, 'Headline')
      expect(kind === 'headline-pop' ? b.fontSize > a.fontSize : b.x > a.x).toBe(true)
    })
  }
  it('badge-bounce lifts the badge when the design has one', () => {
    const withBadge = TEMPLATES.map((t) => compileThumbnail(t, real(), { width: 600, height: 338, measure })).find((x) => x.project.layers.some((l) => l.name === 'Badge'))
    expect(withBadge).toBeTruthy()
    const f = animationFrames(withBadge!, 12, { kind: 'badge-bounce' })
    expect(f[0].layers).toEqual(withBadge!.project.layers)
    expect(find(f, 6, 'Badge').y).toBeLessThan(find(f, 0, 'Badge').y)
  })
})

import { applicableEffects, MOTION_EFFECTS } from '..'
describe('motion registry', () => {
  it('offers only effects whose part is in the design', () => {
    const empty = applicableEffects({ layers: [] })
    expect(empty).toHaveLength(0)
    const c = compileThumbnail(TEMPLATES.find((t) => t.id === 'personal-greeting')!, real({ presenterUrl: 'https://x/p.png' }), { width: 600, height: 338, measure })
    const ids = applicableEffects(c.project).map((e) => e.id)
    expect(ids).toContain('headline-pop')
    expect(ids.length).toBeLessThanOrEqual(MOTION_EFFECTS.length)
  })
  it('every offered effect really changes some frame', () => {
    for (const t of TEMPLATES) {
      const c = compileThumbnail(t, real({ presenterUrl: 'https://x/p.png', screenshotUrl: 'https://x/s.png' }), { width: 600, height: 338, measure })
      for (const e of applicableEffects(c.project)) {
        const f = animationFrames(c, 12, { kind: e.id })
        expect(JSON.stringify(f[6].layers), `${t.id} ${e.id}`).not.toBe(JSON.stringify(f[0].layers))
      }
    }
  })
})
