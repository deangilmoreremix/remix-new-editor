import { describe, expect, it } from 'vitest'
import type { HistoryKV } from '../exportHistory'
import { createProject, makeTextLayer } from '../../model'
import { manifestCsv } from '../bulk'
import { capRows, clearJob, customJobId, customTemplateState, jobProgress, loadJob, saveJob, sanitizeJob, type BulkJob } from '../bulkJobs'

// A store that keeps what it is given as it is (the real one, IndexedDB, keeps files natively; the test environment's structuredClone cannot copy its Blob).
const memoryHistoryKV = (): HistoryKV => { const m = new Map<string, unknown>(); return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v) }, durable: false } }

const job = (over: Partial<BulkJob> = {}): BulkJob => ({
  v: 1, id: 'j1', templateId: 'website-spotlight', width: 1280, height: 720, base: { brandFont: 'Inter' },
  text: 'name,business\nPriya,Nair Dental\nSam,Lee Bakery\nAna,Harbor Fitness', mapping: { name: 'name', business: 'business' },
  wording: { headline: 'A video for {{firstName}}', subtitle: '' }, overrides: { 'row-3': { business: 'Lee & Sons' } }, removed: ['row-4'], format: 'image/png',
  rows: { 'row-2': { status: 'done', blob: new Blob(['abc'], { type: 'image/png' }), width: 1280, height: 720, note: '' }, 'row-3': { status: 'failed', error: 'A picture could not be loaded.' } },
  createdAt: 1, updatedAt: 2, ...over,
})

describe('bulk job storage', () => {
  it('keeps the list, edits, wording and finished pictures across a reload', async () => {
    const kv = memoryHistoryKV()
    expect(await saveJob(job(), kv)).toBe(true)
    const back = await loadJob(kv)
    expect(back?.text).toContain('Nair Dental')
    expect(back?.overrides['row-3'].business).toBe('Lee & Sons')
    expect(back?.removed).toEqual(['row-4'])
    expect(back?.wording.headline).toBe('A video for {{firstName}}')
    expect(back?.rows['row-2'].status).toBe('done')
    expect(back?.rows['row-2'].blob?.size).toBe(3)
    expect(back?.rows['row-3']).toEqual({ status: 'failed', error: 'A picture could not be loaded.' })
    expect(jobProgress(back!, 3)).toEqual({ done: 1, failed: 1, left: 1 })      // one row was never reached: Resume makes it
  })
  it('replaces the previous batch and can be cleared', async () => {
    const kv = memoryHistoryKV()
    await saveJob(job({ id: 'a' }), kv); await saveJob(job({ id: 'b' }), kv)
    expect((await loadJob(kv))?.id).toBe('b')
    await clearJob(kv)
    expect(await loadJob(kv)).toBeNull()
  })
  it('drops damaged parts instead of guessing', () => {
    expect(sanitizeJob(null)).toBeNull()
    expect(sanitizeJob({ v: 2, id: 'x', templateId: 't', text: 'a' })).toBeNull()
    expect(sanitizeJob({ ...job(), text: '' })).toBeNull()
    const s = sanitizeJob({ ...job(), format: 'image/gif', rows: { 'row-2': { status: 'done', blob: 'not a blob' }, 'row-3': { status: 'weird' }, 'row-4': { status: 'failed' } } })!
    expect(s.format).toBe('image/png')
    expect(Object.keys(s.rows)).toEqual(['row-4'])
    expect(s.rows['row-4'].error).toBe('Could not be made.')
  })
  it('keeps pictures only up to the size cap, in row order', () => {
    const b = (n: number) => new Blob([new Uint8Array(n)])
    const rows = capRows({ a: { status: 'done', blob: b(60) }, b: { status: 'done', blob: b(60) }, c: { status: 'failed', error: 'x' }, d: { status: 'done', blob: b(30) } }, 100)
    expect(Object.keys(rows)).toEqual(['a', 'c', 'd'])
  })
})

describe('bulk batch from your own template', () => {
  const tpl = () => ({ ...createProject(1280, 720), template: { category: 'My templates', tags: [] } })
  const customJob = (over: Partial<BulkJob> = {}) => job({ templateId: customJobId('Promo'), custom: { name: 'Promo', project: tpl(), fonts: { Brand: 'data:font/woff2;base64,AAAA' } }, ...over })

  it('stores its own copy of the template and brings it back after a reload', async () => {
    const kv = memoryHistoryKV()
    await saveJob(customJob(), kv)
    const back = await loadJob(kv)
    expect(back?.templateId).toBe('custom:Promo')
    expect(back?.custom?.name).toBe('Promo')
    expect(back?.custom?.project.width).toBe(1280)
    expect(back?.custom?.fonts).toEqual({ Brand: 'data:font/woff2;base64,AAAA' })
  })
  it('keeps the stored copy when the saved template is later edited or deleted', () => {
    const copy = tpl()
    const edited = { ...copy, width: 640 }
    expect(customTemplateState(copy, structuredClone(copy))).toBe('same')
    expect(customTemplateState(copy, edited)).toBe('changed')
    expect(customTemplateState(copy, null)).toBe('deleted')
    // the batch itself never reads the saved template: its copy is what Resume draws with
    expect(sanitizeJob(customJob())?.custom?.project).toEqual(copy)
  })
  it('reports a damaged copy as unusable (custom: null) instead of crashing or guessing', () => {
    expect(sanitizeJob(customJob({ custom: { name: 'Promo', project: { nonsense: true } as never } }))?.custom).toBeNull()
    expect(sanitizeJob({ ...customJob(), custom: undefined })?.custom).toBeNull()
  })
  it('does not add a copy to a built-in layout batch', () => {
    expect(sanitizeJob(job())).not.toHaveProperty('custom')
  })
  it('names the template in the manifest', () => {
    const csv = manifestCsv([{ line: 2, name: 'Priya', business: 'Nair', file: '001-nair.png', status: 'done', note: '', template: 'Your template: Promo' }])
    expect(csv.split('\r\n')[0].endsWith(',template')).toBe(true)
    expect(csv.split('\r\n')[1].endsWith(',Your template: Promo')).toBe(true)
  })

  it('rejects a stored template copy that lost a layer when sanitised, instead of resuming without it', () => {
    const base = createProject(1280, 720)
    const withText = { ...base, layers: [makeTextLayer(base, 'headline', 'Hello')], template: { category: 'My templates', tags: [] } }
    const good = JSON.parse(JSON.stringify({ ...customJob({ custom: { name: 'Promo', project: withText as never } }), rows: {} }))
    expect(sanitizeJob(JSON.parse(JSON.stringify(good)))?.custom?.project.layers.length).toBe(1) // intact copy is kept
    const layers = good.custom.project.layers as Array<Record<string, unknown>>
    const text = layers.find((l) => l.kind === 'text')
    expect(text).toBeTruthy()
    delete text.fontFamily
    const back = sanitizeJob(good)
    expect(back?.custom ?? null).toBeNull()
  })

  it('does not call a template edited when only the order of its keys differs', () => {
    const a = { ...createProject(1280, 720), template: { category: 'My templates', tags: ['x'] } }
    const reordered = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(a).reverse())))
    expect(customTemplateState(a as never, reordered)).toBe('same')
    expect(customTemplateState(a as never, { ...reordered, width: 999 })).toBe('changed')
    expect(customTemplateState(a as never, null)).toBe('deleted')
  })
})
