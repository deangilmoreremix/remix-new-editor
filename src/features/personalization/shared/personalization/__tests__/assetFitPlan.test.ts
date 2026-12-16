import { describe, expect, it } from 'vitest'
import { applyPlanItems, type PlanPorts } from '../planApply'
import { buildPlan, type PlanContext } from '../personalizationPlan'
import { recommendAssets } from '../profileSuggestions'
import { deriveVideoRoles } from '../roleSuggestions'
import type { DiscoveredAsset } from '../types'

const S = 'https://shop.example/gallery'
const asset = (o: Partial<DiscoveredAsset> & { id: string }): DiscoveredAsset => ({
  sourceUrl: `https://shop.example/${o.id}.jpg`, previewUrl: `https://shop.example/${o.id}.jpg`, sourceType: 'WEBSITE', category: 'storefront',
  selected: false, recommended: false, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: S, ...o,
} as DiscoveredAsset)

// Same relevance for all of them; only shape and size differ.
const wide = asset({ id: 'wide', width: 1920, height: 1080 })
const tall = asset({ id: 'tall', width: 1080, height: 1920 })
const square = asset({ id: 'square', width: 1200, height: 1200 })
const tiny = asset({ id: 'tiny', width: 480, height: 270 })
const photos = [tiny, square, tall, wide]

const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'headline' }], showEndCard: true, hasVoiceover: false })
const ctx = (o: Partial<PlanContext> = {}): PlanContext => ({
  assets: photos, profile: null, client: {}, roles, slots: { product: 0, service: 0 }, placed: {}, showEndCard: true, selection: { products: [], services: [] }, now: new Date('2026-12-10'), ...o,
})

