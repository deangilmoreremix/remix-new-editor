import { describe, expect, it } from 'vitest'
import { OPEN_RECORD_DEAD_AFTER_MS, createSpendSettler } from '../bulkSpendSettle'

const ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const ID2 = 'b1b2c3d4e5f60718293a4b5c6d7e8f90'
const memoryStorage = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, raw: m } }
function server(answer: (body: { release: { authorizationId: string; spentUsd: number } }) => { status: number }) {
  const calls: Array<{ authorizationId: string; spentUsd: number; auth: string | null }> = []
  const fetchImpl = (async (_url: string, init: { body: string; headers: Record<string, string> }) => {
    const body = JSON.parse(init.body)
    calls.push({ ...body.release, auth: init.headers.Authorization ?? null })
    const { status } = answer(body)
    return { ok: status >= 200 && status < 300, status, json: async () => ({}) } as Response
  }) as unknown as typeof fetch
  return { calls, fetchImpl }
}
const mk = (answer: Parameters<typeof server>[0], storage = memoryStorage(), t = { now: 1_000_000 }) => {
  const s = server(answer)
  const settler = createSpendSettler({ endpoint: '/api/postmill/bridge-token', getSessionToken: async () => 'sess', fetchImpl: s.fetchImpl, storage, now: () => t.now })
  return { settler, storage, t, ...s }
}

describe('createSpendSettler', () => {
  it('finish closes the authorization and sends what was charged (written before each call), with the session', async () => {
    const m = mk(() => ({ status: 200 }))
    m.settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    m.settler.begin(ID)
    m.settler.charge(ID, 0.1)
    m.settler.charge(ID, 0.1)
    expect(m.settler.isClosed(ID)).toBe(false)
    await m.settler.finish(ID)
    expect(m.settler.isClosed(ID)).toBe(false) // a settled record is gone; the generate hook closes through its own flag first
    expect(m.calls).toEqual([{ authorizationId: ID, spentUsd: 0.2, auth: 'Bearer sess' }])
    expect(m.settler.records()).toEqual([])
  })

  it('stays recorded (closed, charges kept) when the server is down, and a later flush settles it exactly once', async () => {
    let down = true
    const m = mk(() => ({ status: down ? 503 : 200 }))
    m.settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    m.settler.charge(ID, 0.3)
    await m.settler.finish(ID)
    expect(m.settler.records()).toEqual([expect.objectContaining({ id: ID, spentUsd: 0.3, closed: true })])
    expect(m.settler.isClosed(ID)).toBe(true)
    down = false
    await m.settler.flush()
    await m.settler.flush()
    expect(m.calls.filter((c) => c.spentUsd === 0.3)).toHaveLength(2) // one failed attempt, one that worked; the record is gone after that
    expect(m.settler.records()).toEqual([])
  })

  it('survives a page reload: the record, with its write-ahead charges, is read back from storage and settled once its token is dead', async () => {
    const storage = memoryStorage()
    const t = { now: 5_000_000 }
    const first = mk(() => ({ status: 200 }), storage, t)
    first.settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    first.settler.begin(ID)
    first.settler.charge(ID, 0.1) // a request was in flight when the page reloaded
    const second = mk(() => ({ status: 200 }), storage, t)
    await second.settler.flush() // the token (10 min) may still be usable: nothing is sent yet
    expect(second.calls).toHaveLength(0)
    t.now += OPEN_RECORD_DEAD_AFTER_MS + 1
    await second.settler.flush()
    expect(second.calls).toEqual([{ authorizationId: ID, spentUsd: 0.1, auth: 'Bearer sess' }])
    expect(second.settler.records()).toEqual([])
  })

  it('a timer flush leaves a run that is still going alone, however old the token is', async () => {
    const m = mk(() => ({ status: 200 }))
    m.settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    m.settler.begin(ID)
    m.t.now += OPEN_RECORD_DEAD_AFTER_MS * 3
    await m.settler.flush()
    expect(m.calls).toHaveLength(0)
    m.settler.end(ID)
    await m.settler.flush()
    expect(m.calls).toHaveLength(1)
  })

  it('an abandoned authorization (nothing spent, dialog closed) is settled at zero once its token has expired', async () => {
    const m = mk(() => ({ status: 200 }))
    m.settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    await m.settler.flush()
    expect(m.calls).toHaveLength(0)
    m.t.now += OPEN_RECORD_DEAD_AFTER_MS + 1
    await m.settler.flush()
    expect(m.calls).toEqual([expect.objectContaining({ authorizationId: ID, spentUsd: 0 })])
  })

  it('drops a record the server will never accept (400 or 404) instead of retrying for ever, keeps it on 5xx', async () => {
    const m = mk((b) => ({ status: b.release.authorizationId === ID ? 404 : 500 }))
    m.settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    m.settler.open({ authorizationId: ID2, maxSpendUsd: 2 })
    await m.settler.finish(ID)
    await m.settler.finish(ID2)
    expect(m.settler.records().map((r) => r.id)).toEqual([ID2])
  })

  it('ignores bad ids, bad charges and unknown records; never throws on a broken storage or a failed fetch', async () => {
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    const settler = createSpendSettler({ endpoint: '/x', storage: broken, fetchImpl: (async () => { throw new Error('offline') }) as never })
    settler.open({ authorizationId: 'bad id!', maxSpendUsd: 2 })
    settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    settler.charge(ID, -1); settler.charge(ID, NaN); settler.charge('unknown-id-1234', 1)
    await settler.finish(ID)
    await settler.flush()
    expect(settler.records()).toEqual([expect.objectContaining({ id: ID, spentUsd: 0, closed: true })])
  })

  it('two flushes at once send one request per record', async () => {
    const m = mk(() => ({ status: 200 }))
    m.settler.open({ authorizationId: ID, maxSpendUsd: 2 })
    m.t.now += OPEN_RECORD_DEAD_AFTER_MS + 1
    await Promise.all([m.settler.flush(), m.settler.flush(), m.settler.flush()])
    expect(m.calls).toHaveLength(1)
  })
})
