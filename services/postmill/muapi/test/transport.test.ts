import { describe, expect, it } from 'vitest'
import {
  MuapiAuthError,
  MuapiHttpError,
  MuapiNetworkError,
  classifySubmitFailure,
  createDirectMuapiTransport,
  createProxyMuapiTransport,
  extractOutputUrls,
  extractRequestId,
  findStaticOutput,
  remoteState,
} from '../src/transport'

const caught = (p: Promise<unknown>): Promise<any> => p.then(() => undefined, (e) => e)
interface Seen {
  url: string
  init: { method?: string; headers?: Record<string, string>; body?: string }
}
const respond = (status: number, body: unknown) => async () => ({ ok: status < 400, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) })
function fetchSpy(handler: (url: string) => ReturnType<ReturnType<typeof respond>>) {
  const seen: Seen[] = []
  const fetch = async (url: string, init: Seen['init'] = {}) => {
    seen.push({ url, init })
    return handler(url)
  }
  return { fetch: fetch as any, seen }
}
const KEY = 'sk-test-SECRET-123'

describe('direct transport wire format (OpenHiggsBolt style)', () => {
  it('POSTs to /api/v1/<endpoint> with x-api-key and polls /predictions/<id>/result', async () => {
    const { fetch, seen } = fetchSpy(respond(200, { request_id: 'r1' }))
    const t = createDirectMuapiTransport({ getApiKey: () => KEY, fetch, baseUrl: 'https://api.muapi.ai/' })
    expect(await t.submit('/veo3.1-lite-image-to-video', { prompt: 'x' }, { purpose: 'image-to-video' })).toEqual({ request_id: 'r1' })
    await t.getResult('r 1')
    await t.getJson('social/ext/accounts?external_user_id=u1')
    expect(seen.map((s) => [s.init.method, s.url])).toEqual([
      ['POST', 'https://api.muapi.ai/api/v1/veo3.1-lite-image-to-video'],
      ['GET', 'https://api.muapi.ai/api/v1/predictions/r%201/result'],
      ['GET', 'https://api.muapi.ai/api/v1/social/ext/accounts?external_user_id=u1'],
    ])
    expect(seen[0].init.headers).toMatchObject({ 'x-api-key': KEY, 'Content-Type': 'application/json' })
    expect(JSON.parse(seen[0].init.body!)).toEqual({ prompt: 'x' })
    expect(t.supportsRemoteCancel).toBe(false)
  })
})

describe('proxy transport wire format (remix style)', () => {
  it('POSTs { endpoint, params, generationType, studioType } to the muapi-proxy for every call', async () => {
    const { fetch, seen } = fetchSpy(respond(200, { ok: 1 }))
    const t = createProxyMuapiTransport({ getApiKey: () => KEY, fetch, proxyUrl: '/functions/v1/muapi-proxy' })
    await t.submit('veo3.1-lite-image-to-video', { prompt: 'x' }, { purpose: 'image-to-video' })
    await t.submit('bytedance-seedream-image', { prompt: 'x' }, { purpose: 'text-to-image' })
    await t.submit('youtube-publish', { a: 1 }, { purpose: 'social' })
    await t.getResult('r1')
    await t.getJson('social/ext/accounts?external_user_id=u1')
    const bodies = seen.map((s) => JSON.parse(s.init.body!))
    expect(seen.every((s) => s.url === '/functions/v1/muapi-proxy' && s.init.method === 'POST' && s.init.headers!['x-api-key'] === KEY)).toBe(true)
    expect(bodies[0]).toEqual({ endpoint: 'veo3.1-lite-image-to-video', params: { prompt: 'x' }, generationType: 'i2v', studioType: 'video' })
    expect(bodies[1]).toMatchObject({ generationType: 'image', studioType: 'image' })
    expect(bodies[2]).toMatchObject({ endpoint: 'youtube-publish', generationType: 'social', studioType: 'social' })
    expect(bodies[3]).toEqual({ endpoint: 'predictions/r1/result', params: {}, generationType: 'poll' })
    expect(bodies[4]).toMatchObject({ endpoint: 'social/ext/accounts?external_user_id=u1', generationType: 'list' })
  })
})

