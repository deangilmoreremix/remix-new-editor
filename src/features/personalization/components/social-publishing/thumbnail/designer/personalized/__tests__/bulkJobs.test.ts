import { describe, expect, it } from 'vitest'
import type { HistoryKV } from '../exportHistory'
import { capRows, clearJob, jobProgress, loadJob, saveJob, sanitizeJob, type BulkJob } from '../bulkJobs'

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
