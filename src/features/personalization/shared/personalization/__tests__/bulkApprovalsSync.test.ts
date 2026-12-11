import { describe, expect, it } from 'vitest'
import {
  applyPutOutcomes, applyServerList, rebaseAfterSync, refreshPendingPlans, createApprovalsApi, emptySync, loadSync, markChanged, pendingHosts, planSnapshot, resolveConflict, saveSync, scopeApprovalsToAccount, syncOnce,
  type ApprovalsApi, type PendingContext, type PutItem, type PutOutcome, type ServerApproval, type SyncContext, type SyncState,
} from '../bulkApprovalsSync'
import type { BusinessReview } from '../bulkPrep'

const rev = (sig: string): BusinessReview => ({ approvedSig: sig, approvedAt: '2026-12-10T10:00:00.000Z' })
const row = (host: string, review: BusinessReview, revision: number): ServerApproval =>
  ({ host, campaignId: 'c1', sourceVideo: null, review, plan: null, approved: Boolean(review.approvedSig), approvedAt: review.approvedAt ?? null, revision, updatedAt: '2026-12-10T11:00:00.000Z' })
const ctx: SyncContext = { campaignId: 'c1', sourceVideo: { id: 'v1', title: 'Promo', roles: ['logo'] }, plans: {} }

/** A fake server that behaves like the RPC: checks revisions, bumps them, returns the current row on conflict. */
function fakeServer(initial: ServerApproval[] = []) {
  const rows = new Map(initial.map((r) => [r.host, r]))
  const calls = { list: 0, put: 0, items: [] as PutItem[][] }
  let down = false
  const api: ApprovalsApi = {
    async list() { calls.list++; if (down) return { status: 'offline' }; return { status: 'ok', approvals: [...rows.values()] } },
    async put(items) {
      calls.put++; calls.items.push(items)
      if (down) return { status: 'offline' }
      const results: PutOutcome[] = items.map((it) => {
        const cur = rows.get(it.host)
        if (!cur ? it.expectedRevision !== 0 : cur.revision !== it.expectedRevision) return { host: it.host, result: 'conflict', current: cur ?? null }
        const next = row(it.host, it.review, (cur?.revision ?? 0) + 1)
        rows.set(it.host, next)
        return { host: it.host, result: 'ok', current: next }
      })
      return { status: 'ok', results }
    },
  }
  return { api, rows, calls, setDown: (v: boolean) => { down = v } }
}