describe('errors', () => {
  it('sends nothing when no key is configured', async () => {
    const { fetch, seen } = fetchSpy(respond(200, {}))
    const t = createDirectMuapiTransport({ getApiKey: () => '  ', fetch })
    await expect(t.submit('x', {})).rejects.toBeInstanceOf(MuapiAuthError)
    expect(seen).toHaveLength(0)
  })
  it('throws MuapiHttpError with the parsed body and never echoes the key', async () => {
    const { fetch } = fetchSpy(respond(402, { detail: `no credit for ${KEY}` }))
    const t = createDirectMuapiTransport({ getApiKey: () => KEY, fetch })
    const err = await caught(t.submit('x', {}))
    expect(err).toBeInstanceOf(MuapiHttpError)
    expect(err.status).toBe(402)
    expect(err.body).toMatchObject({ detail: expect.any(String) })
    expect(err.message).not.toContain(KEY)
    expect(err.message).toContain('[redacted]')
  })
  it('maps dropped connections, timeouts and aborts to MuapiNetworkError kinds (without the key)', async () => {
    const boom = createDirectMuapiTransport({ getApiKey: () => KEY, fetch: (async () => { throw new Error(`socket hang up ${KEY}`) }) as any })
    const e1 = await caught(boom.submit('x', {}))
    expect(e1).toBeInstanceOf(MuapiNetworkError)
    expect(e1.kind).toBe('network')
    expect(e1.message).not.toContain(KEY)

    const hang = createDirectMuapiTransport({
      getApiKey: () => KEY,
      timeoutMs: 20,
      fetch: ((_u: string, init: { signal: AbortSignal }) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as any,
    })
    expect((await caught(hang.submit('x', {}))).kind).toBe('timeout')

    const ctl = new AbortController()
    const waiting = createDirectMuapiTransport({
      getApiKey: () => KEY,
      fetch: ((_u: string, init: { signal: AbortSignal }) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as any,
    })
    const p = caught(waiting.submit('x', {}, { signal: ctl.signal }))
    ctl.abort()
    expect((await p).kind).toBe('aborted')
  })
  it('treats a 2xx non-JSON reply as a protocol error', async () => {
    const t = createDirectMuapiTransport({ getApiKey: () => KEY, fetch: fetchSpy(respond(200, '<html>')).fetch })
    expect((await caught(t.submit('x', {}))).kind).toBe('protocol')
  })
})

describe('classifySubmitFailure', () => {
  it('only HTTP 4xx (and a missing key) are definitive; everything else may have reached MuAPI', () => {
    expect(classifySubmitFailure(new MuapiAuthError())).toBe('rejected')
    expect(classifySubmitFailure(new MuapiHttpError(400, 'x'))).toBe('rejected')
    expect(classifySubmitFailure(new MuapiHttpError(402, 'x'))).toBe('rejected')
    expect(classifySubmitFailure(new MuapiHttpError(429, 'x'))).toBe('rejected')
    expect(classifySubmitFailure(new MuapiHttpError(408, 'x'))).toBe('indeterminate')
    expect(classifySubmitFailure(new MuapiHttpError(500, 'x'))).toBe('indeterminate')
    expect(classifySubmitFailure(new MuapiHttpError(504, 'x'))).toBe('indeterminate')
    expect(classifySubmitFailure(new MuapiNetworkError('timeout', 't'))).toBe('indeterminate')
    expect(classifySubmitFailure(new Error('weird'))).toBe('indeterminate')
  })
})

describe('result normalisation (same shapes the existing clients read)', () => {
  it('reads request ids, statuses and output urls from flat and wrapped replies', () => {
    expect(extractRequestId({ request_id: 'a' })).toBe('a')
    expect(extractRequestId({ data: { id: 'b' } })).toBe('b')
    expect(extractRequestId({})).toBeUndefined()
    expect(remoteState({ status: 'SUCCESS' }).state).toBe('completed')
    expect(remoteState({ data: { status: 'succeeded' } }).state).toBe('completed')
    expect(remoteState({ status: 'failed', error: 'bad' })).toEqual({ state: 'failed', error: 'bad' })
    expect(remoteState({ status: 'processing' }).state).toBe('pending')
    expect(extractOutputUrls({ outputs: ['https://a/1.mp4', { url: 'https://a/2.mp4' }], url: 'https://a/1.mp4' })).toEqual(['https://a/1.mp4', 'https://a/2.mp4'])
    expect(extractOutputUrls({ data: { video: { url: 'https://a/v.mp4' } } })).toEqual(['https://a/v.mp4'])
    expect(extractOutputUrls({ outputs: 'not a url' })).toEqual([])
  })
  it('detects placeholder/demo outputs', () => {
    expect(findStaticOutput(['https://cdn.muapi.ai/muapi/demo/x.mp4'])).toBeTruthy()
    expect(findStaticOutput(['https://cdn.muapi.ai/assets/real.mp4'])).toBeUndefined()
  })
})
