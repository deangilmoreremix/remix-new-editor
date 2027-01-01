import { describe, it, expect, vi } from 'vitest'
import type { PreviewInputProps } from '../preview/types'
import {
  inferFieldMap, readCell, neutralizeFormula, isSafeMediaUrl, resolveRow, buildFactoryProjects, applyRowToMaster, fingerprint,
  planGeneration, createGenerationLedger, type FieldMap,
} from '../bulkVideoFactory'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../preview/presets'

const master = {
  videoUrl: 'https://cdn.example.com/master.mp4', posterUrl: null, isImageSource: false,
  settings: { brandColors: { primary: '#111111', accent: '#222222', text: '#ffffff', backgroundDim: 0.2 }, aspectRatio: '9:16' },
  brand: { businessName: 'Master', headline: 'Hello', offer: '', cta: 'Call us', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
  audioUrl: null,
} as unknown as PreviewInputProps
const map: FieldMap = inferFieldMap(['Business Name', 'Headline', 'Logo', 'Brand Color', 'Offer', 'Notes'])

describe('field mapping', () => {
  it('infers targets, uses each once, leaves unknown columns unused', () => {
    expect(map).toEqual({ 'Business Name': 'businessName', Headline: 'headline', Logo: 'logoUrl', 'Brand Color': 'primaryColor', Offer: 'offer', Notes: null })
    expect(inferFieldMap(['Logo', 'Logo URL'])['Logo URL']).toBeNull()
  })
  it('reads upstream =IMAGE("url") cells and neutralises other formulas', () => {
    expect(readCell('=IMAGE("https://a.example/x.png")')).toBe('https://a.example/x.png')
    expect(neutralizeFormula('=HYPERLINK("http://evil")')).toBe(`'=HYPERLINK("http://evil")`)
    expect(neutralizeFormula('+1 555')).toBe(`'+1 555`)
    expect(neutralizeFormula('Acme')).toBe('Acme')
  })
  it('only accepts public https media URLs', () => {
    for (const bad of ['http://a.com/x.png', 'javascript:alert(1)', 'data:image/png;base64,AA', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://169.254.169.254/x', 'https://192.168.1.2/x', 'https://u:p@a.com/x', 'https://[::1]/x', 'https://db.internal/x']) expect(isSafeMediaUrl(bad), bad).toBe(false)
    expect(isSafeMediaUrl('https://cdn.example.com/logo.png')).toBe(true)
  })
  it('validates rows without inventing values', () => {
    const r = resolveRow({ 'Business Name': 'Acme', 'Brand Color': 'blue', Logo: 'http://x/y.png' }, map)
    expect(r.values).toEqual({ businessName: 'Acme' })
    expect(r.issues.map((i) => i.target).sort()).toEqual(['logoUrl', 'primaryColor'])
    expect(resolveRow({ Headline: 'x' }, map).issues[0].message).toMatch(/business name/i)
  })
})

describe('buildFactoryProjects', () => {
  const rows = [
    { 'Business Name': 'Acme Dental', Headline: 'Smile!', Logo: '=IMAGE("https://cdn.example.com/acme.png")', 'Brand Color': '#2B5CD3' },
    { 'Business Name': 'Bolt Gym', Headline: 'Train', 'Brand Color': '#FF0000' },
    { 'Business Name': 'Acme Dental', Headline: 'Smile!', Logo: '=IMAGE("https://cdn.example.com/acme.png")', 'Brand Color': '#2B5CD3' },
    { Headline: 'no name' },
  ]
  const out = buildFactoryProjects('master1', master, rows, map)
  it('makes one distinct project per valid row, flags duplicates and invalid rows, counts them apart', () => {
    expect(out.counts).toEqual({ rows: 4, ready: 2, invalid: 1, duplicates: 1 })
    expect(out.projects[2].duplicateOf).toBe(out.projects[0].id)
    expect(new Set(out.projects.map((p) => p.id)).size).toBe(4)
  })
  it('personalizes names, logos, colors and headlines on a copy and never mutates the master', () => {
    const a = out.projects[0].inputProps
    expect(a.brand).toMatchObject({ businessName: 'Acme Dental', headline: 'Smile!', logoUrl: 'https://cdn.example.com/acme.png', cta: 'Call us' })
    expect(a.settings.brandColors.primary).toBe('#2B5CD3')
    expect(out.projects[1].inputProps.brand.logoUrl).toBeNull()
    expect(master.brand.businessName).toBe('Master')
    expect(master.settings.brandColors.primary).toBe('#111111')
  })
  it('gives the same id on a rerun so a retry or refresh never duplicates', () => {
    expect(buildFactoryProjects('master1', master, rows, map).projects.map((p) => p.id)).toEqual(out.projects.map((p) => p.id))
    expect(buildFactoryProjects('master2', master, rows, map).projects[0].id).not.toBe(out.projects[0].id)
  })
  it('keeps the master video and audio unless the row supplies them', () => {
    expect(applyRowToMaster(master, {}).videoUrl).toBe(master.videoUrl)
    expect(applyRowToMaster(master, { backgroundUrl: 'https://cdn.example.com/b.mp4' }).videoUrl).toBe('https://cdn.example.com/b.mp4')
  })
  it('fingerprint ignores key order', () => expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 })))
})

