import { describe, it, expect, vi } from 'vitest'
import { IMAGE_PROMPTS, ImageClassifierError, LocalImageClassifier, suggestCategoryChanges, type ImageClassifierLoader } from '../localAI/vision/LocalImageClassifier'
import type { DiscoveredAsset } from '../types'

const asset = (id: string, category: string, extra: Partial<DiscoveredAsset> = {}): DiscoveredAsset => ({
  id, category, sourceUrl: `https://acme.example/${id}.jpg`, previewUrl: `https://acme.example/${id}.jpg`, confidence: 0.5, qualityScore: 0.5, relevanceScore: 0.5,
  recommended: false, rejected: false, assignedSection: null, autoAssigned: false, ...extra,
} as DiscoveredAsset)
const prompt = (category: string) => IMAGE_PROMPTS.find((p) => p.category === category)!.prompt
const loaderFor = (answer: (url: string) => Array<{ label: string; score: number }> | Error): ImageClassifierLoader & { load: ReturnType<typeof vi.fn> } => ({
  load: vi.fn(async () => async (url: string) => { const r = answer(url); if (r instanceof Error) throw r; return r }),
})

describe('LocalImageClassifier', () => {
  it('takes the best-scoring prompt of each photo as its kind', async () => {
    const loader = loaderFor((u) => u.includes('a.jpg')
      ? [{ label: prompt('product'), score: 0.2 }, { label: prompt('logo'), score: 0.7 }]
      : [{ label: prompt('storefront'), score: 0.9 }, { label: prompt('office'), score: 0.05 }])
    const r = await new LocalImageClassifier(loader).classify([asset('a', 'product'), asset('b', 'office')])
    expect(r.guesses).toEqual([{ assetId: 'a', category: 'logo', score: 0.7 }, { assetId: 'b', category: 'storefront', score: 0.9 }])
    expect(r.unreadable).toBe(0)
  })

  it('asks before downloading, never loads when declined, and loads once for later checks', async () => {
    const loader = loaderFor(() => [{ label: prompt('logo'), score: 0.9 }])
    const declined = new LocalImageClassifier(loader, async () => false)
    await expect(declined.classify([asset('a', 'logo')])).rejects.toMatchObject({ code: 'declined' })
    expect(loader.load).not.toHaveBeenCalled()
    const ok = new LocalImageClassifier(loader, async () => true)
    await ok.classify([asset('a', 'logo')]); await ok.classify([asset('b', 'logo')])
    expect(loader.load).toHaveBeenCalledTimes(1)
  })

  it('skips a picture it cannot read without guessing, and skips rejected photos', async () => {
    const loader = loaderFor((u) => (u.includes('bad') ? new Error('blocked by the site') : [{ label: prompt('product'), score: 0.8 }]))
    const r = await new LocalImageClassifier(loader).classify([asset('bad', 'logo'), asset('good', 'logo'), asset('gone', 'logo', { rejected: true })])
    expect(r.unreadable).toBe(1)
    expect(r.guesses.map((g) => g.assetId)).toEqual(['good'])
  })

  it('stops when cancelled', async () => {
    const ctl = new AbortController(); ctl.abort()
    await expect(new LocalImageClassifier(loaderFor(() => [])).classify([asset('a', 'logo')], { signal: ctl.signal })).rejects.toBeInstanceOf(ImageClassifierError)
  })
})

describe('suggestCategoryChanges', () => {
  const assets = [
    asset('a', 'product'), asset('b', 'product', { confidence: 0.95 }), asset('c', 'product', { assignedSection: 'logo' }),
    asset('d', 'logo'), asset('e', 'product', { rejected: true }), asset('f', 'product'),
  ]
  const g = (assetId: string, category: string, score: number) => ({ assetId, category: category as never, score })

  it('suggests a different kind only when the model is sure enough', () => {
    const s = suggestCategoryChanges(assets, [g('a', 'logo', 0.65), g('f', 'logo', 0.55)])
    expect(s).toEqual([{ assetId: 'a', from: 'product', to: 'logo', score: 0.65 }])
  })

  it('needs more certainty to overrule a label the website supported strongly', () => {
    expect(suggestCategoryChanges(assets, [g('b', 'logo', 0.7)])).toEqual([])
    expect(suggestCategoryChanges(assets, [g('b', 'logo', 0.85)])).toHaveLength(1)
  })

  it('leaves alone photos already in a video slot, rejected photos, and photos it agrees on', () => {
    expect(suggestCategoryChanges(assets, [g('c', 'logo', 0.99), g('e', 'logo', 0.99), g('d', 'logo', 0.99), g('zzz', 'logo', 0.99)])).toEqual([])
  })

  it('lists the surest first', () => {
    const s = suggestCategoryChanges(assets, [g('a', 'logo', 0.62), g('f', 'storefront', 0.9)])
    expect(s.map((x) => x.assetId)).toEqual(['f', 'a'])
  })
})
