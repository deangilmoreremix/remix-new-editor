// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { saveDesign, listDesigns, deleteDesign, REVISIONS_PER_NAME } from '../savedDesigns'
import { memoryHistoryKV } from '../exportHistory'
import { createProject } from '../../model'

describe('saved designs', () => {
  it('saves, lists newest first, and deletes', async () => {
    const kv = memoryHistoryKV()
    const a = await saveDesign('Dental', createProject(1280, 720), kv, 1)
    const b = await saveDesign('Cafe', createProject(1080, 1080), kv, 2)
    expect(a.ok && b.ok).toBe(true)
    const list = await listDesigns(kv)
    expect(list.map((d) => d.name)).toEqual(['Cafe', 'Dental'])
    expect(list[0].width).toBe(1080)
    if (b.ok) await deleteDesign(b.design.id, kv)
    expect((await listDesigns(kv)).map((d) => d.name)).toEqual(['Dental'])
  })
  it('keeps a bounded number of revisions per name', async () => {
    const kv = memoryHistoryKV()
    for (let i = 0; i < REVISIONS_PER_NAME + 4; i++) await saveDesign('Same', createProject(1280, 720), kv, i + 1)
    const list = await listDesigns(kv)
    expect(list).toHaveLength(REVISIONS_PER_NAME)
    expect(list[0].at).toBe(REVISIONS_PER_NAME + 4)
  })
  it('changes the list in one read-and-write, so a second tab cannot overwrite it', async () => {
    // A store whose separate get/set would lose a write: only update() is safe, and the save must use it.
    const m = new Map<string, unknown>()
    let updates = 0
    const kv = {
      get: async () => { throw new Error('a separate read would race another tab') },
      set: async () => { throw new Error('a separate write would race another tab') },
      update: async (k: string, f: (o: unknown) => unknown) => { updates++; m.set(k, f(m.get(k))) },
    }
    const a = await saveDesign('A', createProject(1280, 720), kv, 1)
    const b = await saveDesign('B', createProject(1280, 720), kv, 2)
    expect(a.ok && b.ok).toBe(true)
    expect(updates).toBe(2)
    expect((m.get('thumbnail-saved-designs') as { name: string }[]).map((d) => d.name)).toEqual(['B', 'A'])
    if (b.ok) await deleteDesign(b.design.id, kv)
    expect((m.get('thumbnail-saved-designs') as { name: string }[]).map((d) => d.name)).toEqual(['A'])
  })
  it('reports a failed save instead of throwing', async () => {
    const bad = { get: async () => [], set: async () => { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e } }
    const r = await saveDesign('x', createProject(1280, 720), bad)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toMatch(/storage is full/)
  })
  it('does not overwrite saved designs when a read fails', async () => {
    const kv = memoryHistoryKV()
    await saveDesign('Keep me', createProject(1280, 720), kv, 1)
    let failRead = true
    const flaky = { get: async (k: string) => { if (failRead) throw new Error('read failed'); return kv.get(k) }, set: kv.set }
    const r = await saveDesign('New', createProject(1280, 720), flaky, 2)
    expect(r.ok).toBe(false)
    await deleteDesign('anything', flaky)
    failRead = false
    expect((await listDesigns(flaky)).map((d) => d.name)).toEqual(['Keep me'])
  })
  it('keeps every design when saves overlap', async () => {
    const kv = memoryHistoryKV()
    const slow = { get: async (k: string) => { await new Promise((r) => setTimeout(r, 5)); return kv.get(k) }, set: kv.set }
    const results = await Promise.all([1, 2, 3, 4].map((i) => saveDesign(`Design ${i}`, createProject(1280, 720), slow, i)))
    expect(results.every((r) => r.ok)).toBe(true)
    expect((await listDesigns(kv)).map((d) => d.name).sort()).toEqual(['Design 1', 'Design 2', 'Design 3', 'Design 4'])
  })
  it('says when storage is only in memory, so a save is never claimed to be permanent', async () => {
    const mem = await saveDesign('m', createProject(1280, 720), memoryHistoryKV())
    expect(mem.ok && mem.durable).toBe(false)
    const real = { ...memoryHistoryKV(), durable: true }
    const dur = await saveDesign('d', createProject(1280, 720), real)
    expect(dur.ok && dur.durable).toBe(true)
  })
})
