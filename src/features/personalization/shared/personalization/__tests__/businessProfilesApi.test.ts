import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addTombstone, clearTombstone, clientToPayload, deleteServerClient, mergeClients, readTombstones, rebaseAfterSync, serverToClient,
  syncBusinessProfiles, type ServerBusinessProfile,
} from '../businessProfilesApi'
import { snapshotProfile } from '../savedProfile'
import type { ClientProfile } from '../types'

const src = { source_url: 'https://acme.example/p' }
const mk = (id: string, updatedAt: string, extra: Partial<ClientProfile> = {}): ClientProfile => ({
  id, audience: 'me', name: id, businessName: `Biz ${id}`, industry: '', location: '', productService: '', offer: '',
  ctaHeadline: '', callToAction: '', phone: '', website: 'https://acme.example', brandDescription: '',
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt, ...extra,
})
const row = (id: string, updatedAt: string, client: Partial<ClientProfile> = {}): ServerBusinessProfile => ({
  clientId: id, host: 'acme.example', client: { businessName: `Server ${id}`, website: 'https://acme.example', ...client }, savedProfile: null, clientUpdatedAt: updatedAt,
})

describe('payload shape', () => {
  it('moves the discovery profile out of the form fields and keeps the client clock', () => {
    const saved = snapshotProfile({ name: 'Acme', offers: [{ text: '20% off', ...src }] } as never, 'deep', 'acme.example')!
    const p = clientToPayload(mk('c1', '2026-12-05T00:00:00.000Z', { savedProfile: saved }))
    expect(p.clientId).toBe('c1')
    expect(p.clientUpdatedAt).toBe('2026-12-05T00:00:00.000Z')
    expect(p.savedProfile?.host).toBe('acme.example')
    expect(p.client).not.toHaveProperty('savedProfile')
    expect(p.client).not.toHaveProperty('id')
    expect(p.client.businessName).toBe('Biz c1')
  })
  it('sends the saved palette and restores it on another device', () => {
    const local = { ...(serverToClient(row('c1', '2026-12-05T00:00:00.000Z'))), brandColors: { primary: '#112233', accent: '#abcdef' } }
    const payload = clientToPayload(local)
    expect(payload.client.brandColors).toEqual({ primary: '#112233', accent: '#abcdef' })
    const back = serverToClient({ ...row('c1', '2026-12-05T00:00:00.000Z'), client: payload.client as never })
    expect(back.brandColors).toEqual({ primary: '#112233', accent: '#abcdef' })
    expect(serverToClient({ ...row('c1', '2026-12-05T00:00:00.000Z'), client: { brandColors: { primary: 'javascript:1' } } as never }).brandColors).toBeUndefined()
  })
  it('a newer server copy without a palette does not erase the one set on this device', () => {
    const mine = { ...serverToClient(row('c1', '2026-12-01T00:00:00.000Z')), brandColors: { primary: '#112233' } }
    const { merged } = mergeClients([mine], [row('c1', '2026-12-05T00:00:00.000Z')], new Set())
    expect(merged[0].brandColors).toEqual({ primary: '#112233' })
  })
  it('only restores a saved profile that belongs to the same website', () => {
    const saved = snapshotProfile({ name: 'Acme' } as never, 'deep', 'acme.example')!
    expect(serverToClient({ ...row('c1', '2026-12-05T00:00:00.000Z'), savedProfile: saved }).savedProfile?.host).toBe('acme.example')
    expect(serverToClient({ ...row('c1', '2026-12-05T00:00:00.000Z', { website: 'https://other.example' }), savedProfile: saved }).savedProfile).toBeUndefined()
  })
})

describe('audience', () => {
  it('keeps customer and my-business, and falls back to me for anything else', () => {
    expect(serverToClient(row('c1', '2026-12-05T00:00:00.000Z', { audience: 'customer' })).audience).toBe('customer')
    expect(serverToClient(row('c1', '2026-12-05T00:00:00.000Z', { audience: 'my-business' })).audience).toBe('my-business')
    expect(serverToClient(row('c1', '2026-12-05T00:00:00.000Z', { audience: 'bogus' as never })).audience).toBe('me')
  })
})

