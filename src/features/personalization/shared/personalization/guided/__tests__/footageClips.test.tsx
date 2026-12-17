// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({
  setPreviewVideo: vi.fn(), setApprovedFootage: vi.fn(), fit: vi.fn(), add: vi.fn(), update: vi.fn(), remove: vi.fn(),
  imp: vi.fn(), probe: vi.fn(), decode: vi.fn(), clips: [] as any[],
}))
vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({
    clientForm: { productService: '' }, previewVideo: null, setPreviewVideo: h.setPreviewVideo, approvedFootage: null, setApprovedFootage: h.setApprovedFootage,
    previewSettings: { width: 1920, height: 1080, fps: 30, durationInFrames: 300, clips: h.clips }, fitPreviewToVideo: h.fit,
    addPreviewClip: h.add, updatePreviewClip: h.update, removePreviewClip: h.remove,
  }),
}))
vi.mock('../../videoImport', async (orig) => ({ ...(await orig<typeof import('../../videoImport')>()), importVideo: h.imp, probeVideo: h.probe, checkDecoding: h.decode }))

import { DiscoveredVideosPanel } from '../DiscoveredVideosPanel'

const src = { source_url: 'https://shop.example/' }
const vid = (o: Record<string, unknown>) => ({ video_id: 'v-' + String(o.title).replace(/\W+/g, '-'), kind: 'direct', import_eligible: true, method: 'json-ld', confidence: 0.9, ...src, ...o })
const profile: any = {
  website: 'https://shop.example/', products: [{ name: 'Walnut desk', ...src }],
  video_items: [
    vid({ url: 'https://shop.example/m/desk.mp4', title: 'Walnut desk demonstration', purpose: 'product_demo', product: 'Walnut desk' }),
    vid({ url: 'https://shop.example/m/tour.mp4', title: 'Workshop tour', purpose: 'facility' }),
    vid({ url: 'https://shop.example/m/b-roll.mp4', title: 'Sawdust close-up', purpose: 'other' }),
    vid({ url: 'https://shop.example/m/intro.mp4', title: 'Meet us', purpose: 'promotional' }),
  ],
}
const rowOf = (title: RegExp) => screen.getAllByTestId('video-row').find((r) => title.test(r.textContent ?? ''))!
const ok = () => { h.imp.mockResolvedValue({ ok: true, blob: new Blob(['x']), objectUrl: 'blob:clip', bytes: 1 }); h.probe.mockResolvedValue({ playable: true, durationSeconds: 12, width: 1280, height: 720, hasAudio: true }); h.add.mockReturnValue(true); h.decode.mockResolvedValue({ supported: true, smooth: true, message: '' }) }
const withRights = (row: HTMLElement) => fireEvent.click(row.querySelector('[data-testid=video-rights]')!)

beforeEach(() => { Object.values(h).forEach((f) => typeof f === 'function' && (f as any).mockReset?.()); h.clips = []; URL.revokeObjectURL = vi.fn() })
afterEach(() => cleanup())

describe('placing discovered footage inside the video', () => {
  it('offers three placements per video, all locked until the right to use it is confirmed', () => {
    render(<DiscoveredVideosPanel profile={profile} />); fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = rowOf(/Walnut desk/)
    for (const m of ['pip', 'window', 'broll']) expect((row.querySelector(`[data-testid=video-add-${m}]`) as HTMLButtonElement).disabled).toBe(true)
    withRights(row)
    for (const m of ['pip', 'window', 'broll']) expect((row.querySelector(`[data-testid=video-add-${m}]`) as HTMLButtonElement).disabled).toBe(false)
  })

  it.each([['pip', 'picture-in-picture'], ['window', 'window'], ['broll', 'cut-in']])('"%s" brings the clip in as its own layer and leaves the source video alone', async (mode) => {
    ok(); render(<DiscoveredVideosPanel profile={profile} />); fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = rowOf(/Walnut desk/); withRights(row)
    await act(async () => { fireEvent.click(row.querySelector(`[data-testid=video-add-${mode}]`)!) })
    await waitFor(() => expect(h.add).toHaveBeenCalledTimes(1))
    expect(h.add).toHaveBeenCalledWith(expect.objectContaining({ mode, url: 'blob:clip', mediaUrl: 'https://shop.example/m/desk.mp4', title: 'Walnut desk demonstration', sourceUrl: 'https://shop.example/', volume: 0 }))
    expect(h.setPreviewVideo).not.toHaveBeenCalled(); expect(h.setApprovedFootage).not.toHaveBeenCalled(); expect(h.fit).not.toHaveBeenCalled()
  })

  it('a clip is never longer than the video it sits in', async () => {
    ok(); h.probe.mockResolvedValue({ playable: true, durationSeconds: 60, width: 1280, height: 720, hasAudio: false })
    render(<DiscoveredVideosPanel profile={profile} />); fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = rowOf(/Walnut desk/); withRights(row)
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-add-pip]')!) })
    const clip = h.add.mock.calls[0][0]
    expect(clip.startSec + clip.durationSec).toBeLessThanOrEqual(10.05)                                  // the video is 300 frames at 30 fps
  })

  it('says the clip limit is reached, releases the file and adds nothing', async () => {
    ok(); h.add.mockReturnValue(false)
    render(<DiscoveredVideosPanel profile={profile} />); fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = rowOf(/Walnut desk/); withRights(row)
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-add-window]')!) })
    expect((await screen.findByTestId('video-import-error')).textContent).toMatch(/holds up to 6 clips/)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:clip')
  })

  it('adds nothing when the website blocks the file or the browser cannot play it', async () => {
    h.imp.mockResolvedValueOnce({ ok: false, reason: 'blocked', message: 'This website does not allow its video to be copied from the browser. Use Upload.' })
    render(<DiscoveredVideosPanel profile={profile} />); fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = rowOf(/Walnut desk/); withRights(row)
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-add-pip]')!) })
    expect((await screen.findByTestId('video-import-error')).textContent).toMatch(/does not allow its video/)
    h.imp.mockResolvedValueOnce({ ok: true, blob: new Blob(['x']), objectUrl: 'blob:bad', bytes: 1 }); h.probe.mockResolvedValueOnce({ playable: false, hasAudio: null, message: 'This browser cannot play this video.' })
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-add-pip]')!) })
    await waitFor(() => expect(screen.getByTestId('video-import-error').textContent).toMatch(/cannot play/))
    expect(h.add).not.toHaveBeenCalled()
  })

  it('shows what the browser says about decoding it, and nothing when it is fine', async () => {
    ok(); h.decode.mockResolvedValue({ supported: true, smooth: false, message: 'This 1280×720 video may play unevenly in the preview on this device. The exported file is not affected.' })
    render(<DiscoveredVideosPanel profile={profile} />); fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = rowOf(/Walnut desk/); withRights(row)
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-add-pip]')!) })
    expect((await within(row).findByTestId('video-decode-note')).textContent).toMatch(/unevenly.*exported file is not affected/)
    const other = rowOf(/Meet us/); expect(within(other).queryByTestId('video-decode-note')).toBeNull()
  })
})

