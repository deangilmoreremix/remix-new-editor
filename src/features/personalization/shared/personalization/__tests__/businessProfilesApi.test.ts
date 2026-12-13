// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addTombstone, clearTombstone, clientToPayload, deleteServerClient, mergeClients, readTombstones, rebaseAfterSync, serverToClient,
  scopeLocalToAccount, syncBusinessProfiles, syncBusinessProfilesScoped, type ServerBusinessProfile,
} from '../businessProfilesApi'
import { importClients, loadClients } from '../clientProfile'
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
  it('drops the local discovery profile when a newer server copy points the client at a different website', () => {
    const saved = snapshotProfile({ name: 'Acme' } as never, 'deep', 'acme.example')!
    const r = mergeClients([mk('c1', '2026-12-01T00:00:00.000Z', { savedProfile: saved })], [row('c1', '2026-12-09T00:00:00.000Z', { website: 'https://other.example' })])
    expect(r.merged[0].website).toBe('https://other.example')
    expect(r.merged[0].savedProfile).toBeUndefined()
  })
  it('keeps the local discovery profile when the newer server copy is the same site written with www', () => {
    const saved = snapshotProfile({ name: 'Acme' } as never, 'deep', 'acme.example')!
    const r = mergeClients([mk('c1', '2026-12-01T00:00:00.000Z', { savedProfile: saved })], [row('c1', '2026-12-09T00:00:00.000Z', { website: 'https://www.acme.example/about' })])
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

describe('saved businesses stay with the account that saved them', () => {
  const OWNER_A = 'a'.repeat(24)
  const OWNER_B = 'b'.repeat(24)
  const listFor = (owner: string | null, profiles: ServerBusinessProfile[] = []) => ({ ok: true, status: 200, json: async () => ({ ok: true, ...(owner ? { owner } : {}), profiles }) })
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.unstubAllGlobals() })

  const seed = (clients: ClientProfile[]) => localStorage.setItem('smartvideo_clients', JSON.stringify(Object.fromEntries(clients.map((c) => [c.id, c]))))
  const bucket = (): string[] => Object.keys(JSON.parse(localStorage.getItem('smartvideo_clients') ?? '{}'))

  it('the first account to sign in claims businesses saved before anyone signed in', async () => {
    seed([mk('anon', '2026-12-01T00:00:00.000Z')])
    const fetchMock = vi.fn().mockResolvedValueOnce(listFor(OWNER_A)).mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    const out = await syncBusinessProfilesScoped(loadClients)
    expect(out?.scope).toBe('claimed')
    expect(bucket()).toEqual(['anon'])
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'POST')).toBe(true)
  })

  it('a different account never receives the first account\'s businesses, and they come back when it returns', async () => {
    seed([mk('a1', '2026-12-01T00:00:00.000Z')])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(listFor(OWNER_A)).mockResolvedValue({ ok: true, status: 200 }))
    await syncBusinessProfilesScoped(loadClients)

    // B signs in on the same browser: A's businesses are put aside and nothing of A's is sent.
    const fetchB = vi.fn().mockResolvedValueOnce(listFor(OWNER_B, [row('b1', '2026-12-02T00:00:00.000Z')])).mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchB)
    const outB = await syncBusinessProfilesScoped(loadClients)
    expect(outB?.scope).toBe('switched')
    expect(outB?.snapshot.map((c) => c.id)).toEqual([])
    expect(outB?.merged.map((c) => c.id)).toEqual(['b1'])
    const sent = fetchB.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
    expect(sent).toEqual([])
    importClients(outB!.merged)
    expect(bucket()).toEqual(['b1'])

    // A returns: A's own businesses are restored, and B's are put aside.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(listFor(OWNER_A)).mockResolvedValue({ ok: true, status: 200 }))
    const outA = await syncBusinessProfilesScoped(loadClients)
    expect(outA?.scope).toBe('switched')
    expect(outA?.snapshot.map((c) => c.id)).toEqual(['a1'])
  })

  it('does nothing when the same account signs in again', async () => {
    seed([mk('a1', '2026-12-01T00:00:00.000Z')])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(listFor(OWNER_A)).mockResolvedValue({ ok: true, status: 200 }))
    await syncBusinessProfilesScoped(loadClients)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(listFor(OWNER_A, [row('a1', '2026-12-01T00:00:00.000Z')])).mockResolvedValue({ ok: true, status: 200 }))
    const again = await syncBusinessProfilesScoped(loadClients)
    expect(again?.scope).toBe('same')
    expect(bucket()).toEqual(['a1'])
  })

  it('leaves the bucket alone when the server gave no account tag or a malformed one', () => {
    seed([mk('a1', '2026-12-01T00:00:00.000Z')])
    expect(scopeLocalToAccount(null)).toBe('unverified')
    expect(scopeLocalToAccount('not hex!')).toBe('unverified')
    expect(bucket()).toEqual(['a1'])
  })

  it('a deleted-business record of one account is not applied to another', async () => {
    seed([mk('a1', '2026-12-01T00:00:00.000Z')])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(listFor(OWNER_A)).mockResolvedValue({ ok: true, status: 200 }))
    await syncBusinessProfilesScoped(loadClients)
    addTombstone('a-deleted')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(listFor(OWNER_B)).mockResolvedValue({ ok: true, status: 200 }))
    await syncBusinessProfilesScoped(loadClients)
    expect([...readTombstones()]).toEqual([])
  })

  it('a switch that fails part way puts the bucket back, and a retry still saves the previous account\'s own businesses', async () => {
    seed([mk('a1', '2026-12-01T00:00:00.000Z')])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(listFor(OWNER_A)).mockResolvedValue({ ok: true, status: 200 }))
    await syncBusinessProfilesScoped(loadClients) // the bucket now belongs to account A
    // Storage refuses the last step of the switch (stamping the new owner), after the new account's businesses were already loaded.
    // A real browser Storage has setItem on its prototype; a test setup may replace localStorage with a plain object that owns it.
    const target = (Object.prototype.hasOwnProperty.call(localStorage, 'setItem') ? localStorage : Storage.prototype) as Storage
    const realSet = target.setItem
    const spy = vi.spyOn(target, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.endsWith(':owner') && v === OWNER_B) throw new Error('quota')
      return realSet.call(this, k, v)
    })
    expect(scopeLocalToAccount(OWNER_B)).toBe('unverified')
    spy.mockRestore()
    expect(bucket()).toEqual(['a1']) // A's businesses are back, not B's
    // The retry works, and A's aside copy holds A's business (it was not overwritten with whatever the failed attempt left).
    expect(scopeLocalToAccount(OWNER_B)).toBe('switched')
    expect(bucket()).toEqual([])
    expect(scopeLocalToAccount(OWNER_A)).toBe('switched')
    expect(bucket()).toEqual(['a1'])
  })
})
