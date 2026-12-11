import { describe, expect, it } from 'vitest'
import { applyPlanItems, withAlternative, type PlanPorts } from '../planApply'
import type { PlanItem } from '../personalizationPlan'

const item = (o: Partial<PlanItem> & Pick<PlanItem, 'id' | 'action'>): PlanItem => ({ group: 'text', label: o.id, status: 'ready', selectedByDefault: true, reason: '', alternatives: [], ...o })

function fakes(over: Partial<PlanPorts> = {}) {
  const state = { form: { ctaHeadline: 'old', callToAction: '' } as Record<string, string>, layers: { headline: 'old layer' } as Record<string, string>, lib: [] as string[], colors: { primary: '#111111', accent: undefined as string | undefined }, endCard: false }
  const ports: PlanPorts = {
    client: state.form,
    updateClientForm: (p) => { Object.assign(state.form, p) },
    getLayerText: (l) => state.layers[l],
    setLayerText: (l, t) => { state.layers[l] = t as string },
    importAsset: async (id) => { const lib = `lib-${id}`; state.lib.push(lib); return [lib] },
    removeLibraryAsset: (id) => { state.lib = state.lib.filter((x) => x !== id) },
    brandColors: state.colors,
    setBrandColors: (p) => { Object.assign(state.colors, p) },
    showEndCard: false,
    setShowEndCard: (on) => { state.endCard = on },
    ...over,
  }
  return { state, ports }
}

describe('applyPlanItems', () => {
  it('applies each kind of change through the manual controls', async () => {
    const { state, ports } = fakes()
    const r = await applyPlanItems([
      item({ id: 'h', action: { type: 'client', patch: { ctaHeadline: 'Explore Green tea' }, layer: 'headline' } }),
      item({ id: 'p', action: { type: 'asset', assetId: 'g1', section: 'products' } }),
      item({ id: 'c', action: { type: 'brandColors', primary: '#8b272d', accent: '#dfbf87' } }),
      item({ id: 'e', action: { type: 'endCard' } }),
    ], ports)
    expect(r.applied).toEqual(['h', 'p', 'c', 'e'])
    expect(state.form.ctaHeadline).toBe('Explore Green tea')
    expect(state.layers.headline).toBe('Explore Green tea')
    expect(state.lib).toEqual(['lib-g1'])
    expect(state.colors).toEqual({ primary: '#8b272d', accent: '#dfbf87' })
    expect(state.endCard).toBe(true)
  })

  it('undo puts back the text, layer, colours and end screen, and removes the photos it added', async () => {
    const { state, ports } = fakes()
    const r = await applyPlanItems([
      item({ id: 'h', action: { type: 'client', patch: { ctaHeadline: 'New' }, layer: 'headline' } }),
      item({ id: 'p', action: { type: 'asset', assetId: 'g1', section: 'products' } }),
      item({ id: 'c', action: { type: 'brandColors', primary: '#8b272d' } }),
      item({ id: 'e', action: { type: 'endCard' } }),
    ], ports)
    r.undo()
    expect(state.form.ctaHeadline).toBe('old')
    expect(state.layers.headline).toBe('old layer')
    expect(state.lib).toEqual([])
    expect(state.colors.primary).toBe('#111111')
    expect(state.endCard).toBe(false)
    r.undo() // a second undo does nothing
    expect(state.form.ctaHeadline).toBe('old')
  })

  it('undo takes the text off a layer that had none of its own, so the suggestion stops showing', async () => {
    const { state, ports } = fakes()
    delete state.layers.headline
    const r = await applyPlanItems([item({ id: 'h', action: { type: 'client', patch: { ctaHeadline: 'New' }, layer: 'headline' } })], ports)
    expect(state.layers.headline).toBe('New')
    r.undo()
    expect(state.form.ctaHeadline).toBe('old')
    expect('headline' in state.layers && state.layers.headline !== undefined).toBe(false)
  })

  it('undo uses the capture port when there is one, so design text changed by the same item goes back too', async () => {
    const designs: Record<string, string | undefined> = { d1: undefined }
    const { state, ports } = fakes({
      setLayerText: (l, t) => { state.layers[l] = t as string; designs.d1 = t },
      captureLayerText: () => { const before = { own: state.layers.headline, d1: designs.d1 }; return () => { state.layers.headline = before.own as string; designs.d1 = before.d1 } },
    })
    const r = await applyPlanItems([item({ id: 'h', action: { type: 'client', patch: { ctaHeadline: 'New' }, layer: 'headline' } })], ports)
    expect(designs.d1).toBe('New')
    r.undo()
    expect(state.layers.headline).toBe('old layer')
    expect(designs.d1).toBeUndefined()
  })

  it('undo clears a colour the plan added that was not set before, and leaves a colour it did not touch alone', async () => {
    const { state, ports } = fakes()
    const r = await applyPlanItems([item({ id: 'c', action: { type: 'brandColors', accent: '#dfbf87' } })], ports)
    expect(state.colors).toEqual({ primary: '#111111', accent: '#dfbf87' })
    r.undo()
    expect(state.colors.accent).toBeUndefined()
    expect(state.colors.primary).toBe('#111111')
  })

  it('copy and none items change nothing and are not counted as applied', async () => {
    const { state, ports } = fakes()
    const r = await applyPlanItems([item({ id: 's', action: { type: 'copy', text: 'x' } }), item({ id: 'n', action: { type: 'none' } })], ports)
    expect(r.applied).toEqual([])
    expect(state.form.ctaHeadline).toBe('old')
  })

  it('one failing item does not stop the others, and is reported', async () => {
    const { state, ports } = fakes({ importAsset: async () => { throw new Error('download blocked') } })
    const r = await applyPlanItems([
      item({ id: 'p', action: { type: 'asset', assetId: 'g1', section: 'products' } }),
      item({ id: 'h', action: { type: 'client', patch: { ctaHeadline: 'Hi' } } }),
    ], ports)
    expect(r.failed).toEqual([{ id: 'p', message: 'download blocked' }])
    expect(r.applied).toEqual(['h'])
    expect(state.form.ctaHeadline).toBe('Hi')
  })

  it('does not change a layer text when the item is not tied to a layer', async () => {
    const { state, ports } = fakes()
    await applyPlanItems([item({ id: 'c', action: { type: 'client', patch: { callToAction: 'Order online' } } })], ports)
    expect(state.layers.headline).toBe('old layer')
  })
})

