import { describe, expect, it } from 'vitest'
import {
  createBulkGenerate, createStorageGenerationCache, estimateBulkGeneration, fillPrompt, generateForBatch, placeholdersOf, validateApproved,
  type ApprovedGeneration, type GenerationProvider, type ModelCatalogLike,
} from '../bulkGeneration'

const catalog: ModelCatalogLike = {
  find: (id, kind) => {
    if (kind === 'image' && id === 'img-model') return { id, inputs: { prompt: {}, aspect_ratio: { enum: ['16:9', '1:1'] } } }
    if (kind === 'video' && id === 'vid-model') return { id, inputs: { prompt: {}, aspect_ratio: { enum: ['16:9', '9:16'] } } }
    if (kind === 'image' && id === 'no-prompt') return { id, inputs: { image_url: {} } }
    return null
  },
}
const rowsOf = (n: number, extra: Record<string, string> = {}) => Array.from({ length: n }, (_, i) => ({ businessName: `Biz ${i + 1}`, headline: `Hello ${i + 1}`, ...extra }))
const map = { businessName: 'businessName' as const, headline: 'headline' as const }
const spend = { maxJobs: 10, maxSpendUsd: 5, authorizationId: 'auth-1' }
const hybridReq: ApprovedGeneration = { kind: 'image', model: 'img-model', prompt: 'A bright storefront, photo', target: 'productUrl', unitCostUsd: 0.2, aspectRatio: '16:9' }
const fullReq: ApprovedGeneration = { kind: 'image', model: 'img-model', prompt: 'Product photo for {businessName}: {headline}', target: 'productUrl', unitCostUsd: 0.2 }
const signal = () => new AbortController().signal

function recorder(failAt = 0) {
  const calls: string[] = []
  const provider: GenerationProvider = async (r) => {
    calls.push(r.prompt)
    if (failAt && calls.length === failAt) throw new Error('provider said no')
    return { url: `https://cdn.example.com/gen/${calls.length}.png` }
  }
  return { calls, provider }
}

describe('capability validation', () => {
  it('accepts a model that exists, takes a prompt and supports the aspect ratio', () => {
    expect(validateApproved(hybridReq, 'hybrid', catalog)).toEqual([])
    expect(validateApproved(fullReq, 'full', catalog)).toEqual([])
  })
  it('names each reason in plain words', () => {
    expect(validateApproved({ ...hybridReq, model: 'ghost' }, 'hybrid', catalog)[0]).toMatch(/not available for image generation/)
    expect(validateApproved({ ...hybridReq, model: 'no-prompt' }, 'hybrid', catalog).join(' ')).toMatch(/does not take a text prompt/)
    expect(validateApproved({ ...hybridReq, aspectRatio: '9:16' }, 'hybrid', catalog).join(' ')).toMatch(/does not support the 9:16/)
    expect(validateApproved({ ...hybridReq, target: 'backgroundUrl' }, 'hybrid', catalog).join(' ')).toMatch(/cannot fill/)
    expect(validateApproved({ ...hybridReq, prompt: '  ' }, 'hybrid', catalog).join(' ')).toMatch(/empty/)
    expect(validateApproved({ ...hybridReq, prompt: 'x'.repeat(2001) }, 'hybrid', catalog).join(' ')).toMatch(/longer than/)
    expect(validateApproved({ ...fullReq, prompt: 'for {nope}' }, 'full', catalog).join(' ')).toMatch(/Unknown prompt field/)
  })
  it('keeps the two modes honest about per-row fields', () => {
    expect(validateApproved({ ...hybridReq, prompt: 'Photo for {businessName}' }, 'hybrid', catalog).join(' ')).toMatch(/Hybrid reuses one asset/)
    expect(validateApproved({ ...fullReq, prompt: 'same prompt for everyone' }, 'full', catalog).join(' ')).toMatch(/needs a row field/)
  })
  it('video models fill the background only', () => {
    expect(validateApproved({ kind: 'video', model: 'vid-model', prompt: 'Calm shop interior', target: 'backgroundUrl', unitCostUsd: 1 }, 'hybrid', catalog)).toEqual([])
    expect(validateApproved({ kind: 'video', model: 'vid-model', prompt: 'Calm shop interior', target: 'productUrl', unitCostUsd: 1 }, 'hybrid', catalog).join(' ')).toMatch(/cannot fill/)
  })
})

