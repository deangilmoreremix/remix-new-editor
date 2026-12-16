// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { recordExport, listExports, clearExports, memoryHistoryKV, HISTORY_LIMIT } from '../exportHistory'

describe('export history', () => {
  it('keeps newest first and caps the list', async () => {
    const kv = memoryHistoryKV()
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) await recordExport({ kind: 'png', width: 1280, height: 720, bytes: 1000 + i, label: `t${i}`, at: 1000 + i }, kv)
    const list = await listExports(kv)
    expect(list).toHaveLength(HISTORY_LIMIT)
    expect(list[0].label).toBe(`t${HISTORY_LIMIT + 4}`)
  })
  it('ignores damaged entries and can be cleared', async () => {
    const kv = memoryHistoryKV()
    await kv.set('thumbnail-export-history', [{ nope: 1 }, null])
    expect(await listExports(kv)).toEqual([])
    await recordExport({ kind: 'gif', width: 600, height: 338, bytes: 5, label: 'x'.repeat(200) }, kv)
    expect((await listExports(kv))[0].label.length).toBe(80)
    await clearExports(kv)
    expect(await listExports(kv)).toEqual([])
  })
  it('never throws when storage fails', async () => {
    const bad = { get: async () => { throw new Error('x') }, set: async () => { throw new Error('quota') } }
    await expect(recordExport({ kind: 'png', width: 1, height: 1, bytes: 1, label: '' }, bad)).resolves.toBeUndefined()
    expect(await listExports(bad)).toEqual([])
  })
})
