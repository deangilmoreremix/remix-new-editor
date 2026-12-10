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
  it('reports a failed save instead of throwing', async () => {
    const bad = { get: async () => [], set: async () => { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e } }
    const r = await saveDesign('x', createProject(1280, 720), bad)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toMatch(/storage is full/)
  })
})
