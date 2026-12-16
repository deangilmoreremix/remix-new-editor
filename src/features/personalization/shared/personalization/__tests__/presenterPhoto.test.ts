import { describe, expect, it } from 'vitest'
import { applyPlanItems, type PlanPorts } from '../planApply'
import { buildPlan, type PlanContext } from '../personalizationPlan'
import { deriveVideoRoles } from '../roleSuggestions'
import type { DiscoveredAsset } from '../types'

const asset = (o: Partial<DiscoveredAsset> & { id: string }): DiscoveredAsset => ({
  sourceUrl: `https://firm.example/${o.id}.jpg`, previewUrl: `https://firm.example/${o.id}.jpg`, sourceType: 'WEBSITE', category: 'person',
  selected: false, recommended: false, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: 'https://firm.example/team', ...o,
} as DiscoveredAsset)

const people = [
  asset({ id: 'owner', subtype: 'owner', width: 900, height: 1200 }),
  asset({ id: 'small', subtype: 'team', width: 200, height: 260 }),
  asset({ id: 'gone', rejected: true }),
  asset({ id: 'shop', category: 'storefront', width: 1600, height: 900 }),
]
const spokenRoles = deriveVideoRoles({ layers: [], showEndCard: false, hasSpokesperson: true })
const ctx = (o: Partial<PlanContext> = {}): PlanContext => ({
  assets: people, profile: null, client: {}, roles: spokenRoles, slots: { product: 0, service: 0 }, placed: {}, showEndCard: false, selection: { products: [], services: [] }, ...o,
})
const presenter = (plan: ReturnType<typeof buildPlan>) => plan.filter((i) => i.id.startsWith('presenter.photo.'))

describe('a photo of a person is prepared for the face and person replacement tools only with the person’s permission', () => {
  it('lists each public photo of a person, best first, and applies nothing until permission is confirmed', () => {
    const items = presenter(buildPlan(ctx()))
    expect(items.map((i) => i.assetId)).toEqual(['owner', 'small'])
    for (const i of items) {
      expect(i).toMatchObject({ status: 'info', selectedByDefault: false, action: { type: 'none' }, permission: { granted: false } })
      expect(i.reason).toMatch(/has agreed to appear/)
      expect(i.reason).toMatch(/AI credits/)
    }
    expect(items[1].reason).toMatch(/small/)
  })

  it('becomes appliable to the person slot once permission for that one photo is confirmed, and is still never ticked for you', () => {
    const items = presenter(buildPlan(ctx({ reviewPermissions: { 'likeness:owner': true } })))
    const owner = items.find((i) => i.assetId === 'owner')!
    const small = items.find((i) => i.assetId === 'small')!
    expect(owner).toMatchObject({ status: 'ready', selectedByDefault: false, action: { type: 'asset', assetId: 'owner', section: 'person' }, permission: { granted: true } })
    expect(small).toMatchObject({ status: 'info', action: { type: 'none' } })
  })

  it('puts the photo where the replacement tools read the person, and takes it out again on undo', async () => {
    const owner = presenter(buildPlan(ctx({ reviewPermissions: { 'likeness:owner': true } }))).find((i) => i.assetId === 'owner')!
    const placed: Array<[string, string]> = []
    const removed: string[] = []
    const ports = { importAsset: async (id: string, section: string) => { placed.push([id, section]); return [`lib-${id}`] }, removeLibraryAsset: (id: string) => { removed.push(id) } } as unknown as PlanPorts
    const done = await applyPlanItems([owner], ports)
    expect(placed).toEqual([['owner', 'person']])
    done.undo()
    expect(removed).toEqual(['lib-owner'])
  })

  it('offers nothing when the video has no spokesperson, and never offers a rejected photo or a photo that is not of a person', () => {
    const none = buildPlan(ctx({ roles: deriveVideoRoles({ layers: [], showEndCard: false }) }))
    expect(presenter(none)).toEqual([])
    const ids = presenter(buildPlan(ctx())).map((i) => i.assetId)
    expect(ids).not.toContain('gone')
    expect(ids).not.toContain('shop')
  })

  it('says so, and offers no photo, when the website showed no people', () => {
    const items = buildPlan(ctx({ assets: [asset({ id: 'shop', category: 'storefront' })] }))
    expect(presenter(items)).toEqual([])
    expect(items.find((i) => i.id === 'script.spokesperson')!.reason).toMatch(/No public people photos were found/)
  })
})