describe('prompt templates', () => {
  it('fills only the named row fields', () => {
    expect(placeholdersOf('{businessName} {businessName} {offer}')).toEqual(['businessName', 'offer'])
    expect(fillPrompt('Photo for {businessName}: {headline}', rowsOf(1)[0], map)).toBe('Photo for Biz 1: Hello 1')
    expect(fillPrompt('For {offer}.', rowsOf(1)[0], map)).toBe('For .')
  })
})

describe('cost estimate and limits', () => {
  it('Hybrid is one job however many rows, Full is one per row', () => {
    const h = estimateBulkGeneration({ mode: 'hybrid', rows: rowsOf(50), fieldMap: map, approved: hybridReq, spend, catalog })
    expect(h).toMatchObject({ jobs: 1, estimatedCostUsd: 0.2, rowsNeedingAsset: 50, blockers: [] })
    const f = estimateBulkGeneration({ mode: 'full', rows: rowsOf(10), fieldMap: map, approved: fullReq, spend, catalog })
    expect(f).toMatchObject({ jobs: 10, estimatedCostUsd: 2, maxJobs: 10, maxSpendUsd: 5, blockers: [] })
  })
  it('blocks when jobs or cost exceed the authorization', () => {
    const jobs = estimateBulkGeneration({ mode: 'full', rows: rowsOf(11), fieldMap: map, approved: fullReq, spend, catalog })
    expect(jobs.blockers.join(' ')).toMatch(/exceed the approved maximum of 10/)
    const cost = estimateBulkGeneration({ mode: 'full', rows: rowsOf(10), fieldMap: map, approved: { ...fullReq, unitCostUsd: 0.6 }, spend, catalog })
    expect(cost.estimatedCostUsd).toBeCloseTo(6)
    expect(cost.blockers.join(' ')).toMatch(/exceeds the approved maximum of 5\.00/)
  })
  it('an unknown price blocks: it is never guessed', () => {
    const e = estimateBulkGeneration({ mode: 'hybrid', rows: rowsOf(3), fieldMap: map, approved: { ...hybridReq, unitCostUsd: null }, spend, catalog })
    expect(e.estimatedCostUsd).toBeNull()
    expect(e.blockers.join(' ')).toMatch(/price is unknown/)
  })
  it('identical Full prompts are one job', () => {
    const e = estimateBulkGeneration({ mode: 'full', rows: rowsOf(6).map((r) => ({ ...r, businessName: 'Same Name', headline: 'Same' })), fieldMap: map, approved: fullReq, spend, catalog })
    expect(e.jobs).toBe(1)
  })
  it('rows that bring their own asset are not generated for', () => {
    const rows = [...rowsOf(3, { productUrl: 'https://cdn.example.com/own.png' }), ...rowsOf(2)]
    const e = estimateBulkGeneration({ mode: 'full', rows, fieldMap: { ...map, productUrl: 'productUrl' }, approved: fullReq, spend, catalog })
    expect(e).toMatchObject({ rowsWithOwnAsset: 3, rowsNeedingAsset: 2, jobs: 2 })
  })
  it('reports rows that lack the text a Full prompt uses', () => {
    const rows = [{ businessName: 'A', headline: 'x' }, { businessName: 'B', headline: '' }]
    expect(estimateBulkGeneration({ mode: 'full', rows, fieldMap: map, approved: fullReq, spend, catalog }).blockers.join(' ')).toMatch(/1 row lacks text the prompt uses \(first: row 2\)/)
  })
  it('needs a spend authorization and an approved request', () => {
    expect(estimateBulkGeneration({ mode: 'hybrid', rows: rowsOf(2), fieldMap: map, approved: hybridReq, spend: null, catalog }).blockers.join(' ')).toMatch(/spend authorization/)
    expect(estimateBulkGeneration({ mode: 'hybrid', rows: rowsOf(2), fieldMap: map, approved: null, spend, catalog }).blockers.join(' ')).toMatch(/No AI request was approved/)
  })
})