describe('two devices on one account', () => {
  it('an approval made on device A appears on device B', async () => {
    const server = fakeServer()
    const a = markChanged(emptySync(), 'bella.com', rev('sigA'))
    const outA = await syncOnce(a, server.api, ctx)
    expect(outA.status).toBe('synced')
    expect(outA.state.meta['bella.com']).toEqual({ revision: 1, dirty: false })
    // Device B starts empty and signs in.
    const outB = await syncOnce(emptySync(), server.api, ctx)
    expect(outB.status).toBe('synced')
    expect(outB.state.reviews['bella.com'].approvedSig).toBe('sigA')
    expect(outB.state.meta['bella.com']).toEqual({ revision: 1, dirty: false })
  })

  it('a stale device cannot overwrite a newer approval: it gets a conflict and nothing is written', async () => {
    const server = fakeServer()
    let a = (await syncOnce(markChanged(emptySync(), 'bella.com', rev('v1')), server.api, ctx)).state
    let b = (await syncOnce(emptySync(), server.api, ctx)).state // B has seen revision 1
    a = (await syncOnce(markChanged(a, 'bella.com', rev('from-A')), server.api, ctx)).state // A moves it to revision 2
    expect(server.rows.get('bella.com')!.revision).toBe(2)
    b = markChanged(b, 'bella.com', rev('from-B')) // B still thinks revision 1
    const out = await syncOnce(b, server.api, ctx)
    expect(out.status).toBe('conflicts')
    expect(server.rows.get('bella.com')!.review.approvedSig).toBe('from-A') // A's approval survived
    expect(server.rows.get('bella.com')!.revision).toBe(2)
    const c = out.state.conflicts['bella.com']
    expect(c.mine.approvedSig).toBe('from-B')
    expect(c.theirs.approvedSig).toBe('from-A')
    expect(c.theirsRevision).toBe(2)
    // It is NOT pushed again by itself, however many times it syncs.
    const again = await syncOnce(out.state, server.api, ctx)
    expect(again.status).toBe('conflicts')
    expect(server.rows.get('bella.com')!.review.approvedSig).toBe('from-A')
  })

  it('"keep mine" is the only way a refused write is sent again, and it then wins deliberately', async () => {
    const server = fakeServer()
    let b = (await syncOnce(markChanged(emptySync(), 'bella.com', rev('v1')), server.api, ctx)).state
    server.rows.set('bella.com', row('bella.com', rev('from-A'), 2))
    b = markChanged(b, 'bella.com', rev('from-B'))
    const refused = await syncOnce(b, server.api, ctx)
    const kept = resolveConflict(refused.state, 'bella.com', 'mine')
    expect(kept.conflicts['bella.com']).toBeUndefined()
    expect(kept.meta['bella.com']).toEqual({ revision: 2, dirty: true })
    const out = await syncOnce(kept, server.api, ctx)
    expect(out.status).toBe('synced')
    expect(server.rows.get('bella.com')!.review.approvedSig).toBe('from-B')
    expect(server.rows.get('bella.com')!.revision).toBe(3)
  })

  it('"use theirs" drops the local change and takes the server copy', async () => {
    const server = fakeServer()
    let b = (await syncOnce(markChanged(emptySync(), 'bella.com', rev('v1')), server.api, ctx)).state
    server.rows.set('bella.com', row('bella.com', rev('from-A'), 2))
    b = markChanged(b, 'bella.com', rev('from-B'))
    const refused = await syncOnce(b, server.api, ctx)
    const took = resolveConflict(refused.state, 'bella.com', 'theirs')
    expect(took.reviews['bella.com'].approvedSig).toBe('from-A')
    expect(took.meta['bella.com']).toEqual({ revision: 2, dirty: false })
    expect(pendingHosts(took)).toEqual([])
  })

  it('an approval deleted elsewhere is not resurrected by a stale device', async () => {
    const server = fakeServer()
    let b = (await syncOnce(markChanged(emptySync(), 'bella.com', rev('v1')), server.api, ctx)).state
    server.rows.delete('bella.com') // removed on another device
    b = markChanged(b, 'bella.com', rev('edited-after-delete'))
    const out = await syncOnce(b, server.api, ctx)
    expect(out.status).toBe('conflicts')
    expect(out.state.conflicts['bella.com'].theirsDeleted).toBe(true)
    expect(server.rows.has('bella.com')).toBe(false)
  })

  it('a clean copy whose server row was deleted elsewhere is removed locally', async () => {
    const server = fakeServer()
    const b = (await syncOnce(markChanged(emptySync(), 'bella.com', rev('v1')), server.api, ctx)).state
    server.rows.delete('bella.com')
    const out = await syncOnce(b, server.api, ctx)
    expect(out.state.reviews['bella.com']).toBeUndefined()
  })
})

