// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createClient, loadClients } from '../../../features/personalization/shared/personalization/clientProfile'
import { pullSavedClients, pushSavedClient } from '../profileServerSync'
import { findSavedProfile, savedProfilesFor } from '../savedProfileStore'

const OWNER = 'user_a'
const TAG = 'a'.repeat(24)
const snap = (host: string, extra: any = {}) => ({ schemaVersion: 1, savedAt: '2026-06-01T00:00:00.000Z', depth: 'deep', host, profile: { name: 'Bella', products: [{ name: 'Pizza', source_url: `https://${host}/menu` }] }, origin: 'video-pages', ...extra })

/** A stand-in for /api/personalization/business-profiles holding one account's rows. */
function serverWith(rows: any[], opts: { status?: number } = {}) {
  const calls: any[] = []
  const f = vi.fn(async (url: string, init: any = {}) => {
    const method = init.method || 'GET'
    calls.push({ method, url, body: init.body ? JSON.parse(init.body) : null })
    if (opts.status) return { ok: false, status: opts.status, json: async () => ({}) }
    if (method === 'GET') return { ok: true, status: 200, json: async () => ({ ok: true, owner: TAG, profiles: JSON.parse(JSON.stringify(rows)) }) }
    if (method === 'POST') { const b = JSON.parse(init.body); const i = rows.findIndex((r) => r.clientId === b.clientId); const row = { clientId: b.clientId, host: b.savedProfile?.host || '', client: b.client, savedProfile: b.savedProfile, clientUpdatedAt: b.clientUpdatedAt }; if (i >= 0) rows[i] = row; else rows.push(row); return { ok: true, status: 200, json: async () => ({ ok: true }) } }
    return { ok: true, status: 200, json: async () => ({ ok: true }) }
  })
  return { f, calls, rows }
}

describe('profileServerSync (VP-012: saved clients follow the owner to another device)', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('a profile saved on another device is pulled in, marked as this account\'s own, and offered without the device label', async () => {
    const server = serverWith([{ clientId: 'client-1', host: 'bella.com', client: { name: 'Bella', businessName: 'Bella', website: 'https://bella.com' }, savedProfile: snap('bella.com'), clientUpdatedAt: '2026-06-02T00:00:00.000Z' }])
    vi.stubGlobal('fetch', server.f)
    expect(findSavedProfile(OWNER, 'https://bella.com', { includeDeviceLocal: true })).toBeNull()
    const r = await pullSavedClients(OWNER)
    expect(r).toEqual({ state: 'synced', changed: true })
    const entry = findSavedProfile(OWNER, 'https://bella.com')   // no includeDeviceLocal: it is the account's own
    expect(entry?.clientName).toBe('Bella')
    expect(entry?.deviceLocal).toBe(false)
    expect(entry?.origin).toBe('video-pages')
    expect(loadClients()[0].updatedAt).toBe('2026-06-02T00:00:00.000Z')   // the stamp does not move the last-write-wins clock
  })

  it('a profile that exists only on this device is sent up but stays "device-local" until it is claimed', async () => {
    const mine = createClient({ name: 'Local', website: 'https://local.example', savedProfile: snap('local.example') as any })
    const server = serverWith([])
    vi.stubGlobal('fetch', server.f)
    await pullSavedClients(OWNER)
    expect(server.rows.map((r) => r.clientId)).toEqual([mine.id])
    expect(findSavedProfile(OWNER, 'https://local.example')).toBeNull()
    expect(findSavedProfile(OWNER, 'https://local.example', { includeDeviceLocal: true })?.deviceLocal).toBe(true)
  })

  it('a device-only profile that was uploaded stays device-local on the NEXT pass too (being uploaded is not a claim)', async () => {
    createClient({ name: 'Local', website: 'https://local.example', savedProfile: snap('local.example') as any })
    const server = serverWith([])
    vi.stubGlobal('fetch', server.f)
    await pullSavedClients(OWNER)
    await pullSavedClients(OWNER)   // the server now lists it; it must not be mistaken for a profile that came from another device
    expect(findSavedProfile(OWNER, 'https://local.example')).toBeNull()
    expect(findSavedProfile(OWNER, 'https://local.example', { includeDeviceLocal: true })?.deviceLocal).toBe(true)
  })

  it('does nothing without a signed-in owner and leaves this device exactly as it was when the server cannot be read', async () => {
    createClient({ name: 'Keep', website: 'https://keep.example', savedProfile: snap('keep.example', { ownerId: OWNER }) as any })
    const before = JSON.stringify(loadClients())
    const server = serverWith([], { status: 503 })
    vi.stubGlobal('fetch', server.f)
    expect(await pullSavedClients(null)).toEqual({ state: 'offline', changed: false })
    expect(server.f).not.toHaveBeenCalled()
    expect(await pullSavedClients(OWNER)).toEqual({ state: 'offline', changed: false })
    expect(JSON.stringify(loadClients())).toBe(before)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect((await pullSavedClients(OWNER)).state).toBe('offline')
  })

  it('never offers another account\'s snapshot even when the server returned it for this id', async () => {
    const server = serverWith([{ clientId: 'client-9', host: 'x.com', client: { name: 'X', website: 'https://x.com' }, savedProfile: snap('x.com', { ownerId: 'someone_else' }), clientUpdatedAt: '2026-06-02T00:00:00.000Z' }])
    vi.stubGlobal('fetch', server.f)
    await pullSavedClients(OWNER)
    expect(savedProfilesFor(OWNER, { includeDeviceLocal: true })).toEqual([])
  })

  it('pushSavedClient sends exactly that client and reports whether the account has it', async () => {
    const mine = createClient({ name: 'Bella', website: 'https://bella.com', savedProfile: snap('bella.com', { ownerId: OWNER }) as any })
    createClient({ name: 'Other', website: 'https://other.example' })
    const server = serverWith([])
    vi.stubGlobal('fetch', server.f)
    expect(await pushSavedClient(mine.id)).toBe(true)
    expect(server.calls).toHaveLength(1)
    expect(server.calls[0].body.clientId).toBe(mine.id)
    expect(await pushSavedClient('nope')).toBe(false)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await pushSavedClient(mine.id)).toBe(false)
  })
})