describe('generateForBatch', () => {
  it('Free mode throws and never reaches a provider', async () => {
    const { calls, provider } = recorder()
    await expect(generateForBatch({ mode: 'free', rows: rowsOf(2), fieldMap: map, approved: hybridReq, spend, signal: signal() }, { catalog, provider })).rejects.toThrow(/Free Personalization mode makes no paid generation calls/)
    expect(calls).toEqual([])
  })

  it('Hybrid: one provider call, the same URL on every row, rows keep their own text', async () => {
    const { calls, provider } = recorder()
    const out = await generateForBatch({ mode: 'hybrid', rows: rowsOf(20), fieldMap: map, approved: hybridReq, spend, signal: signal() }, { catalog, provider })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(calls).toHaveLength(1)
    expect(new Set(out.rows.map((r) => r.__generated_productUrl))).toEqual(new Set(['https://cdn.example.com/gen/1.png']))
    expect(out.rows[7].businessName).toBe('Biz 8')
    expect(out.fieldMap.__generated_productUrl).toBe('productUrl')
    expect(out.usage).toMatchObject({ mode: 'hybrid', requests: 1, providerCalls: 1, reused: 0, rowsGenerated: 20, estimatedSpendUsd: 0.2, authorizationId: 'auth-1' })
  })

  it('Full: one call per distinct row prompt, filled from that row, run one at a time', async () => {
    let live = 0, peak = 0
    const prompts: string[] = []
    const provider: GenerationProvider = async (r) => { live++; peak = Math.max(peak, live); await new Promise((x) => setTimeout(x, 1)); live--; prompts.push(r.prompt); return { url: `https://cdn.example.com/g/${prompts.length}.png` } }
    const out = await generateForBatch({ mode: 'full', rows: rowsOf(4), fieldMap: map, approved: fullReq, spend, signal: signal() }, { catalog, provider })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(peak).toBe(1)
    expect(prompts).toEqual(['Product photo for Biz 1: Hello 1', 'Product photo for Biz 2: Hello 2', 'Product photo for Biz 3: Hello 3', 'Product photo for Biz 4: Hello 4'])
    expect(out.rows.map((r) => r.__generated_productUrl)).toEqual([1, 2, 3, 4].map((n) => `https://cdn.example.com/g/${n}.png`))
    expect(out.usage).toMatchObject({ providerCalls: 4, estimatedSpendUsd: 0.8 })
  })

  it('writes into the mapped column when the sheet already has one, and keeps rows that have their own asset', async () => {
    const { provider } = recorder()
    const rows = [{ businessName: 'A', headline: 'a', photo: 'https://cdn.example.com/own.png' }, { businessName: 'B', headline: 'b', photo: '' }]
    const out = await generateForBatch({ mode: 'full', rows, fieldMap: { ...map, photo: 'productUrl' }, approved: fullReq, spend, signal: signal() }, { catalog, provider })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.rows[0].photo).toBe('https://cdn.example.com/own.png')
    expect(out.rows[1].photo).toBe('https://cdn.example.com/gen/1.png')
    expect(Object.keys(out.fieldMap)).not.toContain('__generated_productUrl')
  })

  it('a blocked plan makes zero provider calls and says why, with the estimate', async () => {
    const { calls, provider } = recorder()
    const out = await generateForBatch({ mode: 'full', rows: rowsOf(11), fieldMap: map, approved: fullReq, spend, signal: signal() }, { catalog, provider })
    expect(out.ok).toBe(false)
    if (out.ok) return
    expect(out.error).toMatch(/Nothing was generated\. 11 generation requests exceed the approved maximum of 10/)
    expect(out.error).toMatch(/estimated cost \$2\.20, approved up to 10 jobs and \$5\.00/)
    expect(calls).toEqual([])
  })

  it('a provider failure stops the batch: no later call, no fallback, nothing rendered', async () => {
    const { calls, provider } = recorder(3)
    const out = await generateForBatch({ mode: 'full', rows: rowsOf(6), fieldMap: map, approved: fullReq, spend, signal: signal() }, { catalog, provider })
    expect(out.ok).toBe(false)
    if (out.ok) return
    expect(calls).toHaveLength(3)
    expect(out.error).toMatch(/stopped after 2 of 6 assets \(provider said no\)\. Nothing was rendered and nothing else was sent; about \$0\.60 was spent/)
    expect(out.usage).toMatchObject({ providerCalls: 3 })
  })

  it('refuses a provider URL that is not a public https address', async () => {
    const provider: GenerationProvider = async () => ({ url: 'http://10.0.0.5/x.png' })
    const out = await generateForBatch({ mode: 'hybrid', rows: rowsOf(2), fieldMap: map, approved: hybridReq, spend, signal: signal() }, { catalog, provider })
    expect(out.ok).toBe(false)
    if (!out.ok) expect(out.error).toMatch(/not a public https address/)
  })

  it('no provider connected: refuses, no silent fallback', async () => {
    const out = await generateForBatch({ mode: 'hybrid', rows: rowsOf(2), fieldMap: map, approved: hybridReq, spend, signal: signal() }, { catalog, provider: null })
    expect(out.ok).toBe(false)
    if (!out.ok) expect(out.error).toMatch(/No AI provider is connected/)
  })

  it('stops between calls when cancelled', async () => {
    const ctl = new AbortController()
    const calls: string[] = []
    const provider: GenerationProvider = async (r) => { calls.push(r.prompt); ctl.abort(); return { url: 'https://cdn.example.com/a.png' } }
    const out = await generateForBatch({ mode: 'full', rows: rowsOf(5), fieldMap: map, approved: fullReq, spend, signal: ctl.signal }, { catalog, provider })
    expect(out.ok).toBe(false)
    expect(calls).toHaveLength(1)
    if (!out.ok) expect(out.error).toMatch(/Cancelled\. 1 of 5/)
  })
})