describe('the "Background footage" filter', () => {
  it('lists workshop and other business footage, not product demonstrations or promotions', () => {
    render(<DiscoveredVideosPanel profile={profile} />)
    fireEvent.click(screen.getByTestId('video-filter-background'))
    const t = screen.getAllByTestId('video-row').map((r) => r.textContent ?? '').join(' | ')
    expect(t).toMatch(/Workshop tour/); expect(t).toMatch(/Sawdust close-up/)
    expect(t).not.toMatch(/Walnut desk demonstration/); expect(t).not.toMatch(/Meet us/)
  })
})

describe('"Footage in your video"', () => {
  const clip = (o: Record<string, unknown> = {}) => ({ id: 'c1', url: 'blob:a', mediaUrl: 'https://shop.example/m/desk.mp4', title: 'Desk demo', mode: 'pip', startSec: 1, durationSec: 4, trimStartSec: 0, corner: 'bottom-right', sizePct: 30, volume: 0, ...o })
  it('is absent until a clip exists', () => {
    render(<DiscoveredVideosPanel profile={profile} />)
    expect(screen.queryByTestId('clips-panel')).toBeNull()
  })
  it('every control changes the clip through the provider, and Remove takes it out', () => {
    h.clips = [clip()]; render(<DiscoveredVideosPanel profile={profile} />)
    fireEvent.change(screen.getByTestId('clip-mode-c1'), { target: { value: 'window' } }); expect(h.update).toHaveBeenLastCalledWith('c1', { mode: 'window' })
    fireEvent.change(screen.getByTestId('clip-corner-c1'), { target: { value: 'top-left' } }); expect(h.update).toHaveBeenLastCalledWith('c1', { corner: 'top-left' })
    fireEvent.change(screen.getByTestId('clip-size-c1'), { target: { value: '55' } }); expect(h.update).toHaveBeenLastCalledWith('c1', { sizePct: 55 })
    fireEvent.change(screen.getByTestId('clip-start-c1'), { target: { value: '2.5' } }); expect(h.update).toHaveBeenLastCalledWith('c1', { startSec: 2.5 })
    fireEvent.change(screen.getByTestId('clip-duration-c1'), { target: { value: '3' } }); expect(h.update).toHaveBeenLastCalledWith('c1', { durationSec: 3 })
    fireEvent.change(screen.getByTestId('clip-trim-c1'), { target: { value: '1' } }); expect(h.update).toHaveBeenLastCalledWith('c1', { trimStartSec: 1 })
    fireEvent.change(screen.getByTestId('clip-volume-c1'), { target: { value: '0.5' } }); expect(h.update).toHaveBeenLastCalledWith('c1', { volume: 0.5 })
    fireEvent.click(screen.getByTestId('clip-remove-c1')); expect(h.remove).toHaveBeenCalledWith('c1')
  })
  it('a cut-in has no position or size to set, because it fills the frame', () => {
    h.clips = [clip({ mode: 'broll' })]; render(<DiscoveredVideosPanel profile={profile} />)
    expect(screen.queryByTestId('clip-corner-c1')).toBeNull(); expect(screen.queryByTestId('clip-size-c1')).toBeNull()
    expect(screen.getByTestId('clip-start-c1')).toBeTruthy()
  })
  it('keeps the settings of a clip whose file is gone and brings it back from the website address', async () => {
    h.clips = [clip({ url: '' })]; h.imp.mockResolvedValue({ ok: true, blob: new Blob(['x']), objectUrl: 'blob:again', bytes: 1 })
    render(<DiscoveredVideosPanel profile={profile} />)
    expect(screen.getByTestId('clip-bring-back-c1')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByTestId('clip-bring-back-c1')) })
    expect(h.imp).toHaveBeenCalledWith('https://shop.example/m/desk.mp4')
    await waitFor(() => expect(h.update).toHaveBeenCalledWith('c1', { url: 'blob:again' }))
  })
  it('says when a clip starts after the video ends or runs past it', () => {
    h.clips = [clip({ id: 'late', startSec: 12 }), clip({ id: 'long', startSec: 8, durationSec: 4 })]; render(<DiscoveredVideosPanel profile={profile} />)
    const text = screen.getAllByTestId('clip-problem').map((p) => p.textContent).join(' | ')
    expect(text).toMatch(/starts after your video ends/); expect(text).toMatch(/cut short/)
  })
})