describe('photos are matched to the shape and size of the video', () => {
  it('recommends the wide photo for a wide video and the tall one for a tall video', () => {
    const top = (videoAspect?: number) => recommendAssets(photos, { sections: ['firstFrame'], perSection: 1, videoAspect })[0]
    expect(top(16 / 9).assetId).toBe('wide')
    expect(top(9 / 16).assetId).toBe('tall')
    expect(top(1).assetId).toBe('square')
  })

  it('puts a photo that is too small for a full frame behind the others, and says why', () => {
    const recs = recommendAssets(photos, { sections: ['brand'], perSection: 4, videoAspect: 16 / 9 })
    expect(recs[recs.length - 1].assetId).toBe('tiny')
    expect(recs[recs.length - 1].reasons.join(' ')).toMatch(/too small for this place \(270px on the short side, 720px wanted\)/i)
    expect(recs[0].fit?.size).toBe('ok')
  })

  it('does not change the order of photos whose size is not known', () => {
    const unknown = ['a', 'b', 'c'].map((id) => asset({ id }))
    const ids = recommendAssets(unknown, { sections: ['firstFrame'], perSection: 3 }).map((r) => r.assetId)
    expect(ids).toEqual(['a', 'b', 'c'])
  })

  it('does not look at the shape of a logo, only that it is big enough to read', () => {
    const logos = [asset({ id: 'wordmark', category: 'logo', width: 1200, height: 200 }), asset({ id: 'speck', category: 'logo', width: 60, height: 60 })]
    const recs = recommendAssets(logos, { sections: ['logo'], perSection: 2 })
    expect(recs[0].assetId).toBe('wordmark')
    expect(recs[0].fit?.shape).toBe('any')
    expect(recs[1].fit?.size).toBe('low')
  })

  it('picks the opening scene by the video’s shape in the plan, and the reason says how well it fits', () => {
    const open = (videoAspect: number) => buildPlan(ctx({ videoAspect })).find((i) => i.id === 'opening.firstFrame')!
    const landscape = open(16 / 9)
    expect(landscape.assetId).toBe('wide')
    expect(landscape.reason).not.toMatch(/cropped/i)
    const portrait = open(9 / 16)
    expect(portrait.assetId).toBe('tall')
    expect(open(9 / 16).action).toMatchObject({ type: 'asset', assetId: 'tall', section: 'firstFrame' })
  })

  it('warns in the plan when the only photo would be cut hard or is too small', () => {
    const onlyWide = buildPlan(ctx({ assets: [wide], videoAspect: 9 / 16 })).find((i) => i.id === 'opening.firstFrame')!
    expect(onlyWide.assetId).toBe('wide')
    expect(onlyWide.reason).toMatch(/only 32% of it would show/)
    const onlyTiny = buildPlan(ctx({ assets: [tiny], videoAspect: 16 / 9 })).find((i) => i.id === 'opening.firstFrame')!
    expect(onlyTiny.reason).toMatch(/too small for this place/i)
  })

  it('offers the logo or a brand image for the call-to-action graphic and applies it to that slot, not another', async () => {
    const mark = asset({ id: 'mark', category: 'logo', subtype: 'primary', width: 800, height: 400 })
    const brandImg = asset({ id: 'brandimg', category: 'brand', width: 1600, height: 900 })
    const withCta = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'cta' }, { kind: 'headline' }], showEndCard: true, hasVoiceover: false })
    const plan = buildPlan(ctx({ assets: [mark, brandImg, wide], roles: withCta }))
    const graphic = plan.find((i) => i.id === 'cta.ctaGraphic')!
    expect(graphic).toMatchObject({ group: 'cta', status: 'ready', selectedByDefault: true, action: { type: 'asset', section: 'ctaGraphic' } })
    expect(['mark', 'brandimg']).toContain(graphic.assetId)
    expect(graphic.assetId).not.toBe('wide')

    const calls: Array<[string, string]> = []
    const ports = { importAsset: async (id: string, section: string) => { calls.push([id, section]); return [`lib-${id}`] }, removeLibraryAsset: () => {} } as unknown as PlanPorts
    const done = await applyPlanItems([graphic], ports)
    expect(done.applied).toEqual(['cta.ctaGraphic'])
    expect(calls).toEqual([[graphic.assetId, 'ctaGraphic']])
  })

  it('does not offer a call-to-action graphic when the video has no call to action, and flags a slot that already holds one', () => {
    const noCta = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'headline' }], showEndCard: true, hasVoiceover: false })
    const mark = asset({ id: 'mark', category: 'logo', width: 800, height: 400 })
    expect(buildPlan(ctx({ assets: [mark], roles: noCta })).some((i) => i.id === 'cta.ctaGraphic')).toBe(false)
    const withCta = deriveVideoRoles({ layers: [{ kind: 'cta' }], showEndCard: true, hasVoiceover: false })
    const held = buildPlan(ctx({ assets: [mark], roles: withCta, placed: { ctaGraphic: true } })).find((i) => i.id === 'cta.ctaGraphic')!
    expect(held).toMatchObject({ status: 'conflict', selectedByDefault: false })
  })

  it('assigns brand graphics to the elements they suit: the logo to the logo, scenic photos to the opening and closing scenes', async () => {
    const mark = asset({ id: 'mark', category: 'logo', subtype: 'primary', width: 800, height: 400 })
    const roles2 = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'headline' }], showEndCard: true, hasVoiceover: false })
    const plan = buildPlan(ctx({ assets: [mark, wide, square], roles: roles2 }))
    const logo = plan.find((i) => i.group === 'brand' && i.action.type === 'asset')!
    expect(logo.assetId).toBe('mark')
    const calls: Array<[string, string]> = []
    const ports = { importAsset: async (id: string, section: string) => { calls.push([id, section]); return [id] }, removeLibraryAsset: () => {} } as unknown as PlanPorts
    await applyPlanItems(plan.filter((i) => i.action.type === 'asset'), ports)
    const sections = Object.fromEntries(calls.map(([id, sec]) => [sec, id]))
    expect(sections.logo).toBe('mark')
    expect(sections.firstFrame).toBe('wide')
    expect(sections.lastFrame).toBeTruthy()
    // The opening scene never takes the logo, and a scenic photo never goes into the logo slot.
    expect(calls.filter(([, sec]) => sec === 'firstFrame').every(([id]) => id !== 'mark')).toBe(true)
    expect(calls.filter(([, sec]) => sec === 'logo').every(([id]) => id === 'mark')).toBe(true)
  })
})