describe('createBulkGenerate (the runner hook)', () => {
  const ctx = (mode: 'hybrid' | 'full', rows = rowsOf(3)) => ({ mode, rows, fieldMap: map, spend, signal: signal() })

  it('reads the approval at start time and reports usage', async () => {
    const { provider } = recorder()
    let approved: ApprovedGeneration | null = null
    const usage: unknown[] = []
    const generate = createBulkGenerate({ getApproved: () => approved, catalog, provider, onUsage: (u) => usage.push(u) })
    expect(await generate(ctx('hybrid'))).toMatchObject({ ok: false, error: expect.stringMatching(/No AI request was approved/) })
    approved = hybridReq
    expect(await generate(ctx('hybrid'))).toMatchObject({ ok: true })
    expect(usage).toHaveLength(1)
  })

  it('starting the same batch again reuses the finished assets: no second call, no second charge', async () => {
    const { calls, provider } = recorder()
    const usage: Array<{ providerCalls: number; reused: number; estimatedSpendUsd: number }> = []
    const generate = createBulkGenerate({ getApproved: () => fullReq, catalog, provider, onUsage: (u) => usage.push(u) })
    expect((await generate(ctx('full'))).ok).toBe(true)
    expect(calls).toHaveLength(3)
    expect((await generate(ctx('full'))).ok).toBe(true)
    expect(calls).toHaveLength(3)
    expect(usage[1]).toMatchObject({ providerCalls: 0, reused: 3, estimatedSpendUsd: 0 })
  })

  it('a failed run keeps what it made: the retry only pays for the rest', async () => {
    const { calls, provider } = recorder(3)
    const generate = createBulkGenerate({ getApproved: () => fullReq, catalog, provider })
    expect((await generate(ctx('full', rowsOf(4)))).ok).toBe(false)
    expect(calls).toHaveLength(3)
    expect((await generate(ctx('full', rowsOf(4)))).ok).toBe(true)
    expect(calls).toHaveLength(5)
  })
})

