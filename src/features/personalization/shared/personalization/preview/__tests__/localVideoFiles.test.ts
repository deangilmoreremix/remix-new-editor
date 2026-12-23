// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blobUrlIsLive, isBlobUrl, localVideoCount, missingLocalVideoMessage, prepareLocalVideoLayers, registerLocalVideo, releaseLocalVideos } from '../localVideoFiles'
import { defaultVideoLayer } from '../videoLayers'
import type { PreviewInputProps } from '../types'

const live = new Set<string>()
let n = 0
function stubUrls() {
  Object.assign(URL, {
    createObjectURL: vi.fn(() => { const u = `blob:http://x/${++n}`; live.add(u); return u }),
    revokeObjectURL: vi.fn((u: string) => { live.delete(u) }),
  })
  vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: live.has(u), body: { cancel: async () => {} } })))
}
const props = (layers: ReturnType<typeof defaultVideoLayer>[]) => ({ settings: { videoLayers: layers } } as unknown as PreviewInputProps)
const file = () => new File([new Uint8Array(4)], 'presenter.mp4', { type: 'video/mp4' })

afterEach(() => { releaseLocalVideos(); live.clear(); vi.unstubAllGlobals() })

describe('local video files for export', () => {
  it('recognises blob addresses only', () => {
    expect(isBlobUrl('blob:http://x/1')).toBe(true)
    expect(isBlobUrl('https://x/a.mp4')).toBe(false)
  })

  it('a live blob URL is used as it is and nothing extra is made', async () => {
    stubUrls()
    const url = registerLocalVideo(file())
    const p = props([defaultVideoLayer('videolayer-1', 'presenter.mp4', url)])
    const r = await prepareLocalVideoLayers(p)
    expect(r.props).toBe(p)
    expect(r.missing).toEqual([])
    expect(live.size).toBe(1)
  })

  it('a revoked URL is re-made from the kept file for the export and revoked afterwards (no leak)', async () => {
    stubUrls()
    const url = registerLocalVideo(file())
    URL.revokeObjectURL(url)
    expect(await blobUrlIsLive(url)).toBe(false)
    const p = props([defaultVideoLayer('videolayer-1', 'presenter.mp4', url)])
    const r = await prepareLocalVideoLayers(p)
    const fresh = r.props.settings.videoLayers![0].src
    expect(fresh).not.toBe(url)
    expect(live.has(fresh)).toBe(true)
    expect(r.missing).toEqual([])
    r.cleanup(); r.cleanup()
    expect(live.has(fresh)).toBe(false)
    expect(live.size).toBe(0)
  })

  it('a dead URL whose file is unknown (project restored in a new tab) is reported by name', async () => {
    stubUrls()
    const r = await prepareLocalVideoLayers(props([defaultVideoLayer('videolayer-1', 'presenter.mp4', 'blob:http://old/zzz')]))
    expect(r.missing).toEqual(['presenter.mp4'])
    expect(missingLocalVideoMessage(r.missing)).toMatch(/presenter\.mp4.*no longer available/)
  })

  it('projects without blob layers are untouched and make no requests', async () => {
    stubUrls()
    const p = props([defaultVideoLayer('videolayer-1', 'a.mp4', 'https://x/a.mp4')])
    const r = await prepareLocalVideoLayers(p)
    expect(r.props).toBe(p)
    expect((fetch as unknown as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled()
  })

  it('releaseLocalVideos frees every remembered URL', () => {
    stubUrls()
    registerLocalVideo(file()); registerLocalVideo(file())
    expect(localVideoCount()).toBe(2)
    expect(releaseLocalVideos()).toBe(2)
    expect(live.size).toBe(0)
    expect(localVideoCount()).toBe(0)
  })
})