describe('offline, signed out, and retry', () => {
  it('a change made offline stays dirty and is pushed on the next successful sync', async () => {
    const server = fakeServer()
    server.setDown(true)
    const offline = await syncOnce(markChanged(emptySync(), 'bella.com', rev('offline')), server.api, ctx)
    expect(offline.status).toBe('offline')
    expect(offline.state.meta['bella.com'].dirty).toBe(true)
    expect(server.rows.size).toBe(0)
    server.setDown(false)
    const back = await syncOnce(offline.state, server.api, ctx)
    expect(back.status).toBe('synced')
    expect(server.rows.get('bella.com')!.review.approvedSig).toBe('offline')
  })

  it('signed out: nothing is sent and the local copy is untouched', async () => {
    const calls: string[] = []
    const api = createApprovalsApi(async (u, init) => { calls.push(`${init?.method ?? 'GET'} ${u}`); return new Response('{}', { status: 401 }) })
    const state = markChanged(emptySync(), 'bella.com', rev('x'))
    const out = await syncOnce(state, api, ctx)
    expect(out.status).toBe('signed_out')
    expect(out.state).toBe(state)
    expect(calls).toEqual(['GET /api/personalization/bulk-approvals'])
  })

  it('a thrown fetch is "offline", never an exception', async () => {
    const api = createApprovalsApi(async () => { throw new TypeError('Failed to fetch') })
    expect((await api.list()).status).toBe('offline')
    expect((await api.put([])).status).toBe('offline')
  })

  it('a 200 whose body has no approvals list is "unavailable", so local approvals are kept', async () => {
    const api = createApprovalsApi(async () => new Response('<html>proxy page</html>', { status: 200 }))
    expect((await api.list()).status).toBe('unavailable')
    const api2 = createApprovalsApi(async () => new Response(JSON.stringify({ approvals: 'nope' }), { status: 200 }))
    expect((await api2.list()).status).toBe('unavailable')
  })
  it('a save answer that does not account for every item is "unavailable", never a success', async () => {
    const api = createApprovalsApi(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }))
    const out = await api.put([{ host: 'a.com', review: {}, expectedRevision: 0 } as never, { host: 'b.com', review: {}, expectedRevision: 0 } as never])
    expect(out.status).toBe('unavailable')
  })
  it('a rejected write (400) is reported and the business stays dirty', async () => {
    const api = createApprovalsApi(async (_u, init) => (init?.method === 'PUT' ? new Response(JSON.stringify({ error: 'bad host' }), { status: 400 }) : new Response(JSON.stringify({ approvals: [] }), { status: 200 })))
    const out = await syncOnce(markChanged(emptySync(), 'bella.com', rev('x')), api, ctx)
    expect(out.status).toBe('rejected')
    expect(out.error).toBe('bad host')
    expect(out.state.meta['bella.com'].dirty).toBe(true)
  })
})

describe('campaign-wide approval and bulk', () => {
  it('250 approvals go out as chunks of at most 100, each business checked on its own', async () => {
    const server = fakeServer()
    let s: SyncState = emptySync()
    for (let i = 0; i < 250; i++) s = markChanged(s, `biz${i}.com`, rev(`s${i}`))
    const out = await syncOnce(s, server.api, ctx)
    expect(out.status).toBe('synced')
    expect(server.calls.items.map((c) => c.length)).toEqual([100, 100, 50])
    expect(server.rows.size).toBe(250)
    expect(Object.values(out.state.meta).every((m) => m.revision === 1 && !m.dirty)).toBe(true)
  })

  it('one conflict does not block the others in the same batch', async () => {
    const server = fakeServer([row('a.com', rev('server-a'), 3)])
    let s: SyncState = emptySync()
    s = { ...s, reviews: { 'a.com': rev('old') }, meta: { 'a.com': { revision: 1, dirty: false } } }
    s = markChanged(s, 'a.com', rev('mine'))
    s = markChanged(s, 'b.com', rev('b'))
    // Skip the list step so the stale revision reaches the server as it would from a stale tab.
    const put = await server.api.put([
      { host: 'a.com', campaignId: 'c1', sourceVideo: null, review: s.reviews['a.com'], plan: null, expectedRevision: 1 },
      { host: 'b.com', campaignId: 'c1', sourceVideo: null, review: s.reviews['b.com'], plan: null, expectedRevision: 0 },
    ])
    expect(put.status === 'ok' && put.results.map((r) => r.result)).toEqual(['conflict', 'ok'])
    expect(server.rows.get('b.com')!.review.approvedSig).toBe('b')
    expect(server.rows.get('a.com')!.review.approvedSig).toBe('server-a')
  })

  it('the campaign id, source video and plan snapshot travel with every write', async () => {
    const server = fakeServer()
    const plans = { 'bella.com': { signature: 'x', headline: 'Hi' } }
    await syncOnce(markChanged(emptySync(), 'bella.com', rev('s')), server.api, { ...ctx, plans })
    const sent = server.calls.items[0][0]
    expect(sent).toMatchObject({ campaignId: 'c1', sourceVideo: { id: 'v1' }, plan: { headline: 'Hi' }, expectedRevision: 0 })
  })
})