describe('createStorageGenerationCache', () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, raw: m } }
  it('survives a reload: a second cache over the same storage serves what the first stored', () => {
    const storage = mem()
    createStorageGenerationCache(storage).set('fp1', 'https://cdn.example.com/a.png')
    expect(createStorageGenerationCache(storage).get('fp1')).toBe('https://cdn.example.com/a.png')
    expect(createStorageGenerationCache(storage).get('other')).toBeUndefined()
  })
  it('forgets entries older than 24 hours and keeps at most 500', () => {
    const storage = mem()
    let t = 1_000
    const c = createStorageGenerationCache(storage, () => t)
    c.set('old', 'https://cdn.example.com/old.png')
    t += 25 * 60 * 60 * 1000
    expect(c.get('old')).toBeUndefined()
    for (let i = 0; i < 510; i++) c.set(`k${i}`, `https://cdn.example.com/${i}.png`)
    expect(JSON.parse(storage.raw.get('smartvideo.bulkGeneration.cache.v1')!)).toHaveLength(500)
    expect(c.get('k0')).toBeUndefined()
    expect(c.get('k509')).toBe('https://cdn.example.com/509.png')
  })
  it('never throws on unreadable or blocked storage and degrades to memory', () => {
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') } }
    const c = createStorageGenerationCache(broken)
    expect(() => c.set('a', 'https://cdn.example.com/a.png')).not.toThrow()
    expect(c.get('a')).toBe('https://cdn.example.com/a.png')
    const garbage = { getItem: () => '{not json', setItem: () => {} }
    expect(createStorageGenerationCache(garbage).get('a')).toBeUndefined()
    expect(createStorageGenerationCache(null).get('a')).toBeUndefined()
  })
  it('createBulkGenerate uses the given cache, so a restarted page does not pay again', async () => {
    const storage = mem()
    const calls: string[] = []
    const make = () => createBulkGenerate({
      getApproved: () => ({ kind: 'image', model: 'img', prompt: 'A storefront', target: 'productUrl', unitCostUsd: 0.1 }),
      catalog: { find: (id: string, kind: string) => (kind === 'image' && id === 'img' ? { id, inputs: { prompt: {} } } : null) },
      provider: async (r) => { calls.push(r.prompt); return { url: `https://cdn.example.com/g${calls.length}.png` } },
      cache: createStorageGenerationCache(storage),
    })
    const ctx = { mode: 'hybrid' as const, rows: [{ businessName: 'A' }], fieldMap: { businessName: 'businessName' as const }, spend: { maxJobs: 2, maxSpendUsd: 1 }, signal: new AbortController().signal }
    const first = await make()(ctx)
    const second = await make()(ctx) // a "reloaded page": new hook, same storage
    expect(calls).toHaveLength(1)
    expect(first.ok && second.ok && first.rows[0].__generated_productUrl === second.rows[0].__generated_productUrl).toBe(true)
    expect(second.ok && second.usage).toMatchObject({ providerCalls: 0, reused: 1, estimatedSpendUsd: 0 })
  })
})