describe('generation modes', () => {
  const shared = { kind: 'video' as const, model: 'm', prompt: 'a dentist office' }
  const ok = { approved: true, maxJobs: 5, maxSpendUsd: 10 }
  it('free: zero requests, zero cost, and the ledger refuses any provider call', async () => {
    const plan = planGeneration('free', 100, null, null)
    expect(plan).toMatchObject({ uniqueRequests: 0, estimatedCostUsd: 0, blockers: [] })
    const provider = vi.fn()
    await expect(createGenerationLedger(plan, provider, ok).run({ ...shared, fingerprint: 'x' })).rejects.toThrow(/no paid generation/i)
    expect(provider).not.toHaveBeenCalled()
  })
  it('hybrid: 100 rows share ONE request, called once even when run 100 times at once', async () => {
    const plan = planGeneration('hybrid', 100, shared, null, { unitCostUsd: 1, approval: ok })
    expect(plan.uniqueRequests).toBe(1); expect(plan.estimatedCostUsd).toBe(1); expect(plan.blockers).toEqual([])
    const provider = vi.fn(async () => ({ url: 'https://cdn/gen.mp4', costUsd: 1 }))
    const ledger = createGenerationLedger(plan, provider, ok)
    const outs = await Promise.all(Array.from({ length: 100 }, () => ledger.run(plan.requests[0])))
    expect(provider).toHaveBeenCalledTimes(1)
    expect(new Set(outs.map((o) => o.url)).size).toBe(1)
    expect(ledger.stats()).toEqual({ providerCalls: 1, reused: 99, spentUsd: 1 })
  })
  it('full: one per row, blocked without approval, over limits, or with an unknown price', () => {
    const per = (i: number) => ({ ...shared, prompt: `office ${i}` })
    expect(planGeneration('full', 3, null, per, { unitCostUsd: 2, approval: ok }).uniqueRequests).toBe(3)
    expect(planGeneration('full', 3, null, per, { unitCostUsd: 2 }).blockers[0]).toMatch(/approval/i)
    expect(planGeneration('full', 10, null, per, { unitCostUsd: 2, approval: ok }).blockers.join()).toMatch(/exceed the approved maximum of 5/)
    expect(planGeneration('full', 5, null, per, { unitCostUsd: 3, approval: ok }).blockers.join()).toMatch(/cost 15\.00 exceeds/)
    expect(planGeneration('full', 2, null, per, { approval: ok }).blockers.join()).toMatch(/price is unknown/)
  })
  it('refuses unapproved plans, requests outside the plan, and stops at the job limit', async () => {
    const per = (i: number) => ({ ...shared, prompt: `p${i}` })
    const blocked = planGeneration('full', 2, null, per, { unitCostUsd: 1 })
    await expect(createGenerationLedger(blocked, async () => ({ url: 'u' }), ok).run(blocked.requests[0])).rejects.toThrow(/not approved/)
    const small = { approved: true, maxJobs: 1, maxSpendUsd: 100 }
    const plan = planGeneration('full', 1, null, per, { unitCostUsd: 1, approval: small })
    const ledger = createGenerationLedger(plan, async () => ({ url: 'u', costUsd: 1 }), small)
    await expect(ledger.run({ ...shared, prompt: 'other', fingerprint: 'zzz' })).rejects.toThrow(/not part of the approved plan/)
  })
  it('does not re-send a failed call', async () => {
    const plan = planGeneration('hybrid', 2, shared, null, { unitCostUsd: 1, approval: ok })
    const provider = vi.fn(async () => { throw new Error('timeout') })
    const ledger = createGenerationLedger(plan, provider, ok)
    await expect(ledger.run(plan.requests[0])).rejects.toThrow('timeout')
    await expect(ledger.run(plan.requests[0])).rejects.toThrow('timeout')
    expect(provider).toHaveBeenCalledTimes(1)
  })
})