describe('local cache and other tabs', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }

  it('reviews and revisions survive a reload', () => {
    const store = memory()
    const s = markChanged(emptySync(), 'bella.com', rev('sig'))
    saveSync({ ...s, meta: { 'bella.com': { revision: 4, dirty: true } } }, store)
    const back = loadSync(store)
    expect(back.reviews['bella.com'].approvedSig).toBe('sig')
    expect(back.meta['bella.com']).toEqual({ revision: 4, dirty: true })
  })

  it('a browser copy from before sync existed is queued to be pushed as new', () => {
    const merged = applyServerList({ reviews: { 'old.com': rev('legacy') }, meta: {}, conflicts: {} }, [])
    expect(merged.meta['old.com']).toEqual({ revision: 0, dirty: true })
  })

  it('a pre-sync browser copy that differs from the server is a conflict, not a silent overwrite', () => {
    const merged = applyServerList({ reviews: { 'bella.com': rev('legacy') }, meta: {}, conflicts: {} }, [row('bella.com', rev('server'), 2)])
    expect(merged.conflicts['bella.com']?.theirs.approvedSig).toBe('server')
    expect(merged.reviews['bella.com'].approvedSig).toBe('legacy')
  })

  it('an open conflict survives a reload and is not pushed again', () => {
    const store = memory()
    const merged = applyServerList({ reviews: { 'bella.com': rev('legacy') }, meta: {}, conflicts: {} }, [row('bella.com', rev('server'), 2)])
    expect(pendingHosts(merged)).toEqual([])
    saveSync(merged, store)
    const back = loadSync(store)
    expect(back.conflicts['bella.com']?.theirs.approvedSig).toBe('server')
    expect(back.conflicts['bella.com']?.theirsRevision).toBe(2)
    const again = applyServerList(back, [row('bella.com', rev('server'), 2)])
    expect(pendingHosts(again)).toEqual([])
    expect(again.reviews['bella.com'].approvedSig).toBe('legacy')
  })

  it('a damaged conflict entry is dropped, not trusted', () => {
    const store = memory()
    store.setItem('personalization.bulkApprovals.conflicts.v1', JSON.stringify({ 'a.com': { theirsRevision: -3 }, 'b.com': 'x', 'c.com': { theirsRevision: 1, theirs: { approvedSig: 's' } } }))
    const back = loadSync(store)
    expect(Object.keys(back.conflicts)).toEqual(['c.com'])
  })

  it('an unreadable cache is treated as empty, not as an error', () => {
    const store = { getItem: () => '{not json', setItem: () => { throw new Error('full') } }
    expect(loadSync(store)).toEqual(emptySync())
    expect(() => saveSync(emptySync(), store)).not.toThrow()
  })

  it('applyPutOutcomes ignores a host it does not know', () => {
    const s = emptySync()
    expect(applyPutOutcomes(s, [{ host: 'zzz.com', result: 'ok', current: row('zzz.com', rev('x'), 1) }])).toEqual(s)
  })
})