describe('createBulkGenerate with a spend settler (the unused part of the approval goes back)', () => {
  const ctx = (mode: 'hybrid' | 'full', rows = rowsOf(3), auth = 'auth-1') => ({ mode, rows, fieldMap: map, spend: { ...spend, authorizationId: auth }, signal: signal() })
  function settler() {
    const log: string[] = []
    const closed = new Set<string>()
    let spent = 0
    return {
      log, get spent() { return spent },
      begin: (id: string) => { log.push(`begin ${id}`) },
      charge: (id: string, usd: number) => { spent += usd; log.push(`charge ${id} ${usd}`) },
      isClosed: (id: string) => closed.has(id),
      finish: async (id: string) => { closed.add(id); log.push(`finish ${id}`) },
    }
  }

  it('charges BEFORE each provider call (so a failed submit or a reload mid-request still counts) and closes after the paid step', async () => {
    const s = settler()
    const order: string[] = []
    const provider: GenerationProvider = async () => { order.push(`call (charged so far ${s.spent})`); return { url: 'https://cdn.example.com/gen/1.png' } }
    const generate = createBulkGenerate({ getApproved: () => hybridReq, catalog, provider, settle: s })
    expect((await generate(ctx('hybrid'))).ok).toBe(true)
    expect(order).toEqual(['call (charged so far 0.2)'])
    expect(s.log).toEqual(['begin auth-1', 'charge auth-1 0.2', 'finish auth-1'])
  })

  it('a provider failure is a charge and still closes and settles', async () => {
    const s = settler()
    const { provider } = recorder(1)
    const generate = createBulkGenerate({ getApproved: () => fullReq, catalog, provider, settle: s })
    expect((await generate(ctx('full'))).ok).toBe(false)
    expect(s.spent).toBeCloseTo(0.2)
    expect(s.log.at(-1)).toBe('finish auth-1')
  })

  it('one approval covers one paid batch: a second paid run on the same authorization is refused before any call or charge', async () => {
    const s = settler()
    const { calls, provider } = recorder()
    const generate = createBulkGenerate({ getApproved: () => fullReq, catalog, provider, settle: s })
    expect((await generate(ctx('full'))).ok).toBe(true)
    const before = calls.length
    const again = await generate(ctx('full', rowsOf(3, { x: '1' })))
    expect(again).toMatchObject({ ok: false, error: expect.stringMatching(/already used for a batch/) })
    expect(calls).toHaveLength(before)
    // a NEW approval (new authorization id) is a new paid batch
    expect((await generate(ctx('full', rowsOf(3), 'auth-2'))).ok).toBe(true)
  })

  it('a run that sent nothing (blocked: no approved request) is closed too with nothing charged: the batch id is used up, so the whole reservation goes back', async () => {
    const s = settler()
    const { calls, provider } = recorder()
    const generate = createBulkGenerate({ getApproved: () => null, catalog, provider, settle: s })
    expect((await generate(ctx('hybrid'))).ok).toBe(false)
    expect(calls).toHaveLength(0)
    expect(s.spent).toBe(0)
    expect(s.log).toEqual(['begin auth-1', 'finish auth-1'])
    expect(s.isClosed('auth-1')).toBe(true)
  })

  it('finished from the cache: nothing is charged and the approval is closed (the whole reservation can go back)', async () => {
    const s = settler()
    const { provider } = recorder()
    const cache = new Map<string, string>()
    await createBulkGenerate({ getApproved: () => hybridReq, catalog, provider, cache })(ctx('hybrid'))
    const generate = createBulkGenerate({ getApproved: () => hybridReq, catalog, provider, cache, settle: s })
    expect((await generate(ctx('hybrid'))).ok).toBe(true)
    expect(s.spent).toBe(0)
    expect(s.log).toEqual(['begin auth-1', 'finish auth-1'])
  })

  it('is inert without a settler or without an authorization id (Free mode never reaches it)', async () => {
    const s = settler()
    const { provider } = recorder()
    const generate = createBulkGenerate({ getApproved: () => hybridReq, catalog, provider, settle: s })
    const noId = { mode: 'hybrid' as const, rows: rowsOf(3), fieldMap: map, spend: { maxJobs: 10, maxSpendUsd: 5 }, signal: signal() }
    expect((await generate(noId)).ok).toBe(true)
    expect(s.log).toEqual([])
    await expect(createBulkGenerate({ getApproved: () => null, catalog, provider, settle: s })({ ...noId, mode: 'free' as never })).rejects.toThrow(/Free Personalization mode/)
  })
})