describe('applyRowToMaster with a master whose layers already carry text', () => {
  it("replaces the master's words on the layers, not only the brand fallback", () => {
    const base = applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: '16:9' }), 'product-showcase', { productUrl: 'https://cdn.example.com/master.jpg', offer: 'Master offer' })
    // as the preview does once a person has written their words on the layers
    const settings = { ...base, layers: base.layers.map((l) => (l.kind === 'headline' ? { ...l, text: 'Master headline' } : l)) }
    const master = { videoUrl: 'https://cdn.example.com/m.mp4', posterUrl: null, isImageSource: false, settings, brand: { businessName: 'Master Co', headline: 'Master headline', offer: 'Master offer', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }, audioUrl: null } as Parameters<typeof applyRowToMaster>[0]
    const out = applyRowToMaster(master, { headline: 'Row headline', offer: 'Row offer', productUrl: 'https://cdn.example.com/row.jpg' })
    const text = (kind: string) => out.settings.layers.find((l) => l.kind === kind)?.text
    expect(text('headline')).toBe('Row headline')
    expect(text('offer')).toBe('Row offer')
    expect(out.settings.layers.find((l) => l.kind === 'productImage')?.imageUrl).toBe('https://cdn.example.com/row.jpg')
    // the master itself is untouched
    expect(master.settings.layers.find((l) => l.kind === 'headline')?.text).toBe('Master headline')
  })
})

describe('applyRowToMaster keeps long text in its column beside the product tile', () => {
  const showcase = applyLayoutPreset(createDefaultPreviewSettings({ aspectRatio: '16:9', durationInFrames: 150 }), 'product-showcase')
  const withTile = { videoUrl: 'https://cdn.example.com/m.mp4', posterUrl: null, isImageSource: false, settings: showcase, brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }, audioUrl: null } as unknown as PreviewInputProps
  it('stamps a column on the headline and offer when a product tile is present', () => {
    const out = applyRowToMaster(withTile, { headline: 'A very long headline '.repeat(6), offer: 'Two for one every Tuesday through the end of the month, no code needed' })
    const col = (kind: string) => out.settings.layers.find((l) => l.kind === kind)?.column
    expect(col('headline')).toBeTruthy()
    expect(col('offer')).toBeTruthy()
    expect(col('headline')!.right).toBeLessThan(0.6)
    expect(withTile.settings.layers.some((l) => l.column)).toBe(false) // the master is never mutated
  })
  it('leaves a master without a product tile exactly as it was (wide layout)', () => {
    const noTile = { ...withTile, settings: { ...showcase, layers: showcase.layers.filter((l) => l.kind !== 'productImage') } } as PreviewInputProps
    expect(applyRowToMaster(noTile, { headline: 'x'.repeat(100) }).settings.layers.some((l) => l.column)).toBe(false)
  })
})
