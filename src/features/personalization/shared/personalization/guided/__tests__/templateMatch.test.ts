import { describe, expect, it } from 'vitest'
import type { VideoDemo } from '@ohb/data/types'
import { recommendTemplates, templateSignal, hasBusinessSignal, type TemplateCandidate } from '../templateMatch'
import type { DiscoveredAsset } from '../../types'

let n = 0
const demo = (title: string, useCase: string, tags: string[], extra: Partial<VideoDemo> = {}): TemplateCandidate => {
  n += 1
  return {
    id: `lib:demo-${n}`,
    demo: {
      id: n, slug: `demo-${n}`, title, category: 'Cinema', rawCategory: '', useCase, videoSrc: `/v/${n}.mp4`, posterSrc: `/p/${n}.jpg`,
      prompt: '', studioTab: 'x', tags, sourceRepo: 'test', branding: 'none', ...extra,
    } as VideoDemo,
  }
}

const LIB: TemplateCandidate[] = [
  demo('Pizza dish menu showcase', 'A chef plates a gourmet pizza for the restaurant menu', ['restaurant', 'pizza', 'dish']),
  demo('Test drive showcase', 'A luxury car on the highway, a vehicle showcase', ['car', 'vehicle', 'automotive']),
  demo('Open house tour', 'A real estate agent walks a living room and bedroom, property listing', ['real estate', 'apartment']),
  demo('Gym workout promo', 'Strength and cardio training at the gym, a membership promotion', ['fitness', 'gym', 'workout']),
  demo('Salon skincare treatment', 'A facial and hair treatment at the salon', ['beauty', 'skincare', 'salon']),
  demo('Watch product unboxing', 'Unboxing a leather watch, an ecommerce product video', ['ecommerce', 'watch']),
  demo('Cat meme montage', 'A funny viral meme for entertainment', ['meme', 'viral']),
]
const byTitle = (m: ReturnType<typeof recommendTemplates>, text: string) => m.find((x) => x.demo.title.includes(text))

const sig = (over: Parameters<typeof templateSignal>[0]) => templateSignal(over)

