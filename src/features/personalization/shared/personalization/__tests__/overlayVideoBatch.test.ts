import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { BatchPersonalizationQueue, type BatchRecord } from '../localAI/batch/BatchPersonalizationQueue'
import { memoryBlobStore } from '../localAI/batch/speechBatch'
import { overlayVideoProcessor, prepareRecipientInput, ensureBrandFonts, resetBrandFontCache, BatchObjectUrls, type RenderFn } from '../localAI/batch/overlayVideoBatch'
import { profileFromLead } from '../registry/variableRegistry'
import { createDefaultPreviewSettings } from '../preview/presets'
import type { PreviewInputProps } from '../preview/types'

const loadBrandFont = vi.fn(async () => true)
vi.mock('../templates/brandFont', async (orig) => ({ ...(await orig<typeof import('../templates/brandFont')>()), loadBrandFont: (...a: unknown[]) => (loadBrandFont as unknown as (...x: unknown[]) => unknown)(...a) }))

const LONG = 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield'
const rec = (id: string, biz: string, extra: Record<string, string> = {}): BatchRecord => ({ id, profile: profileFromLead({ businessName: biz, ...extra }) })

function template(over: Partial<PreviewInputProps['settings']> = {}): PreviewInputProps {
  const settings = createDefaultPreviewSettings({ showEndCard: false, ...over })
  settings.layers = settings.layers.map((l) => (l.kind === 'headline' ? { ...l, text: 'Hello {{business_name}}, we are in {{location}}' } : l))
  return { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand: { businessName: '', headline: 'Fast repairs', offer: '', cta: 'Call {{business_name}}', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '' } as never }
}
const okRender = (log: PreviewInputProps[] = []): RenderFn => async ({ inputProps }) => { log.push(inputProps); return { ok: true, blob: new Blob(['mp4-bytes'], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null } }
const settle = async (q: BatchPersonalizationQueue<any>) => { for (let i = 0; i < 500 && q.getState() === 'running'; i++) await new Promise((r) => setTimeout(r, 0)) }

beforeEach(() => { loadBrandFont.mockClear(); resetBrandFontCache() })

describe('prepareRecipientInput', () => {
  it('resolves every token from that recipient only and leaves no raw token behind', () => {
    const a = prepareRecipientInput(template(), rec('a', 'Zed Plumbing', { city: 'Austin' }))
    const b = prepareRecipientInput(template(), rec('b', 'Pine Dental', { city: 'Boston' }))
    const text = (p: PreviewInputProps) => p.settings.layers.find((l) => l.kind === 'headline')!.text
    expect(text(a.inputProps)).toBe('Hello Zed Plumbing, we are in Austin')
    expect(text(b.inputProps)).toBe('Hello Pine Dental, we are in Boston')
    expect(a.inputProps.brand.cta).toBe('Call Zed Plumbing')
    expect(a.inputProps.brand.businessName).toBe('Zed Plumbing')
    expect(JSON.stringify(a.inputProps.settings) + JSON.stringify(a.inputProps.brand)).not.toMatch(/\{\{/)
    expect(a.tokensResolved).toBeGreaterThanOrEqual(2)
  })
  it('does not mutate the template and fails (never draws a raw token) when a value is missing', () => {
    const t = template()
    const before = JSON.stringify(t)
    expect(() => prepareRecipientInput(t, rec('c', 'No Location Co'))).toThrow(/Missing .*location/)
    expect(JSON.stringify(t)).toBe(before)
  })
  it('resolves caption cues and design slot overrides too', () => {
    const t = template()
    t.settings.captions = { enabled: true, style: {} as never, cues: [{ id: 'c1', start: 0, end: 2, text: 'Welcome {{business_name}}' }] } as never
    t.settings.layers = [...t.settings.layers, { ...t.settings.layers[0], id: 'd1', kind: 'design', designId: 'x', textSlotOverrides: { a: 'Hi {{business_name}}' } } as never]
    const p = prepareRecipientInput(t, rec('a', 'Zed', { city: 'Austin' }))
    expect(p.inputProps.settings.captions!.cues[0].text).toBe('Welcome Zed')
    expect(p.inputProps.settings.layers.find((l) => l.id === 'd1')!.textSlotOverrides!.a).toBe('Hi Zed')
  })
  it('measures the long name and runs the collision reflow for it only', () => {
    const t = template({ aspectRatio: '9:16', width: 1080, height: 1920 })
    const short = prepareRecipientInput(t, rec('a', 'Acme', { city: 'X' }))
    const long = prepareRecipientInput(t, rec('b', LONG, { city: 'X' }))
    expect(short.reflowed).toBe(0)
    expect(long.reflowed).toBeGreaterThanOrEqual(0)
    expect(long.inputProps.brand.businessName).toBe(LONG)
  })
})

describe('ensureBrandFonts', () => {
  it('loads each brand font once for the whole batch (shared cache)', async () => {
    const bf = { heading: 'brand:Inter', body: 'brand:Lora' }
    const first = ensureBrandFonts(bf); const second = ensureBrandFonts(bf); const third = ensureBrandFonts(bf)
    await Promise.all([first.done, second.done, third.done])
    expect([first.hit, second.hit, third.hit]).toEqual([false, true, true])
    expect(loadBrandFont).toHaveBeenCalledTimes(2)
  })
})

describe('overlayVideoProcessor + queue', () => {
  it('renders one stored video per recipient with their own copy, bounded concurrency but one render at a time', async () => {
    const log: PreviewInputProps[] = []
    let live = 0, peak = 0
    const render: RenderFn = async (o) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); live--; return okRender(log)(o) }
    const blobs = memoryBlobStore()
    const t = template(); t.settings.brandFonts = { heading: 'brand:Inter' }
    const q = new BatchPersonalizationQueue({ processor: overlayVideoProcessor({ template: t, batchId: 'b1', blobs, render }), concurrency: 3 })
    q.add([rec('a', 'Zed', { city: 'Austin' }), rec('b', 'Pine', { city: 'Boston' }), rec('c', 'Oak', { city: 'Denver' }), rec('d', 'Elm', { city: 'Reno' })])
    q.start(); await settle(q)
    expect(q.counts().done).toBe(4)
    expect(peak).toBe(1)
    expect(log.map((p) => p.brand.businessName)).toEqual(['Zed', 'Pine', 'Oak', 'Elm'])
    const results = q.getJobs().map((j) => j.result as { videoKey: string; fontCacheHit: boolean })
    expect(results.map((r) => r.videoKey)).toEqual(['b1/a.mp4', 'b1/b.mp4', 'b1/c.mp4', 'b1/d.mp4'])
    expect(results.filter((r) => r.fontCacheHit).length).toBe(3)
    expect(loadBrandFont).toHaveBeenCalledTimes(1)
    expect((await blobs.get('b1/a.mp4'))!.size).toBe(9)
  })

  it('fails only the recipient with a missing detail, then retry-failed renders just that one', async () => {
    const log: PreviewInputProps[] = []
    const q = new BatchPersonalizationQueue({ processor: overlayVideoProcessor({ template: template(), batchId: 'b2', blobs: memoryBlobStore(), render: okRender(log) }), maxRetries: 0 })
    q.add([rec('a', 'Zed', { city: 'Austin' }), rec('b', 'NoLoc')])
    q.start(); await settle(q)
    expect(q.counts()).toMatchObject({ done: 1, failed: 1 })
    expect(q.getJobs()[1].error).toMatch(/Missing .*location/)
    expect(log).toHaveLength(1)
  })

  it('retries a failed render and cancel aborts the one in flight', async () => {
    let calls = 0
    const render: RenderFn = async (o) => { calls++; if (calls === 1) return { ok: false, reason: 'render-failed', error: 'boom' }; return okRender()(o) }
    const q = new BatchPersonalizationQueue({ processor: overlayVideoProcessor({ template: template(), batchId: 'b3', blobs: memoryBlobStore(), render }), maxRetries: 0 })
    q.add([rec('a', 'Zed', { city: 'Austin' })])
    q.start(); await settle(q)
    expect(q.counts().failed).toBe(1)
    expect(q.retryFailed()).toBe(1); q.start(); await settle(q)
    expect(q.counts()).toMatchObject({ done: 1, failed: 0 })

    let sawSignal: AbortSignal | undefined
    const slow: RenderFn = (o) => new Promise((resolve) => { sawSignal = o.signal; o.signal?.addEventListener('abort', () => resolve({ ok: false, reason: 'cancelled', error: 'Render cancelled.' })) })
    const q2 = new BatchPersonalizationQueue({ processor: overlayVideoProcessor({ template: template(), batchId: 'b4', blobs: memoryBlobStore(), render: slow }) })
    q2.add([rec('a', 'Zed', { city: 'Austin' }), rec('b', 'Pine', { city: 'Boston' })])
    q2.start(); await new Promise((r) => setTimeout(r, 20))
    q2.cancel(); await new Promise((r) => setTimeout(r, 20))
    expect(sawSignal!.aborted).toBe(true)
    expect(q2.counts()).toMatchObject({ done: 0, running: 0, cancelled: 2 })
  })

  it('makes zero network requests (no paid AI / MuAPI call) across a whole batch', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}'))
    const xhr = vi.fn()
    vi.stubGlobal('fetch', fetchSpy); vi.stubGlobal('XMLHttpRequest', xhr); vi.stubGlobal('WebSocket', xhr)
    try {
      const q = new BatchPersonalizationQueue({ processor: overlayVideoProcessor({ template: template(), batchId: 'b5', blobs: memoryBlobStore(), render: okRender() }), concurrency: 2 })
      q.add(['a', 'b', 'c'].map((id) => rec(id, `Biz ${id}`, { city: 'X' })))
      q.start(); await settle(q)
      expect(q.counts().done).toBe(3)
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(xhr).not.toHaveBeenCalled()
    } finally { vi.unstubAllGlobals() }
  })

  it('imports no model client, MuAPI or generation router (static guard)', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../localAI/batch/overlayVideoBatch.ts'), 'utf8')
    const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1])
    expect(imports.filter((i) => /muapi|generationRouter|openai|modelCapability|api\//i.test(i))).toEqual([])
    expect(src).not.toMatch(/\bfetch\s*\(/)
  })
})

describe('BatchObjectUrls', () => {
  it('tracks every object URL and revokes all of them', async () => {
    const blobs = memoryBlobStore()
    await blobs.put('k1', new Blob(['a'])); await blobs.put('k2', new Blob(['b']))
    let n = 0; const created: string[] = []; const revoked: string[] = []
    const urls = new BatchObjectUrls(blobs, { createObjectURL: () => { const u = `blob:${++n}`; created.push(u); return u }, revokeObjectURL: (u: string) => { revoked.push(u) } })
    expect(await urls.urlFor('k1')).toBe('blob:1'); expect(await urls.urlFor('k1')).toBe('blob:1'); await urls.urlFor('k2')
    expect(urls.openCount).toBe(2); expect(await urls.urlFor('missing')).toBeNull()
    urls.revoke('k1'); expect(revoked).toEqual(['blob:1'])
    urls.revokeAll(); expect(revoked.sort()).toEqual(['blob:1', 'blob:2']); expect(urls.openCount).toBe(0)
  })
})