describe('withAlternative', () => {
  it('swaps the photo or the line the item would apply', () => {
    const photo = item({ id: 'p', assetId: 'a', action: { type: 'asset', assetId: 'a', section: 'products' }, alternatives: [{ label: 'detail', assetId: 'b' }] })
    expect(withAlternative(photo, photo.alternatives[0]).action).toEqual({ type: 'asset', assetId: 'b', section: 'products' })
    const line = item({ id: 'h', action: { type: 'client', patch: { ctaHeadline: 'A' }, layer: 'headline' }, alternatives: [{ label: 'B', text: 'B' }] })
    expect(withAlternative(line, line.alternatives[0]).action).toEqual({ type: 'client', patch: { ctaHeadline: 'B' }, layer: 'headline' })
  })
})

describe('applying brand fonts', () => {
  it('sets the heading and body fonts, switches the caption font when captions are on, and undoes both', async () => {
    let fonts: { heading?: string; body?: string } | undefined = { heading: 'brand:Inter' }
    let caption = 'Inter'
    const { ports } = fakes({
      brandFonts: fonts, setBrandFonts: (n) => { fonts = n },
      captionFont: { enabled: true, current: 'Inter', set: (n) => { caption = n } },
    })
    const r = await applyPlanItems([item({ id: 'brand.fonts', action: { type: 'brandFont', heading: 'brand:Oswald', body: 'brand:Lato', caption: 'Poppins' } })], ports)
    expect(r.applied).toEqual(['brand.fonts'])
    expect(fonts).toEqual({ heading: 'brand:Oswald', body: 'brand:Lato' })
    expect(caption).toBe('Poppins')
    r.undo()
    expect(fonts).toEqual({ heading: 'brand:Inter' })
    expect(caption).toBe('Inter')
  })
  it('applies the weight and style with the font, and undo restores the previous fonts whole', async () => {
    let fonts: Record<string, unknown> | undefined = { heading: 'brand:Inter', headingWeight: 400 }
    const { ports } = fakes({ brandFonts: fonts, setBrandFonts: (n) => { fonts = n } })
    const r = await applyPlanItems([item({ id: 'brand.fonts', action: { type: 'brandFont', heading: 'brand:Lato', headingWeight: 700, headingStyle: 'italic', body: 'brand:Oswald', bodyWeight: 400 } })], ports)
    expect(r.applied).toEqual(['brand.fonts'])
    expect(fonts).toEqual({ heading: 'brand:Lato', headingWeight: 700, headingStyle: 'italic', body: 'brand:Oswald', bodyWeight: 400 })
    r.undo()
    expect(fonts).toEqual({ heading: 'brand:Inter', headingWeight: 400 })
  })
  it('leaves captions alone when they are off, and reports a place that cannot change fonts', async () => {
    let caption = 'Inter'
    const off = fakes({ setBrandFonts: () => {}, captionFont: { enabled: false, current: 'Inter', set: (n) => { caption = n } } })
    await applyPlanItems([item({ id: 'f', action: { type: 'brandFont', heading: 'brand:Oswald', caption: 'Poppins' } })], off.ports)
    expect(caption).toBe('Inter')
    const none = await applyPlanItems([item({ id: 'f', action: { type: 'brandFont', heading: 'brand:Oswald' } })], fakes().ports)
    expect(none.failed).toHaveLength(1)
  })
})
