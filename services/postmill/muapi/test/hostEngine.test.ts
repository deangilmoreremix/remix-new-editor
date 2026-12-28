/**
 * Delegation test against the host's REAL publish orchestrator and payload builder (whichever this repo has):
 *   OpenHiggsBolt src/shared/api/*  |  remix src/features/personalization/shared/api/*
 * Only the MuAPI submit/poll functions are fakes (injected, as the orchestrator's own `deps` seam intends).
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { InMemoryKeyValueStore, MuapiPublishService, createPublishEngineFromExisting, type PublishEngine } from '../src'
import { FakeClock, hostPublishModules, importFile } from './helpers'
import { VIDEO, content, humanApproval } from './publishHelpers'

const host = hostPublishModules()
const ui = { source: 'publish_now_ui' }

describe.skipIf(!host)('createPublishEngineFromExisting over the host orchestrator', () => {
  let publishOne: any
  let buildPublishPayload: any
  beforeAll(async () => {
    publishOne = (await importFile(host!.orchestrator)).publishOne
    buildPublishPayload = (await importFile(host!.payloads)).buildPublishPayload
  })

  const dest = { id: 'd', platform: 'youtube' as const, accountId: '101', enabled: true }
  const asset = { type: 'video' as const, url: VIDEO }
  const copy = { master: 'hi', platforms: { youtube: { title: 'T' } }, title: 'T', variants: [] }

  function make(opts: { submit?: (payload: any) => any; poll?: (key: string, id: string) => any; apiKey?: string; thumb?: boolean } = {}) {
    const calls = { submit: [] as any[], poll: [] as string[] }
    const submit = async (_k: string, payload: any) => {
      calls.submit.push(payload)
      return (opts.submit ?? (() => ({ request_id: 'r1' })))(payload)
    }
    const deps = {
      publish: Object.fromEntries(['youtube', 'instagram', 'tiktok', 'facebook', 'linkedin', 'pinterest', 'threads', 'x'].map((p) => [p, submit])),
      poll: async (k: string, id: string) => {
        calls.poll.push(id)
        return (opts.poll ?? (() => ({ output: { url: 'https://www.youtube.com/watch?v=abcdefghijk' } })))(k, id)
      },
    }
    const engine = createPublishEngineFromExisting({ publishOne, buildPublishPayload, deps, getApiKey: () => opts.apiKey ?? 'key-1' })
    return { engine, calls }
  }
  const run = (engine: PublishEngine, extra: Record<string, unknown> = {}) => engine.publish({ destination: dest, asset, copy: copy as any, ...extra })
  const httpErr = (status: number) => Object.assign(new Error(`http ${status}`), { response: { status } })

  it('published: carries the url and the YouTube video id as the external id', async () => {
    const { engine, calls } = make()
    const out = await run(engine)
    expect(out).toMatchObject({ kind: 'published', requestId: 'r1', url: 'https://www.youtube.com/watch?v=abcdefghijk', externalId: 'abcdefghijk' })
    expect(calls.submit).toHaveLength(1)
    expect(calls.submit[0]).toMatchObject({ account_id: 101, media_url: VIDEO, title: 'T' }) // built by the host's own payload builder
  })
  it('reports the request id as soon as MuAPI accepts (before polling finishes)', async () => {
    const { engine } = make()
    const seen: string[] = []
    await run(engine, { onSubmitted: (id: string) => seen.push(id) })
    expect(seen).toEqual(['r1'])
  })
  it('an HTTP 4xx from MuAPI is a definitive rejection', async () => {
    for (const status of [400, 402, 404, 409, 422, 429]) {
      const { engine } = make({ submit: () => { throw httpErr(status) } })
      expect((await run(engine)).kind, String(status)).toBe('rejected')
    }
  })
  it('a 5xx, 408, dropped connection or an answer without a request id may be live: indeterminate', async () => {
    for (const fail of [() => { throw httpErr(500) }, () => { throw httpErr(503) }, () => { throw httpErr(408) }, () => { throw new Error('socket hang up') }, () => ({})]) {
      const { engine } = make({ submit: fail })
      expect((await run(engine)).kind).toBe('indeterminate')
    }
  })
  it('a polling failure after MuAPI accepted it is accepted_unconfirmed with the request id (never "failed")', async () => {
    const { engine } = make({ poll: () => { throw new Error('network blip') } })
    expect(await run(engine)).toMatchObject({ kind: 'accepted_unconfirmed', requestId: 'r1' })
  })
  it('a platform rejection found while polling is definitive, and keeps the id for the record', async () => {
    const { engine } = make({ poll: () => { throw Object.assign(new Error('platform said no'), { isRejected: true }) } })
    expect(await run(engine)).toMatchObject({ kind: 'rejected', requestId: 'r1', error: expect.stringMatching(/./) })
  })
  it('validation failures and a missing key never reach MuAPI', async () => {
    const noKey = make({ apiKey: '' })
    expect((await run(noKey.engine)).kind).toBe('rejected')
    expect(noKey.calls.submit).toHaveLength(0)
    const bad = make()
    const out = await bad.engine.publish({ destination: dest, asset: { type: 'video', url: 'http://localhost/v.mp4' }, copy: copy as any })
    expect(out.kind).toBe('rejected')
    expect(bad.calls.submit).toHaveLength(0)
  })
  it('resume only re-checks the existing request and never submits', async () => {
    const ok = make()
    expect(await run(ok.engine, { resumeRequestId: 'r9' })).toMatchObject({ kind: 'published', requestId: 'r9' })
    expect(ok.calls.submit).toHaveLength(0)
    expect(ok.calls.poll).toEqual(['r9'])
    const blip = make({ poll: () => { throw new Error('blip') } })
    expect(await run(blip.engine, { resumeRequestId: 'r9' })).toMatchObject({ kind: 'accepted_unconfirmed', requestId: 'r9' })
    const rej = make({ poll: () => { throw Object.assign(new Error('no'), { isRejected: true }) } })
    expect((await run(rej.engine, { resumeRequestId: 'r9' })).kind).toBe('rejected')
    expect(blip.calls.submit.length + rej.calls.submit.length).toBe(0)
  })
  it('validate() is the host payload builder (limits, public urls, media kinds)', () => {
    const { engine } = make()
    expect(engine.validate({ destination: dest, asset, copy: copy as any }).errors).toEqual([])
    expect(engine.validate({ destination: dest, asset: { type: 'video', url: 'blob:abc' }, copy: copy as any }).errors.join(' ')).toMatch(/public https link/)
    expect(engine.validate({ destination: dest, asset, copy: { ...copy, platforms: { youtube: { title: 'x'.repeat(101) } }, title: 'x'.repeat(101) } as any }).errors.join(' ')).toMatch(/limit is 100/)
    expect(engine.validate({ destination: { ...dest, platform: 'x' as const }, asset, copy: { master: 'y'.repeat(300), platforms: {} } as any }).errors.join(' ')).toMatch(/limit is 280/)
  })

  it('end to end through the service: indeterminate becomes uncertain and is never re-sent; unconfirmed is rechecked', async () => {
    const clock = new FakeClock()
    const { engine, calls } = make({ submit: () => { throw httpErr(504) } })
    const service = new MuapiPublishService({ store: new InMemoryKeyValueStore(), engine, requireDiscoveredAccounts: false, clock })
    const c = content()
    const approval = humanApproval(c, clock)
    expect((await service.publishNow({ content: c, approval, trigger: ui })).results[0].status).toBe('uncertain')
    expect((await service.publishNow({ content: c, approval, trigger: ui })).results[0].status).toBe('blocked')
    expect(calls.submit).toHaveLength(1)

    const c2 = content({ postId: 'post-2' })
    let polls = 0
    const e2 = make({ poll: () => { if (++polls === 1) throw new Error('blip'); return { output: { url: 'https://www.youtube.com/watch?v=abcdefghijk' } } } })
    const s2 = new MuapiPublishService({ store: new InMemoryKeyValueStore(), engine: e2.engine, requireDiscoveredAccounts: false, clock })
    const r = await s2.publishNow({ content: c2, approval: humanApproval(c2, clock), trigger: ui })
    expect(r.results[0]).toMatchObject({ status: 'uncertain', requestId: 'r1' })
    expect(await s2.reconcile({ content: c2, platform: 'youtube', accountId: '101' })).toMatchObject({ status: 'published', externalId: 'abcdefghijk' })
    expect(e2.calls.submit).toHaveLength(1)
  })
})

describe('host orchestrator availability', () => {
  it('reports which host modules were exercised', () => {
    // Not a pass/fail on content: it documents (in test output) whether the real-orchestrator suite ran in this repo.
    expect(host === null || typeof host.orchestrator === 'string').toBe(true)
  })
})