describe('plan snapshot', () => {
  const prep: any = {
    host: 'bella.com', strategy: 'best_product', status: 'ready_for_review', signature: 'sig1',
    slots: [
      { key: 'logo', label: 'Logo', required: true, pick: { refId: 'r1', url: 'https://bella.com/logo.png', sourcePage: 'https://bella.com/', label: 'Logo', reasons: [], category: 'logo' }, alternatives: [], confidence: 'high', fromReview: false },
      { key: 'product-1', label: 'p', required: false, pick: null, alternatives: [], confidence: null, fromReview: false },
    ],
  }
  it('holds only what exists: the photo per slot, brand colors, nearest font, headline, CTA and spoken variables', () => {
    const snap = planSnapshot(prep, { name: 'Bella', website: 'https://bella.com', headline: 'Authentic dining', cta: 'Reserve', offer: undefined, productsWithPhoto: 0, picks: [], problems: [], landingPage: {} as any, sources: [], readiness: {} as any }, { brand: { primary_color: '#8B272D', palette: ['#DFBF87', 'not-a-color'], heading_font: 'Playfair Display, serif' } } as any)
    expect(snap.signature).toBe('sig1')
    expect((snap.slots as any[]).map((s) => s.key)).toEqual(['logo'])
    expect(snap.colors).toEqual(['#8B272D', '#DFBF87'])
    expect((snap.headingFont as any).family).toBeTruthy()
    expect(snap.headline).toBe('Authentic dining')
    expect(snap.speech).toEqual({ businessName: 'Bella', website: 'https://bella.com', cta: 'Reserve' })
    expect(snap.bodyFont).toBeUndefined()
  })
  it('is empty of invented values without a plan or profile', () => {
    const snap = planSnapshot(prep, null, null)
    expect(snap.colors).toBeUndefined(); expect(snap.speech).toBeUndefined(); expect(snap.headline).toBeUndefined()
  })
})

describe('a click made while a sync is in flight', () => {
  it('is kept, and stays dirty with the revision the server just gave', async () => {
    const server = fakeServer()
    const snapshot = markChanged(emptySync(), 'bella.com', rev('first'))
    const out = await syncOnce(snapshot, server.api, ctx) // revision 1 now
    const current = markChanged(snapshot, 'bella.com', rev('second')) // clicked during the round trip
    const rebased = rebaseAfterSync(out.state, snapshot, current)
    expect(rebased.reviews['bella.com'].approvedSig).toBe('second')
    expect(rebased.meta['bella.com']).toEqual({ revision: 1, dirty: true })
    const next = await syncOnce(rebased, server.api, ctx)
    expect(next.status).toBe('synced')
    expect(server.rows.get('bella.com')!.review.approvedSig).toBe('second')
    expect(server.rows.get('bella.com')!.revision).toBe(2)
  })
  it('an unchanged business takes the sync result as is', async () => {
    const server = fakeServer([row('a.com', rev('server'), 5)])
    const snapshot = emptySync()
    const out = await syncOnce(snapshot, server.api, ctx)
    expect(rebaseAfterSync(out.state, snapshot, snapshot).meta['a.com']).toEqual({ revision: 5, dirty: false })
  })
})

