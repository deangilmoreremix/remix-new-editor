import { describe, expect, it, vi } from 'vitest'
import { importVideo, MAX_IMPORT_BYTES, probeVideo } from '../videoImport'

const stream = (chunks: Uint8Array[]) => new ReadableStream<Uint8Array>({ start(c) { for (const k of chunks) c.enqueue(k); c.close() } })
const reply = (body: Uint8Array[] | null, headers: Record<string, string> = { 'content-type': 'video/mp4' }, status = 200) =>
  (async () => new Response(body ? stream(body) : null, { status, headers })) as unknown as typeof fetch
const url = (b: Blob) => `blob:test-${b.size}`

describe('importVideo', () => {
  it('imports a plain https video and reports progress', async () => {
    const progress = vi.fn()
    const r = await importVideo('https://a.example/v.mp4', { fetchImpl: reply([new Uint8Array(10), new Uint8Array(5)], { 'content-type': 'video/mp4', 'content-length': '15' }), makeObjectUrl: url, onProgress: progress })
    expect(r).toMatchObject({ ok: true, bytes: 15, objectUrl: 'blob:test-15' })
    expect(progress).toHaveBeenLastCalledWith(1)
  })
  it('refuses non-https, a page that is not a video, and an oversize file before or while downloading', async () => {
    expect(await importVideo('http://a.example/v.mp4', { fetchImpl: reply([]) })).toMatchObject({ ok: false, reason: 'not_video' })
    expect(await importVideo('https://a.example/p', { fetchImpl: reply([new Uint8Array(1)], { 'content-type': 'text/html' }) })).toMatchObject({ ok: false, reason: 'not_video' })
    expect(await importVideo('https://a.example/v.mp4', { fetchImpl: reply([], { 'content-type': 'video/mp4', 'content-length': String(MAX_IMPORT_BYTES + 1) }) })).toMatchObject({ ok: false, reason: 'too_large' })
    expect(await importVideo('https://a.example/v.mp4', { maxBytes: 8, fetchImpl: reply([new Uint8Array(5), new Uint8Array(5)]) })).toMatchObject({ ok: false, reason: 'too_large' })
  })
  it('explains a refusal by the website (a blocked browser request) and never works around it', async () => {
    const blocked = (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    const r = await importVideo('https://a.example/v.mp4', { fetchImpl: blocked })
    expect(r).toMatchObject({ ok: false, reason: 'blocked' })
    expect((r as { message: string }).message).toMatch(/does not allow its video to be copied/)
    expect(await importVideo('https://a.example/v.mp4', { fetchImpl: reply(null, {}, 403) })).toMatchObject({ ok: false, reason: 'network' })
  })
  it('stops when cancelled', async () => {
    const aborted = (async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }) }) as unknown as typeof fetch
    expect(await importVideo('https://a.example/v.mp4', { fetchImpl: aborted })).toMatchObject({ ok: false, reason: 'aborted' })
  })
})

describe('probeVideo', () => {
  const fake = (): HTMLVideoElement => ({ duration: 12.5, videoWidth: 1280, videoHeight: 720, removeAttribute() {}, load() {}, set src(_v: string) { setTimeout(() => (this as any).onloadedmetadata?.(), 0) } } as any)
  it('reads duration and size from metadata', async () => {
    expect(await probeVideo('https://a.example/v.mp4', { create: fake })).toMatchObject({ playable: true, durationSeconds: 12.5, width: 1280, height: 720, hasAudio: null })
  })
  it('gives an actionable message for an unsupported or unavailable file, and when it never answers', async () => {
    const bad = (): HTMLVideoElement => ({ removeAttribute() {}, load() {}, set src(_v: string) { setTimeout(() => (this as any).onerror?.(), 0) } } as any)
    expect((await probeVideo('https://a.example/v.mov', { create: bad })).message).toMatch(/cannot play/)
    const never = (): HTMLVideoElement => ({ removeAttribute() {}, load() {}, set src(_v: string) {} } as any)
    expect((await probeVideo('https://a.example/v.mp4', { create: never, timeoutMs: 20 })).message).toMatch(/too long/)
  })
})