describe('recommendTemplates', () => {
  it('ranks a restaurant’s own kind of video first and leaves unrelated ones out', () => {
    const m = recommendTemplates(LIB, sig({ client: { businessName: 'Bella', industry: 'restaurant', productService: 'pizza' } }))
    expect(m[0].demo.title).toBe('Pizza dish menu showcase')
    expect(m[0].reasons.join(' ')).toMatch(/Restaurants/)
    expect(byTitle(m, 'Cat meme')).toBeUndefined()
    expect(byTitle(m, 'Test drive')).toBeUndefined()
  })

  it.each([
    ['automotive dealership selling cars', 'Test drive showcase'],
    ['real estate agency, apartment listings', 'Open house tour'],
    ['gym offering workout and fitness training', 'Gym workout promo'],
    ['beauty salon for skincare and hair', 'Salon skincare treatment'],
    ['ecommerce store selling leather watches', 'Watch product unboxing'],
  ])('%s → %s is first', (industry, title) => {
    const m = recommendTemplates(LIB, sig({ client: { businessName: 'X', industry } }))
    expect(m[0].demo.title).toBe(title)
  })

  it('uses the business’s own product names as a reason', () => {
    const m = recommendTemplates(LIB, sig({
      client: { businessName: 'Bella', industry: 'restaurant' },
      profile: { products: [{ name: 'Margherita pizza' }] } as never,
    }))
    expect(m[0].reasons.join(' ')).toMatch(/pizza/i)
  })

  it('says what is missing instead of promising photos the business does not have', () => {
    const none = recommendTemplates(LIB, sig({ client: { industry: 'restaurant pizza' }, assets: [] }))
    expect(none[0].missing.join(' ')).toMatch(/Product photos \(none found yet\)/)
    expect(none[0].missing.join(' ')).toMatch(/logo/i)
    const assets = [
      { id: 'a', category: 'product', rejected: false }, { id: 'b', category: 'product', rejected: false }, { id: 'c', category: 'logo', rejected: false },
    ] as unknown as DiscoveredAsset[]
    const some = recommendTemplates(LIB, sig({ client: { industry: 'restaurant pizza' }, assets }))
    expect(some[0].supports.join(' ')).toMatch(/Product photos \(2 found\)/)
    expect(some[0].supports.join(' ')).toMatch(/Your logo/)
    expect(some[0].missing.join(' ')).not.toMatch(/Product photos/)
  })

  it('does not count rejected photos', () => {
    const assets = [{ id: 'a', category: 'product', rejected: true }] as unknown as DiscoveredAsset[]
    const m = recommendTemplates(LIB, sig({ client: { industry: 'restaurant pizza' }, assets }))
    expect(m[0].missing.join(' ')).toMatch(/Product photos/)
  })

  it('marks other brands’ logos and unchecked clips, and ranks a clean clip above a branded one', () => {
    const lib = [
      demo('Branded pizza', 'restaurant pizza dish', ['restaurant'], { branding: 'logo' }),
      demo('Clean pizza', 'restaurant pizza dish', ['restaurant'], { branding: 'none' }),
      demo('Unchecked pizza', 'restaurant pizza dish', ['restaurant'], { branding: 'unreviewed' }),
    ]
    const m = recommendTemplates(lib, sig({ client: { industry: 'restaurant' } }))
    expect(m.map((x) => x.demo.title)).toEqual(['Clean pizza', 'Unchecked pizza', 'Branded pizza'])
    expect(byTitle(m, 'Branded')!.limitations.join(' ')).toMatch(/another brand/)
    expect(byTitle(m, 'Unchecked')!.limitations.join(' ')).toMatch(/Not checked/)
  })

  it('never offers a presenter: a clip with a person says it is chosen by the user', () => {
    const lib = [demo('Chef host talking', 'A restaurant chef presenter speaks to camera', ['restaurant', 'presenter'])]
    const m = recommendTemplates(lib, sig({ client: { industry: 'restaurant' } }))
    expect(m[0].limitations.join(' ')).toMatch(/always chosen by you/)
  })

  it('prefers promotional clips only for a live offer, not an expired one', () => {
    const lib = [
      demo('Restaurant dish', 'restaurant pizza dish', ['restaurant']),
      demo('Restaurant special offer', 'restaurant pizza sale promo offer', ['restaurant']),
    ]
    const live = recommendTemplates(lib, sig({ client: { industry: 'restaurant' }, profile: { offers: [{ text: '2 for 1', valid_until: '2999-01-01' }] } as never }))
    expect(live[0].demo.title).toBe('Restaurant special offer')
    expect(live[0].reasons.join(' ')).toMatch(/published offer/)
    const expired = recommendTemplates(lib, sig({ client: { industry: 'restaurant' }, profile: { offers: [{ text: '2 for 1', valid_until: '2001-01-01' }] } as never }))
    expect(expired.some((m) => m.reasons.join(' ').includes('published offer'))).toBe(false)
  })

  it('lets a chosen tone nudge the order and says so', () => {
    const lib = [
      demo('Restaurant plain', 'restaurant dish', ['restaurant']),
      demo('Restaurant luxury', 'restaurant dish, an elegant luxury look', ['restaurant']),
    ]
    const m = recommendTemplates(lib, sig({ client: { industry: 'restaurant' }, tone: 'luxury' }))
    expect(m[0].demo.title).toBe('Restaurant luxury')
    expect(m[0].reasons.join(' ')).toMatch(/luxury tone/)
  })

  it('does not recommend a clip for a passing keyword alone, nor for the catch-all niche', () => {
    const lib = [
      demo('Funny cat meme', 'A funny viral comedy meme of a cat in a bedroom', ['meme', 'comedy', 'viral', 'bedroom']),
      demo('Rainbow portal loop', 'A business promo hero loop for any company', ['promo']),
    ]
    expect(recommendTemplates(lib, sig({ client: { industry: 'real estate' } }))).toEqual([])
    expect(recommendTemplates(lib, sig({ client: { industry: 'plumbing services company' } }))).toEqual([])
  })

  it('returns nothing when the business says nothing about itself', () => {
    const s = sig({ client: {} })
    expect(hasBusinessSignal(s)).toBe(false)
    expect(recommendTemplates(LIB, s)).toEqual([])
  })

  it('is deterministic and respects the limit', () => {
    const s = sig({ client: { industry: 'restaurant pizza' } })
    const a = recommendTemplates(LIB, s)
    const b = recommendTemplates(LIB, s)
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id))
    expect(recommendTemplates(LIB, s, 1)).toHaveLength(1)
  })

  it('never mutates or selects: it only returns candidates', () => {
    const before = JSON.stringify(LIB)
    recommendTemplates(LIB, sig({ client: { industry: 'restaurant' } }))
    expect(JSON.stringify(LIB)).toBe(before)
  })
})


describe('video shape (only when a person asks for one)', () => {
  const pair = [
    demo('Pizza dish menu showcase wide', 'A chef plates a gourmet pizza for the restaurant menu', ['restaurant', 'pizza', 'dish'], { aspectRatio: '16:9' }),
    demo('Pizza dish menu showcase tall', 'A chef plates a gourmet pizza for the restaurant menu', ['restaurant', 'pizza', 'dish'], { aspectRatio: '9:16' }),
  ]
  const client = { industry: 'restaurant pizza' }
  it('ignores shape unless one was asked for', () => {
    const [a, b] = recommendTemplates(pair, sig({ client }))
    expect(a.score).toBe(b.score)
    expect([...a.supports, ...a.limitations, ...b.supports, ...b.limitations].some((t) => /shape|Shaped/.test(t))).toBe(false)
  })
  it('ranks the asked-for shape first and says so, and says when a clip is shaped differently', () => {
    const [first, second] = recommendTemplates(pair, sig({ client, wantedAspect: '9:16' }))
    expect(first.demo.aspectRatio).toBe('9:16')
    expect(first.supports).toContain('The 9:16 shape you asked for')
    expect(second.limitations).toContain('Shaped 16:9, not the 9:16 you asked for')
  })
  it('leaves a clip with no stated shape alone', () => {
    const lib = [demo('Pizza dish menu showcase', 'A chef plates a gourmet pizza for the restaurant menu', ['restaurant', 'pizza', 'dish'])]
    const [m] = recommendTemplates(lib, sig({ client, wantedAspect: '1:1' }))
    expect(m.limitations.some((t) => /Shaped/.test(t))).toBe(false)
  })
})
