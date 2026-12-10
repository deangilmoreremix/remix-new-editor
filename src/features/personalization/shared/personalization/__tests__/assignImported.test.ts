import { describe, expect, it } from 'vitest'
import { assignImportedAssets } from '../assignImported'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../preview/presets'

const asset = (id: string, role = 'product_reference', url = `https://x/${id}.png`, src = `d-${id}`) => ({ id, role, name: id, url, isPrimary: false, createdAt: '', sourceDiscoveredAssetId: src }) as never
const settings = (patch: object = {}) => { const b = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase'); return { ...b, layers: b.layers.map((l) => (l.kind === 'productImage' ? { ...l, imageUrl: undefined, ...patch } : l)) } }
const product = (s: ReturnType<typeof settings>) => s.layers.find((l) => l.kind === 'productImage')!

describe('assigning imported pictures to the video ("Use N assets")', () => {
  it('puts the highest-quality new product picture on an empty product layer and makes it visible', () => {
    const r = assignImportedAssets(settings({ visible: false }), [asset('a'), asset('b'), asset('c')], { 'd-b': 90, 'd-a': 20, 'd-c': 50 })
    expect(product(r.settings).imageUrl).toBe('https://x/b.png'); expect(product(r.settings).visible).toBe(true)
    expect(r.assigned).toEqual([expect.objectContaining({ assetId: 'b', kind: 'productImage' })])
  })
  it('never replaces a picture the customer already chose, a locked layer or a hand-placed one', () => {
    const s1 = settings({ imageUrl: 'https://mine/pick.png' }), s2 = settings({ locked: true }), s3 = settings({ placementSource: 'manual' })
    for (const s of [s1, s2, s3]) { const r = assignImportedAssets(s, [asset('a')]); expect(r.settings).toBe(s); expect(r.assigned).toEqual([]) }
  })
  it('does nothing without a product picture in the import or without a product layer', () => {
    const s = settings()
    expect(assignImportedAssets(s, [asset('l', 'logo')]).assigned).toEqual([])
    expect(assignImportedAssets(s, [asset('e', 'product_reference', '')]).assigned).toEqual([])
    expect(assignImportedAssets({ ...s, layers: s.layers.filter((l) => l.kind !== 'productImage') }, [asset('a')]).assigned).toEqual([])
  })
  it('prefers the uploaded copy of a picture', () => {
    const a = { ...asset('a'), uploadedUrl: 'https://cdn/a.png' } as never
    expect(product(assignImportedAssets(settings(), [a]).settings).imageUrl).toBe('https://cdn/a.png')
  })
})
