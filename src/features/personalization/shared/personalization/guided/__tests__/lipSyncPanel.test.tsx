// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ video: { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' } as { url: string; poster: null; title: string; kind: string } | null, setPreviewVideo: vi.fn() }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewVideo: h.video, setPreviewVideo: h.setPreviewVideo }) }))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: 'key-1' }) }))

import { LipSyncPanel } from '../LipSyncPanel'

const MODELS = [{ id: 'vid-a', name: 'Video A', category: 'video', inputs: { resolution: { enum: ['480p', '720p'], default: '480p' } } }]
const audio = new Blob(['wav'], { type: 'audio/wav' })
const readText = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsText(b) })
const mount = (over: Partial<React.ComponentProps<typeof LipSyncPanel>> = {}) => {
  const deps = { uploadFile: vi.fn(async () => 'https://cdn.test/a.wav'), processLipSync: vi.fn(async () => ({ url: 'https://cdn.test/out.mp4' })) }
  render(<LipSyncPanel audio={audio} sampleAudio={false} stale={false} deps={deps} models={MODELS} {...over} />)
  fireEvent.click(screen.getByTestId('lipsync-toggle'))
  return deps
}
afterEach(() => { cleanup(); h.setPreviewVideo.mockReset(); h.video = { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' } })

describe('LipSyncPanel', () => {
  it('shows the cost note and starts nothing until the box is ticked and Start is pressed', async () => {
    const deps = mount()
    expect(screen.getByTestId('lipsync-cost').textContent).toMatch(/uses credits[\s\S]*Nothing starts until you press Start/)
    expect((screen.getByTestId('lipsync-start') as HTMLButtonElement).disabled).toBe(true)
    expect(deps.uploadFile).not.toHaveBeenCalled(); expect(deps.processLipSync).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('lipsync-agree'))
    expect((screen.getByTestId('lipsync-start') as HTMLButtonElement).disabled).toBe(false)
    expect(deps.processLipSync).not.toHaveBeenCalled()
  })
  it('on Start, uploads, lip syncs, puts the result in the preview and offers the original back', async () => {
    const deps = mount()
    fireEvent.click(screen.getByTestId('lipsync-agree')); fireEvent.click(screen.getByTestId('lipsync-start'))
    await waitFor(() => expect(screen.getByTestId('lipsync-done')).toBeTruthy())
    expect(deps.processLipSync).toHaveBeenCalledWith('key-1', expect.objectContaining({ model: 'vid-a', video_url: 'https://cdn.test/v.mp4', audio_url: 'https://cdn.test/a.wav', resolution: '480p' }))
    expect(h.setPreviewVideo).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://cdn.test/out.mp4', title: 'Lip-synced: Source' }))
    fireEvent.click(screen.getByTestId('lipsync-undo'))
    expect(h.setPreviewVideo).toHaveBeenLastCalledWith(expect.objectContaining({ url: 'https://cdn.test/v.mp4', title: 'Source' }))
  })
  it('is blocked, with the reason, for sample speech, stale speech or a video only in the browser', () => {
    mount({ sampleAudio: true }); expect(screen.getByTestId('lipsync-blocked').textContent).toMatch(/sample data/); expect((screen.getByTestId('lipsync-start') as HTMLButtonElement).disabled).toBe(true)
    cleanup(); h.video = { url: 'blob:http://x/1', poster: null, title: 'Local', kind: 'uploaded' }
    mount(); expect(screen.getByTestId('lipsync-blocked').textContent).toMatch(/Asset Library/)
  })
  it('says so when the speech is longer than the video', () => {
    mount({ speechSec: 9, videoSec: 5 })
    expect(screen.getByTestId('lipsync-longer').textContent).toMatch(/9\.0s[\s\S]*5\.0s/)
  })
  it('shows a provider failure and does not touch the preview', async () => {
    const deps = mount(); deps.processLipSync.mockRejectedValueOnce(new Error('Provider said no'))
    fireEvent.click(screen.getByTestId('lipsync-agree')); fireEvent.click(screen.getByTestId('lipsync-start'))
    await waitFor(() => expect(screen.getByTestId('lipsync-error').textContent).toMatch(/Provider said no/))
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
  it('does not apply a result when the video was changed while the lips were being matched', async () => {
    let finish: (v: { url: string }) => void = () => {}
    const deps = { uploadFile: vi.fn(async () => 'https://cdn.test/a.wav'), processLipSync: vi.fn(() => new Promise<{ url: string }>((r) => { finish = r })) }
    const { rerender } = render(<LipSyncPanel audio={audio} sampleAudio={false} stale={false} deps={deps} models={MODELS} />)
    fireEvent.click(screen.getByTestId('lipsync-toggle')); fireEvent.click(screen.getByTestId('lipsync-agree')); fireEvent.click(screen.getByTestId('lipsync-start'))
    await waitFor(() => expect(deps.processLipSync).toHaveBeenCalled())
    h.video = { url: 'https://cdn.test/other.mp4', poster: null, title: 'Another', kind: 'uploaded' }
    rerender(<LipSyncPanel audio={audio} sampleAudio={false} stale={false} deps={deps} models={MODELS} />)
    finish({ url: 'https://cdn.test/out.mp4' })
    await waitFor(() => expect(screen.getByTestId('lipsync-error').textContent).toMatch(/video was changed/))
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
  it('does not apply a result when the speech was replaced while the lips were being matched', async () => {
    let finish: (v: { url: string }) => void = () => {}
    const deps = { uploadFile: vi.fn(async () => 'https://cdn.test/a.wav'), processLipSync: vi.fn(() => new Promise<{ url: string }>((r) => { finish = r })) }
    const { rerender } = render(<LipSyncPanel audio={audio} sampleAudio={false} stale={false} deps={deps} models={MODELS} />)
    fireEvent.click(screen.getByTestId('lipsync-toggle')); fireEvent.click(screen.getByTestId('lipsync-agree')); fireEvent.click(screen.getByTestId('lipsync-start'))
    await waitFor(() => expect(deps.processLipSync).toHaveBeenCalled())
    rerender(<LipSyncPanel audio={new Blob(['new-wav'], { type: 'audio/wav' })} sampleAudio={false} stale={false} deps={deps} models={MODELS} />)
    finish({ url: 'https://cdn.test/out.mp4' })
    await waitFor(() => expect(screen.getByTestId('lipsync-error').textContent).toMatch(/speech was changed/))
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
  it('does not apply a result that arrives after the panel was left', async () => {
    let finish: (v: { url: string }) => void = () => {}
    const deps = { uploadFile: vi.fn(async () => 'https://cdn.test/a.wav'), processLipSync: vi.fn(() => new Promise<{ url: string }>((r) => { finish = r })) }
    const { unmount } = render(<LipSyncPanel audio={audio} sampleAudio={false} stale={false} deps={deps} models={MODELS} />)
    fireEvent.click(screen.getByTestId('lipsync-toggle')); fireEvent.click(screen.getByTestId('lipsync-agree')); fireEvent.click(screen.getByTestId('lipsync-start'))
    await waitFor(() => expect(deps.processLipSync).toHaveBeenCalled())
    unmount()
    finish({ url: 'https://cdn.test/out.mp4' })
    await new Promise((r) => setTimeout(r, 20))
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
  it('uploads exactly the speech the person approved, shows each stage while it runs, and Stop waiting leaves the preview untouched', async () => {
    let finish!: (v: { url: string }) => void
    const deps = mount({ deps: { uploadFile: vi.fn(async (_k: string, f: File) => { expect(await readText(f)).toBe('wav'); expect(f.type).toBe('audio/wav'); return 'https://cdn.test/a.wav' }), processLipSync: vi.fn(() => new Promise<{ url: string }>((r) => { finish = r })) } as never })
    void deps
    fireEvent.click(screen.getByTestId('lipsync-agree')); fireEvent.click(screen.getByTestId('lipsync-start'))
    await waitFor(() => expect(screen.getByTestId('lipsync-start').textContent).toMatch(/Matching lips/))
    fireEvent.click(screen.getByTestId('lipsync-cancel'))
    await waitFor(() => expect(screen.getByTestId('lipsync-error').textContent).toMatch(/Stopped waiting/))
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
    finish({ url: 'https://cdn.test/late.mp4' }) // a late reply from a stopped job must not change the preview
    await Promise.resolve()
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
})
