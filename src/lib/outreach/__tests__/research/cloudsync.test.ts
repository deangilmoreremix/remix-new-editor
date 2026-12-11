// The account's copy of research: profiles shared by business, approvals per prospect with revisions, and one account never seeing another's rows.
import { describe, expect, it } from 'vitest'
import { createCloudSync, stable, syncRecord } from '../../research/cloudSync.js'

type Row = Record<string, any>
// A tiny in-memory stand-in for the two tables: it applies the same rules as the migration (owner scoping, primary key, revision +1 on update).
function fakeDb() {
  const tables: Record<string, Row[]> = { outreach_business_profiles: [], outreach_prospect_approvals: [] }
  const keyOf = (t: string, r: Row) => (t === 'outreach_business_profiles' ? [r.clerk_user_id, r.identity] : [r.clerk_user_id, r.campaign_id, r.contact_id]).join('|')
  const client = (uid: string) => ({
    from(t: string) {
      const filters: [string, unknown][] = []; let op = 'select'; let payload: Row = {}; let lim = 1e9
      const mine = () => tables[t].filter((r) => r.clerk_user_id === uid && filters.every(([k, v]) => r[k] === v))
      const run = () => {
        if (op === 'insert') {
          const row = { ...payload, clerk_user_id: uid }
          if (tables[t].some((r) => keyOf(t, r) === keyOf(t, row))) return { data: null, error: { code: '23505' } }
          tables[t].push(row); return { data: [row], error: null }
        }
        if (op === 'update') {
          const rows = mine()
          for (const r of rows) { if (payload.revision !== r.revision + 1) return { data: null, error: { code: 'P0001' } }; Object.assign(r, payload) }
          return { data: rows, error: null }
        }
        return { data: mine().slice(0, lim), error: null }
      }
      const b: any = {
        select() { return b }, order() { return b }, limit(n: number) { lim = n; return b },
        eq(k: string, v: unknown) { filters.push([k, v]); return b },
        insert(p: Row) { op = 'insert'; payload = p; return b }, update(p: Row) { op = 'update'; payload = p; return b },
        maybeSingle() { const r = run(); return Promise.resolve({ data: Array.isArray(r.data) ? r.data[0] || null : r.data, error: r.error }) },
        then(res: (v: unknown) => unknown) { return Promise.resolve(run()).then(res) },
      }
      return b
    },
  })
  return { tables, client }
}
const sync = (db: ReturnType<typeof fakeDb>, uid: string) => createCloudSync({ getClient: async () => db.client(uid) as never, getUserId: () => uid })
const memStore = (init: Record<string, any> = {}) => { const m = new Map(Object.entries(init)); return { get: (k: string) => m.get(k) || null, set: (k: string, v: any) => { m.set(k, v) }, keys: () => [...m.keys()] } }
const rec = (extra: Row = {}) => ({ status: 'complete', identity: 'acme.example', depth: 'quick', approved: { businessName: 'Acme' }, overrides: {}, rejectedAssets: [], jobId: 'j1', progress: { n: 1 }, ...extra })
const profile = { website: 'https://acme.example', businessName: { value: 'Acme', sourceUrl: 'https://acme.example/' } }