describe('mergeClients (last write wins)', () => {
  it('takes a server copy that is newer', () => {
    const r = mergeClients([mk('c1', '2026-12-01T00:00:00.000Z')], [row('c1', '2026-12-09T00:00:00.000Z')])
    expect(r.merged[0].businessName).toBe('Server c1')
    expect(r.toPush).toHaveLength(0)
  })
  it('keeps and pushes a local copy that is newer', () => {
    const r = mergeClients([mk('c1', '2026-12-09T00:00:00.000Z')], [row('c1', '2026-12-01T00:00:00.000Z')])
    expect(r.merged[0].businessName).toBe('Biz c1')
    expect(r.toPush.map((c) => c.id)).toEqual(['c1'])
  })
  it('does nothing for equal timestamps', () => {
    const t = '2026-12-05T00:00:00.000Z'
    const r = mergeClients([mk('c1', t)], [row('c1', t)])
    expect(r.toPush).toHaveLength(0)
    expect(r.merged[0].businessName).toBe('Biz c1')
  })
  it('brings in businesses from other devices and pushes local-only ones', () => {
    const r = mergeClients([mk('local', '2026-12-02T00:00:00.000Z')], [row('remote', '2026-12-03T00:00:00.000Z')])
    expect(r.merged.map((c) => c.id)).toEqual(['remote', 'local'])
    expect(r.toPush.map((c) => c.id)).toEqual(['local'])
  })
  it('keeps the local discovery profile when a newer server copy has none', () => {
    const saved = snapshotProfile({ name: 'Acme' } as never, 'deep', 'acme.example')!
    const r = mergeClients([mk('c1', '2026-12-01T00:00:00.000Z', { savedProfile: saved })], [row('c1', '2026-12-09T00:00:00.000Z')])
    expect(r.merged[0].savedProfile?.host).toBe('acme.example')
  })
  it('does not resurrect a business deleted here and asks the server to delete it', () => {
    const r = mergeClients([], [row('gone', '2026-12-09T00:00:00.000Z')], new Set(['gone']))
    expect(r.merged).toHaveLength(0)
    expect(r.toDelete).toEqual(['gone'])
  })
})

describe('network (best effort)', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('remembers a delete that failed and clears it once the server confirms', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')))
    expect(await deleteServerClient('c1')).toBe(false)
    expect(readTombstones().has('c1')).toBe(true)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, status: 200 }))
    expect(await deleteServerClient('c1')).toBe(true)
    expect(readTombstones().has('c1')).toBe(false)
  })
  it('treats a 404 delete as done', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 404 }))
    expect(await deleteServerClient('c2')).toBe(true)
    expect(readTombstones().size).toBe(0)
  })
  it('leaves the browser copy alone when the server cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) }))
    expect(await syncBusinessProfiles([mk('c1', '2026-12-01T00:00:00.000Z')])).toBeNull()
  })
  it('pushes newer local copies during a sync', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ profiles: [row('c1', '2026-12-01T00:00:00.000Z')] }) })
      .mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    const merged = await syncBusinessProfiles([mk('c1', '2026-12-09T00:00:00.000Z')])
    expect(merged?.[0].businessName).toBe('Biz c1')
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')
    expect(post).toBeTruthy()
    expect(JSON.parse(post![1].body).clientId).toBe('c1')
  })
  it('a business deleted on another device is not sent back by this one', async () => {
    const ok = { ok: true, status: 200 }
    const list = (rows: ServerBusinessProfile[]) => ({ ok: true, status: 200, json: async () => ({ profiles: rows }) })
    // Device B syncs: the server holds c1, so B remembers it was there.
    const first = vi.fn().mockResolvedValueOnce(list([row('c1', '2020-01-01T00:00:00.000Z')])).mockResolvedValue(ok)
    vi.stubGlobal('fetch', first)
    await syncBusinessProfiles([mk('c1', '2020-01-01T00:00:00.000Z')])
    // Device A deletes it. B syncs again: the server no longer has c1, and B did not edit it since.
    const second = vi.fn().mockResolvedValueOnce(list([])).mockResolvedValue(ok)
    vi.stubGlobal('fetch', second)
    const merged = await syncBusinessProfiles([mk('c1', '2020-01-01T00:00:00.000Z')])
    expect(merged?.map((c) => c.id)).toEqual([])
    expect(second.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(false)
  })
  it('keeps and re-sends a business that was edited here after the last sync, even if the server lost it', async () => {
    const ok = { ok: true, status: 200 }
    const list = (rows: ServerBusinessProfile[]) => ({ ok: true, status: 200, json: async () => ({ profiles: rows }) })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(list([row('c1', '2020-01-01T00:00:00.000Z')])).mockResolvedValue(ok))
    await syncBusinessProfiles([mk('c1', '2020-01-01T00:00:00.000Z')])
    const second = vi.fn().mockResolvedValueOnce(list([])).mockResolvedValue(ok)
    vi.stubGlobal('fetch', second)
    const edited = new Date(Date.now() + 60_000).toISOString()
    const merged = await syncBusinessProfiles([mk('c1', edited)])
    expect(merged?.map((c) => c.id)).toEqual(['c1'])
    expect(second.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(true)
  })
  it('a business that never reached the server is still pushed, and a failed push is not mistaken for a delete', async () => {
    const list = (rows: ServerBusinessProfile[]) => ({ ok: true, status: 200, json: async () => ({ profiles: rows }) })
    // First sync: the push fails (offline). Second sync: the server still has nothing, but c1 must be pushed again, not dropped.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(list([])).mockResolvedValueOnce({ ok: false, status: 500 }))
    await syncBusinessProfiles([mk('c1', '2020-01-01T00:00:00.000Z')])
    const second = vi.fn().mockResolvedValueOnce(list([])).mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', second)
    const merged = await syncBusinessProfiles([mk('c1', '2020-01-01T00:00:00.000Z')])
    expect(merged?.map((c) => c.id)).toEqual(['c1'])
    expect(second.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(true)
  })
  it('tombstone helpers round trip', () => {
    addTombstone('a'); addTombstone('b'); clearTombstone('a')
    expect([...readTombstones()]).toEqual(['b'])
  })
})