describe('one browser, more than one account', () => {
  const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
  const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }
  const photo = { url: 'https://a.test/x.jpg', sourcePage: 'https://a.test/', refId: 'r1', label: 'x', reasons: [], category: 'product' }

  it('the first account to sign in claims what was chosen before anyone signed in', () => {
    const store = mem()
    expect(scopeApprovalsToAccount(A, store)).toBe('claimed')
    expect(scopeApprovalsToAccount(A, store)).toBe('same')
  })
  it('without an account tag nothing is claimed or moved', () => {
    const store = mem()
    expect(scopeApprovalsToAccount(null, store)).toBe('unverified')
    expect(scopeApprovalsToAccount('not-a-tag', store)).toBe('unverified')
  })
  const asAccount = (server: ReturnType<typeof fakeServer>, owner: string): ApprovalsApi => ({
    list: async () => { const r = await server.api.list(); return r.status === 'ok' ? { ...r, owner } : r },
    put: (items) => server.api.put(items),
  })
  const scopeFor = (store: ReturnType<typeof mem>) => (owner: string) => (scopeApprovalsToAccount(owner, store) === 'switched' ? loadSync(store) : null)

  it('account B never sees or uploads the choices account A left on this browser, and A gets them back', async () => {
    const store = mem()
    scopeApprovalsToAccount(A, store)
    // A chooses while the server is unreachable: a photo swap and a plan approval, both unsent.
    saveSync(markChanged(emptySync(), 'bella.com', { approvedSig: 'sigA', approvedAt: '2026-12-10T10:00:00.000Z', overrides: { logo: photo } }), store)
    expect(Object.keys(loadSync(store).reviews)).toEqual(['bella.com'])

    // B signs in on this browser and syncs: nothing of A's is pushed, and B's state holds none of it.
    const serverB = fakeServer()
    const outB = await syncOnce(loadSync(store), asAccount(serverB, B), { ...ctx, scope: scopeFor(store) })
    expect(serverB.calls.put).toBe(0)
    expect(serverB.rows.size).toBe(0)
    expect(outB.state.reviews).toEqual({})
    expect(pendingHosts(outB.state)).toEqual([])

    // B chooses something of their own; then A signs back in and finds their own unsent choice again, not B's.
    saveSync(markChanged(outB.state, 'oak.com', rev('sigB')), store)
    const serverA = fakeServer()
    const outA = await syncOnce(loadSync(store), asAccount(serverA, A), { ...ctx, scope: scopeFor(store) })
    expect(Object.keys(outA.state.reviews)).toEqual(['bella.com'])
    expect(serverA.rows.has('oak.com')).toBe(false)
    expect(serverA.rows.get('bella.com')?.review.overrides?.logo?.url).toBe('https://a.test/x.jpg')
  })

  it('an open conflict stays with the account it belongs to', async () => {
    const store = mem()
    scopeApprovalsToAccount(A, store)
    const conflicted: SyncState = { ...markChanged(emptySync(), 'bella.com', rev('mine')), conflicts: { 'bella.com': { host: 'bella.com', mine: rev('mine'), theirs: rev('theirs'), theirsRevision: 3, theirsUpdatedAt: '', theirsApproved: true, theirsDeleted: false } } }
    saveSync(conflicted, store)
    const outB = await syncOnce(loadSync(store), asAccount(fakeServer(), B), { ...ctx, scope: scopeFor(store) })
    expect(outB.state.conflicts).toEqual({})
    expect(outB.status).toBe('synced')
  })

  it('a switch that fails part way puts every key back, and a retry still saves the previous account\'s own choices', () => {
    const store = mem()
    scopeApprovalsToAccount(A, store)
    saveSync(markChanged(emptySync(), 'bella.com', rev('sigA')), store)
    let failStamp = true
    const flaky = { ...store, setItem: (k: string, v: string) => { if (failStamp && k.endsWith('owner.v1') && v === B) throw new Error('quota'); store.setItem(k, v) } }
    expect(scopeApprovalsToAccount(B, flaky)).toBe('unverified')
    expect(Object.keys(loadSync(store).reviews)).toEqual(['bella.com']) // still A's, not B's empty copy
    failStamp = false
    expect(scopeApprovalsToAccount(B, flaky)).toBe('switched')
    expect(loadSync(store).reviews).toEqual({})
    expect(scopeApprovalsToAccount(A, flaky)).toBe('switched')
    expect(Object.keys(loadSync(store).reviews)).toEqual(['bella.com']) // A's choices came back from the aside copy
  })
  it('the same account keeps its own unsent choices and pushes them', async () => {
    const store = mem()
    scopeApprovalsToAccount(A, store)
    saveSync(markChanged(emptySync(), 'bella.com', rev('sigA')), store)
    const server = fakeServer()
    const out = await syncOnce(loadSync(store), asAccount(server, A), { ...ctx, scope: scopeFor(store) })
    expect(server.rows.get('bella.com')?.review.approvedSig).toBe('sigA')
    expect(out.status).toBe('synced')
  })

  it('the account tag from the server reaches the sync', async () => {
    const res = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as unknown as Response)
    const api = createApprovalsApi(() => res({ ok: true, owner: B, approvals: [] }))
    expect(await api.list()).toEqual({ status: 'ok', approvals: [], owner: B })
    const old = createApprovalsApi(() => res({ ok: true, approvals: [] }))
    expect(await old.list()).toEqual({ status: 'ok', approvals: [], owner: null })
  })
})