describe('helpers', () => {
  it('stable text ignores key order', () => { expect(stable({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(stable({ a: [2, { c: 2, d: 1 }], b: 1 })) })
  it('stores only finished records, without what only matters while a job runs', () => {
    expect(syncRecord({ status: 'running' })).toBeNull()
    const out = syncRecord(rec())!; expect(out.jobId).toBeUndefined(); expect(out.progress).toBeUndefined(); expect(out.approved).toEqual({ businessName: 'Acme' })
  })
})

describe('business profiles', () => {
  it('saves a profile once, brings it to another device, and never overwrites a newer one', async () => {
    const db = fakeDb(); const a = sync(db, 'u1')
    const dev1 = memStore({ 'acme.example': { website: 'https://acme.example', depth: 'quick', fetchedAt: '2026-05-01T00:00:00Z', profile } })
    expect((await a.pushProfiles(dev1)).pushed).toBe(1)
    expect((await a.pushProfiles(dev1)).pushed).toBe(0) // nothing new
    const dev2 = memStore(); expect((await a.pullProfiles(dev2)).pulled).toBe(1); expect(dev2.get('acme.example').profile.businessName.value).toBe('Acme')
    // a newer local result replaces the account's; an older one never does
    dev1.set('acme.example', { ...dev1.get('acme.example'), fetchedAt: '2026-06-01T00:00:00Z' }); expect((await a.pushProfiles(dev1)).pushed).toBe(1)
    const old = memStore({ 'acme.example': { fetchedAt: '2026-01-01T00:00:00Z', profile } }); expect((await a.pushProfiles(old)).pushed).toBe(0)
    expect(db.tables.outreach_business_profiles[0].revision).toBe(2)
  })
  it('one account never sees another account’s research', async () => {
    const db = fakeDb(); await sync(db, 'u1').pushProfiles(memStore({ 'acme.example': { fetchedAt: '2026-05-01T00:00:00Z', profile } }))
    const other = memStore(); expect((await sync(db, 'u2').pullProfiles(other)).pulled).toBe(0); expect(other.keys()).toEqual([])
  })
})

describe('prospect approvals', () => {
  it('saves a finished prospect, skips unchanged ones, and saves an edit as the next revision', async () => {
    const db = fakeDb(); const a = sync(db, 'u1')
    let r = await a.pushApprovals('camp1234', { research: { c1: rec(), c2: { status: 'running' } } })
    expect(r.pushed).toBe(1); expect(db.tables.outreach_prospect_approvals).toHaveLength(1)
    expect((await a.pushApprovals('camp1234', { research: { c1: rec() }, revisions: r.revisions })).pushed).toBe(0)
    r = await a.pushApprovals('camp1234', { research: { c1: rec({ overrides: { city: 'Tampa' } }) }, revisions: r.revisions })
    expect(r.pushed).toBe(1); expect(db.tables.outreach_prospect_approvals[0].revision).toBe(2); expect(db.tables.outreach_prospect_approvals[0].record.overrides.city).toBe('Tampa')
  })
  it('does not overwrite another device’s save: its version is kept and reported', async () => {
    const db = fakeDb(); const a = sync(db, 'u1')
    const first = await a.pushApprovals('camp1234', { research: { c1: rec() } })
    // device B edits and saves first
    const b = await sync(db, 'u1').pushApprovals('camp1234', { research: { c1: rec({ overrides: { city: 'Orlando' } }) }, revisions: first.revisions })
    expect(b.pushed).toBe(1)
    // device A edits from the old revision
    const late = await a.pushApprovals('camp1234', { research: { c1: rec({ overrides: { city: 'Miami' } }) }, revisions: first.revisions })
    expect(late.pushed).toBe(0); expect(late.conflicts).toEqual(['c1']); expect(late.taken.research.c1.overrides.city).toBe('Orlando')
    expect(db.tables.outreach_prospect_approvals[0].record.overrides.city).toBe('Orlando'); expect(a.status().state).toBe('conflict')
  })
  it('a second device brings the prospects, with the page, and a clean pull reports no conflict', async () => {
    const db = fakeDb(); const page = { id: 'page12345', url: 'https://x.example/p/page12345', link: '', published: false, at: '' }
    await sync(db, 'u1').pushApprovals('camp1234', { research: { c1: rec() }, prospectPages: { c1: page } })
    const got = await sync(db, 'u1').pullApprovals('camp1234', {})
    expect(got.taken).toEqual(['c1']); expect(got.conflicts).toEqual([]); expect(got.research.c1.approved.businessName).toBe('Acme'); expect(got.prospectPages.c1.id).toBe('page12345')
    // pulling again with what was learned brings nothing
    expect((await sync(db, 'u1').pullApprovals('camp1234', { research: got.research, prospectPages: got.prospectPages, revisions: got.revisions })).taken).toEqual([])
  })
  it('a pull reports a conflict when the prospect changed here and in the account', async () => {
    const db = fakeDb(); const a = sync(db, 'u1')
    const first = await a.pushApprovals('camp1234', { research: { c1: rec() } })
    await sync(db, 'u1').pushApprovals('camp1234', { research: { c1: rec({ overrides: { city: 'Orlando' } }) }, revisions: first.revisions })
    const got = await a.pullApprovals('camp1234', { research: { c1: rec({ overrides: { city: 'Local edit' } }) }, revisions: first.revisions })
    expect(got.conflicts).toEqual(['c1']); expect(got.research.c1.overrides.city).toBe('Orlando')
  })
  it('keeps accounts apart and does nothing when signed out or the campaign id is not usable', async () => {
    const db = fakeDb(); await sync(db, 'u1').pushApprovals('camp1234', { research: { c1: rec() } })
    expect((await sync(db, 'u2').pullApprovals('camp1234', {})).taken).toEqual([])
    const off = createCloudSync({ getClient: async () => db.client('') as never, getUserId: () => '' })
    expect((await off.pushApprovals('camp1234', { research: { c1: rec() } })).pushed).toBe(0); expect(off.status().state).toBe('off')
    expect((await sync(db, 'u1').pushApprovals('x', { research: { c1: rec() } })).pushed).toBe(0)
  })
  it('says so when the account cannot be reached', async () => {
    const bad = createCloudSync({ getClient: async () => { throw new Error('offline') }, getUserId: () => 'u1' })
    expect((await bad.pullApprovals('camp1234', {})).taken).toEqual([]); expect(bad.status().state).toBe('error')
  })
})

import { cleanSyncRevisions, loadDraft, defaultDraft } from '../../draft.js'
describe('the draft keeps what it needs to sync', () => {
  it('keeps only well-formed revisions', () => {
    expect(cleanSyncRevisions({ c1: { rev: 2, hash: 'x' }, bad: { rev: 0, hash: 'x' }, '': { rev: 1, hash: 'x' }, c2: { rev: 1.5, hash: 'x' }, c3: 'no' })).toEqual({ c1: { rev: 2, hash: 'x' } })
    expect(cleanSyncRevisions(null)).toEqual({}); expect(cleanSyncRevisions([1])).toEqual({})
  })
  it('round-trips the campaign id and revisions, and ignores an unusable id', () => {
    const mem: Record<string, string> = {}
    const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v }, removeItem: (k: string) => { delete mem[k] } }
    const d = defaultDraft(); d.syncId = 'camp1234'; d.syncRevisions = { c1: { rev: 3, hash: 'h' } } as never
    storage.setItem('outreach-draft-v1', JSON.stringify(d))
    const key = Object.keys(mem)[0]
    const back = loadDraft({ ...storage, getItem: () => mem[key] } as never)
    expect(back.syncId).toBe('camp1234'); expect(back.syncRevisions).toEqual({ c1: { rev: 3, hash: 'h' } })
    mem[key] = JSON.stringify({ ...d, syncId: 'bad id!' }); expect(loadDraft({ ...storage, getItem: () => mem[key] } as never).syncId).toBe('')
  })
})