describe('mergeClients: deleted on another device', () => {
  const synced = { ids: new Set(['c1']), at: Date.parse('2026-12-05T00:00:00.000Z') }
  it('drops an unedited local copy the server no longer holds', () => {
    const r = mergeClients([mk('c1', '2026-12-01T00:00:00.000Z')], [], new Set(), synced)
    expect(r.deletedElsewhere).toEqual(['c1'])
    expect(r.merged).toEqual([])
    expect(r.toPush).toEqual([])
  })
  it('pushes a local copy whose timestamp cannot be read instead of treating it as deleted elsewhere', () => {
    const r = mergeClients([mk('c1', 'not-a-date')], [], new Set(), synced)
    expect(r.deletedElsewhere).toEqual([])
    expect(r.toPush.map((c) => c.id)).toEqual(['c1'])
  })
  it('without a record of the last sync it pushes, as before', () => {
    const r = mergeClients([mk('c1', '2026-12-01T00:00:00.000Z')], [], new Set(), null)
    expect(r.toPush.map((c) => c.id)).toEqual(['c1'])
    expect(r.deletedElsewhere).toEqual([])
  })
})

describe('rebaseAfterSync', () => {
  const c = (id: string, updatedAt: string, name = id) => ({ id, name, businessName: name, updatedAt, createdAt: updatedAt, audience: 'me' } as never)
  it('keeps a business edited while the sync ran', () => {
    const snap = [c('a', '2026-12-01T00:00:00Z')]
    const out = rebaseAfterSync(snap, [c('a', '2026-12-02T00:00:00Z', 'edited')], [c('a', '2026-12-01T00:00:00Z', 'server copy')])
    expect((out[0] as { name: string }).name).toBe('edited')
  })
  it('keeps a business created while the sync ran', () => {
    const out = rebaseAfterSync([], [c('new', '2026-12-02T00:00:00Z')], [])
    expect(out.map((x) => x.id)).toEqual(['new'])
  })
  it('does not bring back a business deleted while the sync ran', () => {
    const snap = [c('gone', '2026-12-01T00:00:00Z')]
    expect(rebaseAfterSync(snap, [], [c('gone', '2026-12-01T00:00:00Z')])).toEqual([])
  })
  it('takes the merged copy for businesses nobody touched meanwhile', () => {
    const snap = [c('a', '2026-12-01T00:00:00Z', 'old')]
    const out = rebaseAfterSync(snap, snap, [c('a', '2026-12-01T00:00:00Z', 'from server'), c('b', '2026-12-03T00:00:00Z')])
    expect(out.map((x) => x.id).sort()).toEqual(['a', 'b'])
    expect((out.find((x) => x.id === 'a') as { name: string }).name).toBe('from server')
  })
})