describe('an approval keeps the context it was made in', () => {
  const planA = { headline: 'Video A plan' }
  const videoA = { id: 'vA', title: 'Video A', roles: ['logo'] }
  const madeInA: PendingContext = { campaignId: 'campA', sourceVideo: videoA, plan: planA }

  it('an approval made offline for video A is uploaded for video A, not for the video open when the retry runs', async () => {
    const server = fakeServer()
    server.setDown(true)
    const offline = await syncOnce(markChanged(emptySync(), 'bella.com', rev('x'), madeInA), server.api, { campaignId: 'campA', sourceVideo: videoA, plans: { 'bella.com': planA } })
    expect(offline.status).toBe('offline')
    server.setDown(false)
    // The person has since opened another campaign and chosen another video.
    const moved: SyncContext = { campaignId: 'campB', sourceVideo: { id: 'vB', title: 'Video B', roles: [] }, plans: { 'bella.com': { headline: 'Video B plan' } } }
    const back = await syncOnce(offline.state, server.api, moved)
    expect(back.status).toBe('synced')
    const sent = server.calls.items.at(-1)![0]
    expect(sent.campaignId).toBe('campA')
    expect(sent.sourceVideo?.id).toBe('vA')
    expect(sent.plan).toEqual(planA)
  })

  it('a business that is no longer on screen keeps its approved plan instead of uploading none', async () => {
    const server = fakeServer()
    const out = await syncOnce(markChanged(emptySync(), 'gone.com', rev('x'), madeInA), server.api, { campaignId: 'campB', sourceVideo: null, plans: {} })
    expect(out.status).toBe('synced')
    expect(server.calls.items[0][0].plan).toEqual(planA)
  })

  it('an approval with no captured context still uses the panel\'s current one', async () => {
    const server = fakeServer()
    await syncOnce(markChanged(emptySync(), 'bella.com', rev('x')), server.api, { campaignId: 'campB', sourceVideo: null, plans: { 'bella.com': { headline: 'now' } } })
    const sent = server.calls.items[0][0]
    expect(sent.campaignId).toBe('campB')
    expect(sent.plan).toEqual({ headline: 'now' })
  })

  it('the captured context is dropped once the server accepts the approval', async () => {
    const server = fakeServer()
    const out = await syncOnce(markChanged(emptySync(), 'bella.com', rev('x'), madeInA), server.api, ctx)
    expect(out.state.meta['bella.com']).toEqual({ revision: 1, dirty: false })
  })

  it('survives a reload, and a damaged stored context is discarded', () => {
    const m = new Map<string, string>()
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
    saveSync(markChanged(emptySync(), 'bella.com', rev('x'), madeInA), store)
    expect(loadSync(store).meta['bella.com'].ctx).toEqual(madeInA)
    const meta = JSON.parse(m.get('personalization.bulkApprovals.meta.v1')!)
    meta['bella.com'].ctx = { campaignId: 42, sourceVideo: 'nope', plan: [] }
    m.set('personalization.bulkApprovals.meta.v1', JSON.stringify(meta))
    const back = loadSync(store)
    expect(back.meta['bella.com'].dirty).toBe(true)
    expect(back.meta['bella.com'].ctx).toBeUndefined()
  })

  it('a newer change made while a sync was running keeps its own context', () => {
    const snapshot = markChanged(emptySync(), 'bella.com', rev('one'), madeInA)
    const ctxB: PendingContext = { campaignId: 'campB', sourceVideo: null, plan: null }
    const current = markChanged(snapshot, 'bella.com', rev('two'), ctxB)
    const result = applyPutOutcomes(snapshot, [{ host: 'bella.com', result: 'ok', current: row('bella.com', rev('one'), 1) }])
    const rebased = rebaseAfterSync(result, snapshot, current)
    expect(rebased.meta['bella.com'].dirty).toBe(true)
    expect(rebased.meta['bella.com'].ctx).toEqual(ctxB)
  })

  it('choosing "keep mine" keeps the context for the next push', () => {
    const conflicted = applyServerList(markChanged(emptySync(), 'bella.com', rev('mine'), madeInA), [row('bella.com', rev('theirs'), 3)])
    const kept = resolveConflict(conflicted, 'bella.com', 'mine')
    expect(kept.meta['bella.com'].ctx).toEqual(madeInA)
  })
})

