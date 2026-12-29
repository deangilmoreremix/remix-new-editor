// One approval store: Video Outreach's keys live beside this app's record in outreach_research_approvals; neither app erases the other's.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createCloudSync } from '../../research/cloudSync.js'
import { sha256Hex, contactRowId, businessRowId, campaignRowId, BUSINESS_CAMPAIGN, readReview, readBusiness, TABLES } from '../../research/approvalContract.js'

type Row = Record<string, any>
// A tiny in-memory stand-in for the two tables: it applies the same rules as the migration (owner scoping, primary key, revision +1 on update).
function fakeDb() {
  const tables: Record<string, Row[]> = { outreach_research_profiles: [], outreach_research_approvals: [] }
  const keyOf = (t: string, r: Row) => (t === 'outreach_research_profiles' ? [r.clerk_user_id, r.identity] : [r.clerk_user_id, r.campaign_id, r.contact_id]).join('|')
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
const rec = (extra: Row = {}) => ({ status: 'complete', identity: 'acme.example', depth: 'quick', approved: { businessName: 'Acme' }, overrides: {}, ...extra })
const ohbReview = { v: 1, contactKey: 'e:a@x.com', businessKey: 'd:acme.com', rev: 3, items: { facts: { decision: 'approved' } }, updatedAt: 't' }

describe('rows written by Video Outreach', () => {
  it('a row that holds only its approval keys is not shown as a prospect', async () => {
    const db = fakeDb(); const id = await contactRowId('e:a@x.com')
    db.tables.outreach_research_approvals.push({ clerk_user_id: 'u1', campaign_id: 'camp1234', contact_id: id, record: { approvalReview: ohbReview }, page: null, revision: 1 })
    db.tables.outreach_research_approvals.push({ clerk_user_id: 'u1', campaign_id: BUSINESS_CAMPAIGN, contact_id: await businessRowId('d:acme.com'), record: { businessApproval: { businessKey: 'd:acme.com' } }, page: null, revision: 1 })
    const out = await sync(db, 'u1').pullApprovals('camp1234', {})
    expect(out.research).toEqual({}); expect(out.taken).toEqual([])
  })
  it('keeps Video Outreach\'s key on a record this app pulled and pushes it back unchanged', async () => {
    const db = fakeDb(); const s = sync(db, 'u1')
    const first = await s.pushApprovals('camp1234', { research: { c1: rec() } })
    db.tables.outreach_research_approvals[0].record.approvalReview = ohbReview; db.tables.outreach_research_approvals[0].revision = 2 // the other app wrote
    const pulled = await s.pullApprovals('camp1234', { research: { c1: rec() }, revisions: first.revisions })
    expect(pulled.research.c1.approvalReview).toEqual(ohbReview)
    const again = await s.pushApprovals('camp1234', { research: { c1: { ...pulled.research.c1, approved: { businessName: 'Acme Ltd' } } }, revisions: pulled.revisions })
    expect(again.pushed).toBe(1)
    const row = db.tables.outreach_research_approvals[0]
    expect(row.record.approvalReview).toEqual(ohbReview); expect(row.record.approved).toEqual({ businessName: 'Acme Ltd' }); expect(row.revision).toBe(3)
  })
  it('does not overwrite a row the other app changed first (it is a conflict, their copy is taken)', async () => {
    const db = fakeDb(); const s = sync(db, 'u1')
    const first = await s.pushApprovals('camp1234', { research: { c1: rec() } })
    db.tables.outreach_research_approvals[0].record.approvalReview = ohbReview; db.tables.outreach_research_approvals[0].revision = 2
    const out = await s.pushApprovals('camp1234', { research: { c1: rec({ approved: { businessName: 'Mine' } }) }, revisions: first.revisions })
    expect(out.conflicts).toEqual(['c1']); expect(db.tables.outreach_research_approvals[0].record.approvalReview).toEqual(ohbReview)
  })
})

describe('shared contract', () => {
  it('uses the table names the migration and the other app use', () => { expect(TABLES).toEqual({ approvals: 'outreach_research_approvals', profiles: 'outreach_research_profiles' }) })
  it('sha-256 matches the known vector, ids fit the live check constraints', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(await contactRowId('e:a@x.com')).toMatch(/^h[0-9a-f]{64}$/); expect(await campaignRowId('camp1')).toBe('camp1'); expect(await campaignRowId('a b')).toMatch(/^c[0-9a-f]{40}$/)
  })
  it('reads only well-formed keys', () => { expect(readReview({ approvalReview: ohbReview })?.rev).toBe(3); expect(readReview({})).toBeNull(); expect(readBusiness({ businessApproval: {} })).toBeNull() })
})

describe('20261229090000_unify_outreach_approval_stores.sql', () => {
  const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/20261229090000_unify_outreach_approval_stores.sql'), 'utf8')
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').toLowerCase()
  it('only copies: insert ... on conflict do nothing, no ddl, no policy change, owner kept', () => {
    expect((code.match(/insert into/g) || []).length).toBe(2)
    expect((code.match(/on conflict \(clerk_user_id, campaign_id, contact_id\) do nothing/g) || []).length).toBe(2)
    for (const bad of ['drop ', 'alter ', 'delete ', 'truncate', 'update ', 'create ', 'grant ', 'revoke ', 'policy']) expect(code).not.toContain(bad)
    expect(code).toContain('r.clerk_user_id,'); expect(code).toContain('b.clerk_user_id,')
  })
  it('is the same file as the one in OpenHiggsBolt (same id rules)', () => {
    expect(code).toContain("'h' || encode(sha256(convert_to(r.contact_key, 'utf8')), 'hex')"); expect(code).toContain("'b' || encode(sha256(convert_to(b.business_key, 'utf8')), 'hex')")
  })
})
