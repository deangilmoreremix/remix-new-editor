import { describe, expect, it } from 'vitest'
import { createApprovalServiceFromEnv } from '../src/config'
import { createPostgrestApprovalRows } from '../src/postgrestStore'
import { FakeClock } from '../../muapi/test/helpers'
import { POST_BODY, newKeyEnv } from './helpers'

/** A PostgREST stand-in for the one table: unique(kind, doc_hash), eq / is.null / gt filters, PATCH with return=representation. */
function fakePostgrest() {
  const table: any[] = []
  const calls: Array<{ method: string; url: string; body?: any; headers: Record<string, string> }> = []
  const fetchImpl = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
    const [path, query = ''] = url.split('/rest/v1/')[1].split('?')
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ method: init.method, url, body, headers: init.headers })
    const res = (status: number, data?: unknown) => ({ ok: status < 300, status, text: async () => (data === undefined ? '' : JSON.stringify(data)) })
    if (path !== 'postmill_approvals') return res(404)
    const params = new URLSearchParams(query)
    const match = (r: any) => [...params].every(([k, v]) => {
      if (['select', 'limit', 'order'].includes(k)) return true
      const [op, ...rest] = v.split('.'); const arg = rest.join('.')
      if (op === 'eq') return String(r[k]) === arg
      if (op === 'is' && arg === 'null') return r[k] === null || r[k] === undefined
      if (op === 'gt') return String(r[k]) > arg
      return false
    })
    if (init.method === 'POST') {
      if (table.some((r) => r.kind === body.kind && r.doc_hash === body.doc_hash)) return res(409)
      table.push({ used_at: null, used_by: null, ...body })
      return res(201)
    }
    if (init.method === 'GET') return res(200, table.filter(match))
    if (init.method === 'PATCH') {
      const hit = table.filter(match) // evaluated synchronously: one winner, like a single UPDATE ... WHERE
      hit.forEach((r) => Object.assign(r, body))
      return res(200, hit)
    }
    return res(405)
  }
  return { table, calls, fetchImpl }
}

describe('PostgREST approval store', () => {
  const env = { ...newKeyEnv(), SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-role-test' }
  const make = () => {
    const clock = new FakeClock()
    const db = fakePostgrest()
    const host = createApprovalServiceFromEnv(env, { fetchImpl: db.fetchImpl, now: () => clock.now() })
    return { ...host, db, clock }
  }

  it('issue -> redeem once -> replay refused, through one conditional PATCH', async () => {
    const h = make()
    const a = (await h.service.handle('user_alice', { action: 'approve_publish', content: POST_BODY() })).body.approval as any
    expect(h.db.table).toHaveLength(1)
    expect(h.db.table[0]).toMatchObject({ kind: 'publish', clerk_user_id: 'user_alice', subject: 'post-1', used_at: null })
    expect((await h.service.handle('user_alice', { action: 'redeem', kind: 'publish', document: a })).status).toBe(200)
    expect((await h.service.handle('user_alice', { action: 'redeem', kind: 'publish', document: a })).status).toBe(409)
    const patches = h.db.calls.filter((c) => c.method === 'PATCH')
    expect(patches[0].url).toMatch(/used_at=is\.null/)
    expect(patches[0].url).toMatch(/expires_at=gt\./)
    expect(patches[0].url).toMatch(/clerk_user_id=eq\.user_alice/)
    expect(patches[0].headers.Prefer).toBe('return=representation')
    expect(h.db.table[0].used_at).not.toBeNull()
  })

  it('uses the service role only server side and stores no secrets in the row', async () => {
    const h = make()
    await h.service.handle('user_alice', { action: 'approve_publish', content: POST_BODY() })
    expect(h.db.calls[0].headers.apikey).toBe('service-role-test')
    expect(JSON.stringify(h.db.table)).not.toMatch(/PRIVATE KEY|service-role-test/)
  })

  it('concurrent redemption: one winner', async () => {
    const h = make()
    const a = (await h.service.handle('user_alice', { action: 'approve_publish', content: POST_BODY() })).body.approval as any
    const rs = await Promise.all(Array.from({ length: 6 }, () => h.service.handle('user_alice', { action: 'redeem', kind: 'publish', document: a })))
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1)
  })

  it('a database outage is an error, never a silent success', async () => {
    const rows = createPostgrestApprovalRows({ url: 'https://p.supabase.co', serviceKey: 'k', fetchImpl: async () => ({ ok: false, status: 503, text: async () => '' }) })
    await expect(rows.insert({ kind: 'publish', docHash: 'a'.repeat(64), userId: 'u', subject: 's', doc: {}, signature: 'x', issuedAt: 'a', expiresAt: 'b', usedAt: null, usedBy: null })).rejects.toThrow(/HTTP 503/)
    await expect(rows.markUsed('publish', 'a'.repeat(64), 'u', new Date().toISOString(), 'x')).rejects.toThrow(/HTTP 503/)
  })
})