describe('the plan kept with a pending approval follows the panel after a photo swap', () => {
  const video = { id: 'vA', title: 'Video A', roles: ['logo'] }
  const before = { signature: 'sig-before', slots: [{ key: 'product-1', refId: 'old' }] }
  const after = { signature: 'sig-after', slots: [{ key: 'product-1', refId: 'new' }] }
  const captured = (): SyncState => markChanged(emptySync(), 'bella.com', rev('x'), { campaignId: 'campA', sourceVideo: video, plan: before })
  const now = (over: Partial<{ campaignId: string; sourceVideo: typeof video | null; plans: Record<string, Record<string, unknown> | null> }> = {}) => ({ campaignId: 'campA', sourceVideo: video, plans: { 'bella.com': after }, ...over })

  it('takes the plan now on screen when the campaign and video are the same', () => {
    const out = refreshPendingPlans(captured(), now())
    expect(out.meta['bella.com'].ctx?.plan).toEqual(after)
    expect(out.meta['bella.com'].dirty).toBe(true)
  })
  it('uploads the plan after the swap, not the one captured during the click', async () => {
    const server = fakeServer()
    const out = await syncOnce(refreshPendingPlans(captured(), now()), server.api, { campaignId: 'campA', sourceVideo: video, plans: { 'bella.com': after } })
    expect(out.status).toBe('synced')
    expect(server.calls.items[0][0].plan).toEqual(after)
  })
  it('leaves an approval made for another campaign or another video with the plan it was captured with', () => {
    expect(refreshPendingPlans(captured(), now({ campaignId: 'campB' })).meta['bella.com'].ctx?.plan).toEqual(before)
    expect(refreshPendingPlans(captured(), now({ sourceVideo: { id: 'vB', title: 'Video B', roles: [] } })).meta['bella.com'].ctx?.plan).toEqual(before)
    expect(refreshPendingPlans(captured(), now({ sourceVideo: null })).meta['bella.com'].ctx?.plan).toEqual(before)
  })
  it('keeps the captured plan for a business that is not on screen or has no plan now', () => {
    expect(refreshPendingPlans(captured(), now({ plans: {} })).meta['bella.com'].ctx?.plan).toEqual(before)
    expect(refreshPendingPlans(captured(), now({ plans: { 'bella.com': null } })).meta['bella.com'].ctx?.plan).toEqual(before)
  })
  it('does not touch an approval the server already accepted', () => {
    const accepted: SyncState = { ...captured(), meta: { 'bella.com': { revision: 1, dirty: false } } }
    expect(refreshPendingPlans(accepted, now())).toBe(accepted)
  })
  it('returns the very same state when the plan has not changed, so it cannot loop after every render', () => {
    const state = captured()
    expect(refreshPendingPlans(state, now({ plans: { 'bella.com': { ...before } } }))).toBe(state)
    const once = refreshPendingPlans(state, now())
    expect(refreshPendingPlans(once, now())).toBe(once)
  })
})
