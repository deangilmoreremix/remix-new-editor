// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { saveDesign, listDesigns, deleteDesign, memoryHistoryKV, syncDesigns, applyRemoteDesigns, noteDeleted, resetForAccount, claimOwner, toRow, fromRow, CLOUD_MAX_BYTES, SAVED_HARD_LIMIT, type DesignRemote, type DesignRow, type SavedDesign } from '..'
import { createProject } from '../../model'

const fakeRemote = (seed: DesignRow[] = [], opts: { failList?: string; failUpsert?: string } = {}) => {
  const rows = new Map<string, DesignRow>(seed.map((r) => [r.id, r]))
  const writes: DesignRow[][] = []
  const remote: DesignRemote = {
    async list() { if (opts.failList) throw new Error(opts.failList); return [...rows.values()] },
    async upsert(_uid, batch) { if (opts.failUpsert) throw new Error(opts.failUpsert); writes.push(batch); for (const r of batch) { const old = rows.get(r.id); if (!old || Date.parse(r.updated_at) >= Date.parse(old.updated_at)) rows.set(r.id, r) } },
  }
  return { remote, rows, writes }
}
const proj = (w = 600, h = 338) => createProject(w, h)

describe('cloud designs', () => {
  it('sends a design the account lacks, and a second sync sends nothing again', async () => {
    const kv = memoryHistoryKV()
    const s = await saveDesign('Welcome Acme', proj(), kv, 1_000)
    expect(s.ok).toBe(true)
    const { remote, rows, writes } = fakeRemote()
    const r1 = await syncDesigns({ remote, uid: 'user_a', kv })
    expect(r1).toMatchObject({ pushed: 1, pulled: 0, removed: 0 })
    expect(rows.size).toBe(1)
    const r2 = await syncDesigns({ remote, uid: 'user_a', kv })
    expect(r2.pushed).toBe(0)
    expect(writes).toHaveLength(1)
  })
  it('pulls a design made on another device, and it reopens with the same layers', async () => {
    const other = memoryHistoryKV()
    const made = await saveDesign('From laptop', proj(1280, 720), other, 5_000)
    if (!made.ok) throw new Error('save failed')
    const remote = fakeRemote([toRow(made.design)])
    const kv = memoryHistoryKV()
    const r = await syncDesigns({ remote: remote.remote, uid: 'user_a', kv })
    expect(r.pulled).toBe(1)
    const list = await listDesigns(kv)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ name: 'From laptop', width: 1280, height: 720 })
    expect(list[0].project.layers).toEqual(made.design.project.layers)
  })
  it('a delete on one device removes the design on the others and does not come back', async () => {
    const a = memoryHistoryKV(); const b = memoryHistoryKV()
    const made = await saveDesign('Temp', proj(), a, 2_000)
    if (!made.ok) throw new Error('save failed')
    const { remote, rows } = fakeRemote()
    await syncDesigns({ remote, uid: 'u', kv: a })
    await syncDesigns({ remote, uid: 'u', kv: b })
    expect(await listDesigns(b)).toHaveLength(1)
    await deleteDesign(made.design.id, a); await noteDeleted(made.design.id, 3_000, a)
    await syncDesigns({ remote, uid: 'u', kv: a })
    expect(rows.get(made.design.id)?.deleted_at).toBeTruthy()
    const r = await syncDesigns({ remote, uid: 'u', kv: b })
    expect(r.removed).toBe(1)
    expect(await listDesigns(b)).toHaveLength(0)
    await syncDesigns({ remote, uid: 'u', kv: a })
    expect(await listDesigns(a)).toHaveLength(0) // not re-pulled
  })
  it('signed out or without a remote it does nothing and never throws', async () => {
    const kv = memoryHistoryKV()
    await saveDesign('Local only', proj(), kv, 1)
    expect(await syncDesigns({ remote: null, uid: 'u', kv })).toEqual({ pushed: 0, pulled: 0, removed: 0, tooLarge: 0 })
    const { remote, writes } = fakeRemote()
    expect(await syncDesigns({ remote, uid: null, kv })).toMatchObject({ pushed: 0 })
    expect(writes).toHaveLength(0)
    expect(await listDesigns(kv)).toHaveLength(1)
  })
  it('keeps the browser copy and says why when the account cannot be reached', async () => {
    const kv = memoryHistoryKV()
    await saveDesign('Keep me', proj(), kv, 1)
    for (const [msg, re] of [['JWT expired', /Sign in again/], ['relation "thumbnail_designs" does not exist', /not set up/], ['limit of 200 saved designs reached', /200/], ['boom', /Cloud saving failed/]] as const) {
      const r = await syncDesigns({ remote: fakeRemote([], { failList: msg }).remote, uid: 'u', kv })
      expect(r.error).toMatch(re)
    }
    const up = await syncDesigns({ remote: fakeRemote([], { failUpsert: 'row-level security' }).remote, uid: 'u', kv })
    expect(up.error).toMatch(/Sign in again/)
    expect(await listDesigns(kv)).toHaveLength(1)
  })
  it('a design too large for the table stays on this device and is counted', async () => {
    const kv = memoryHistoryKV()
    const big = proj()
    const huge = 'data:image/png;base64,' + 'A'.repeat(CLOUD_MAX_BYTES + 10)
    await saveDesign('Big', { ...big, background: { ...big.background, mode: 'image' as const, imageSrc: huge } } as any, kv, 1)
    await saveDesign('Small', proj(), kv, 2)
    const { remote, rows } = fakeRemote()
    const r = await syncDesigns({ remote, uid: 'u', kv })
    expect(r).toMatchObject({ pushed: 1, tooLarge: 1 })
    expect([...rows.values()].map((x) => x.name)).toEqual(['Small'])
    expect(await listDesigns(kv)).toHaveLength(2)
  })
  it('two deletes at once both reach the account', async () => {
    const kv = memoryHistoryKV()
    await Promise.all([noteDeleted('aaaa', 10, kv), noteDeleted('bbbb', 20, kv)])
    expect(await kv.get('thumbnail-design-tombstones')).toEqual({ aaaa: 10, bbbb: 20 })
  })
  it('a delete made while a sync runs is kept for the next one', async () => {
    const kv = memoryHistoryKV()
    await noteDeleted('aaaa', 10, kv)
    const { remote } = fakeRemote()
    const slow: DesignRemote = { list: remote.list, upsert: async (u, rows) => { await noteDeleted('cccc', 30, kv); return remote.upsert(u, rows) } }
    await syncDesigns({ remote: slow, uid: 'user_a', kv })
    expect(await kv.get('thumbnail-design-tombstones')).toEqual({ cccc: 30 })
  })
  it('says a design is also too large when the account refuses the rest', async () => {
    const kv = memoryHistoryKV()
    const big = createProject(10, 10); (big.background as { imageSrc?: string }).imageSrc = 'data:image/png;base64,' + 'A'.repeat(CLOUD_MAX_BYTES + 10)
    await saveDesign('Huge', big, kv)
    await saveDesign('Small', createProject(10, 10), kv)
    const remote: DesignRemote = { list: async () => [], upsert: async () => { throw new Error('boom') } }
    const r = await syncDesigns({ remote, uid: 'user_a', kv })
    expect(r.error).toBeTruthy()
    expect(r.error).toMatch(/too large to sync/)
  })
  it("never sends another account's cached designs; starting over is an explicit step", async () => {
    const kv = memoryHistoryKV()
    await saveDesign('A design', proj(), kv, 1_000)
    const a = fakeRemote()
    await syncDesigns({ remote: a.remote, uid: 'user_a', kv })
    const b = fakeRemote()
    const r = await syncDesigns({ remote: b.remote, uid: 'user_b', kv })
    expect(r.foreign).toBe(true)
    expect(b.writes).toHaveLength(0)
    expect(b.rows.size).toBe(0)
    await resetForAccount('user_b', kv)
    expect(await listDesigns(kv)).toHaveLength(0)
    expect((await syncDesigns({ remote: b.remote, uid: 'user_b', kv })).foreign).toBeUndefined()
  })
  it('sends nothing when the owner record cannot be read', async () => {
    const kv = memoryHistoryKV()
    await saveDesign('A design', proj(), kv, 1_000)
    const broken = { ...kv, get: async (k: string) => { if (k === 'thumbnail-designs-owner') throw new Error('storage blocked'); return kv.get(k) } }
    const b = fakeRemote()
    const r = await syncDesigns({ remote: b.remote, uid: 'user_b', kv: broken })
    expect(r.error).toBeTruthy()
    expect(b.writes).toHaveLength(0)
  })
  it('sends deletes in their own request before new designs, stamped no earlier than the stored revision', async () => {
    const kv = memoryHistoryKV()
    const fast = Date.now() + 5 * 60_000
    const old = await saveDesign('Fast clock', proj(), kv, fast)
    if (!old.ok) throw new Error('save')
    const { remote, writes } = fakeRemote([toRow(old.design)])
    await deleteDesign(old.design.id, kv)
    await noteDeleted(old.design.id, Date.now(), kv)
    await saveDesign('New one', proj(), kv, Date.now())
    await syncDesigns({ remote, uid: 'user_a', kv })
    expect(writes).toHaveLength(2)
    expect(writes[0].every((r) => r.deleted_at)).toBe(true)
    expect(Date.parse(writes[0][0].updated_at)).toBeGreaterThan(fast)
    expect(writes[1].every((r) => !r.deleted_at)).toBe(true)
  })
  it('keeps a device-only (too large) design when remote designs fill the limit', async () => {
    const kv = memoryHistoryKV()
    const big = createProject(10, 10); (big.background as { imageSrc?: string }).imageSrc = 'data:image/png;base64,' + 'A'.repeat(CLOUD_MAX_BYTES + 10)
    const huge = await saveDesign('Huge', big, kv, 1)
    if (!huge.ok) throw new Error('save')
    const other = memoryHistoryKV()
    const seed: DesignRow[] = []
    for (let i = 0; i < 40; i++) { const m = await saveDesign(`Remote ${i}`, proj(), other, 1_000 + i); if (m.ok) seed.push(toRow(m.design)) }
    await syncDesigns({ remote: fakeRemote(seed).remote, uid: 'user_a', kv })
    expect((await listDesigns(kv)).some((d) => d.id === huge.design.id)).toBe(true)
  })
  it('a design saved while signed in is marked as that account\'s before it is ever sent', async () => {
    const kv = memoryHistoryKV()
    await claimOwner('user_a', kv)
    await saveDesign('Offline save', proj(), kv, 1_000)
    const b = fakeRemote()
    expect((await syncDesigns({ remote: b.remote, uid: 'user_b', kv })).foreign).toBe(true)
    expect(b.writes).toHaveLength(0)
  })
  it('reading the account list refuses to silently stop partway', async () => {
    const { appRemote } = await import('..')
    const row = (i: number) => ({ id: `r${i}`, name: 'n', width: 1, height: 1, project: {}, updated_at: new Date(i).toISOString(), deleted_at: null })
    const clientFor = (total: number) => ({ from: () => ({ select: () => ({ eq: () => ({ order: () => ({ order: () => ({ range: async (a: number, b: number) => ({ data: Array.from({ length: Math.max(0, Math.min(b + 1, total) - a) }, (_, k) => row(a + k)), error: null }) }) }) }) }) }) })
    // More than one page reads through to the end.
    expect(await appRemote(async () => clientFor(1_200)).list('u')).toHaveLength(1_200)
    // Exactly the 200-page cap is fine; a list that still has a full page after it is refused instead of cut off.
    expect(await appRemote(async () => clientFor(100_000)).list('u')).toHaveLength(100_000)
    await expect(appRemote(async () => clientFor(100_500)).list('u')).rejects.toThrow(/too many/)
  })
  it('device-only designs are never dropped by a merge, and account designs still get slots', async () => {
    const kv = memoryHistoryKV()
    for (let i = 0; i < 30; i++) await saveDesign(`Local ${i}`, proj(), kv, 1_000 + i)
    const mine = await listDesigns(kv)
    const other = memoryHistoryKV()
    const remote: SavedDesign[] = []
    for (let i = 0; i < 20; i++) { const m = await saveDesign(`Remote ${i}`, proj(), other, 5_000 + i); if (m.ok) remote.push(m.design) }
    await applyRemoteDesigns(remote, [], kv, new Set(mine.map((d) => d.id)))
    const after = await listDesigns(kv)
    expect(mine.every((d) => after.some((a) => a.id === d.id))).toBe(true)
    expect(after.filter((d) => d.name.startsWith('Remote')).length).toBe(10)
  })
  it('a Save after a merge still keeps every device-only design', async () => {
    const kv = memoryHistoryKV()
    for (let i = 0; i < 30; i++) await saveDesign(`Local ${i}`, proj(), kv, 1_000 + i)
    const mine = await listDesigns(kv)
    const other = memoryHistoryKV()
    const remote: SavedDesign[] = []
    for (let i = 0; i < 20; i++) { const m = await saveDesign(`Remote ${i}`, proj(), other, 5_000 + i); if (m.ok) remote.push(m.design) }
    await applyRemoteDesigns(remote, [], kv, new Set(mine.map((d) => d.id)))
    const before = await listDesigns(kv)
    await saveDesign('Fresh', proj(), kv, 9_000)
    const after = await listDesigns(kv)
    expect(after.some((d) => d.name === 'Fresh')).toBe(true)
    expect(after.length).toBe(before.length + 1) // over the limit a save adds one and drops nothing
    expect(mine.every((d) => after.some((x) => x.id === d.id))).toBe(true)
  })
  it('over the limit a save keeps everything, but stops at the hard ceiling instead of growing without bound', async () => {
    const src = memoryHistoryKV()
    const all: SavedDesign[] = []
    for (let i = 0; i < SAVED_HARD_LIMIT; i++) { const r = await saveDesign(`D ${i}`, proj(), src, 1_000 + i); if (r.ok) all.push(r.design) }
    const kv = memoryHistoryKV()
    await applyRemoteDesigns(all, [], kv, new Set(all.map((d) => d.id)))
    expect((await listDesigns(kv)).length).toBe(SAVED_HARD_LIMIT)
    const refused = await saveDesign('One more', proj(), kv, 99_000)
    expect(refused.ok).toBe(false)
    expect((await listDesigns(kv)).length).toBe(SAVED_HARD_LIMIT)
  })
  it('at the ceiling, saving a name that already has ten revisions still works because the oldest revision is pruned', async () => {
    const src = memoryHistoryKV()
    const all: SavedDesign[] = []
    for (let i = 0; i < 10; i++) { const r = await saveDesign('Same', proj(), src, 1_000 + i); if (r.ok) all.push(r.design) }
    for (let i = 0; i < SAVED_HARD_LIMIT - 10; i++) { const r = await saveDesign(`D ${i}`, proj(), src, 2_000 + i); if (r.ok) all.push(r.design) }
    const kv = memoryHistoryKV()
    await applyRemoteDesigns(all, [], kv, new Set(all.map((d) => d.id)))
    expect((await listDesigns(kv)).length).toBe(SAVED_HARD_LIMIT)
    const again = await saveDesign('Same', proj(), kv, 99_000)
    expect(again.ok).toBe(true)
    expect((await listDesigns(kv)).filter((d) => d.name === 'Same').length).toBe(10)
  })
  it('the ceiling boundary: a save at one below it works and reaches it, the next save is refused and stores nothing', async () => {
    const src = memoryHistoryKV()
    const seeded: SavedDesign[] = []
    for (let i = 0; i < SAVED_HARD_LIMIT - 1; i++) { const r = await saveDesign(`B ${i}`, proj(), src, 1_000 + i); if (r.ok) seeded.push(r.design) }
    const kv = memoryHistoryKV()
    await applyRemoteDesigns(seeded, [], kv, new Set(seeded.map((d) => d.id)))
    expect((await listDesigns(kv)).length).toBe(SAVED_HARD_LIMIT - 1)
    expect((await saveDesign('Up to the limit', proj(), kv, 80_000)).ok).toBe(true)
    expect((await listDesigns(kv)).length).toBe(SAVED_HARD_LIMIT)
    const refused = await saveDesign('Over it', proj(), kv, 81_000)
    expect(refused.ok).toBe(false)
    const after = await listDesigns(kv)
    expect(after.length).toBe(SAVED_HARD_LIMIT)
    expect(after.some((d) => d.name === 'Over it')).toBe(false)
  })
  it('fromRow ignores deleted or damaged rows', () => {
    expect(fromRow({ id: 'x', name: 'n', width: 1, height: 1, project: {}, updated_at: new Date().toISOString(), deleted_at: new Date().toISOString() } as DesignRow)).toBeNull()
    expect(fromRow({ id: 'x', name: 'n', width: 1, height: 1, project: { project: {} as any }, updated_at: new Date().toISOString(), deleted_at: null })).toBeNull()
    expect(fromRow({ id: 'x', name: 'n', width: 1, height: 1, project: { project: proj() }, updated_at: 'nope', deleted_at: null })).toBeNull()
  })
})
