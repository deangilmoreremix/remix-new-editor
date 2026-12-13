// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ video: { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' } as { url: string; poster: null; title: string; kind: string } | null, setPreviewVideo: vi.fn() }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewVideo: h.video, setPreviewVideo: h.setPreviewVideo }) }))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: 'key-1' }) }))

import { DubPanel } from '../DubPanel'
import { DUB_MODEL_ID, dubDisclosure, dubReadiness, estimateDub, runDub, DubCancelled } from '../../dubJob'

const LANGS = ['English', 'Spanish', 'French']
const mount = (over: Partial<React.ComponentProps<typeof DubPanel>> = {}, depsOver: Record<string, unknown> = {}) => {
  const deps = { processV2V: vi.fn(async () => ({ url: 'https://cdn.test/dub.mp4' })), estimateV2VCost: vi.fn(async () => ({ cost: 3, currency: 'USD' })), ...depsOver }
  render(<DubPanel deps={deps as never} languages={LANGS} {...over} />)
  fireEvent.click(screen.getByTestId('dub-toggle'))
  return deps
}
afterEach(() => { cleanup(); h.setPreviewVideo.mockReset(); h.video = { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' } })

describe('dubJob rules', () => {
  const base = { videoUrl: 'https://cdn.test/v.mp4', hasKey: true, language: 'Spanish', languages: LANGS }
  it('is ready only with a public video, a listed language, a key and a video within the provider limit', () => {
    expect(dubReadiness(base).ok).toBe(true)
    expect(dubReadiness({ ...base, videoUrl: null })).toMatchObject({ ok: false })
    expect(dubReadiness({ ...base, videoUrl: 'blob:http://x/1' })).toMatchObject({ ok: false, reason: expect.stringMatching(/Asset Library/) })
    expect(dubReadiness({ ...base, language: 'Klingon' })).toMatchObject({ ok: false })
    expect(dubReadiness({ ...base, hasKey: false })).toMatchObject({ ok: false, reason: expect.stringMatching(/MuAPI key/) })
    expect(dubReadiness({ ...base, videoSec: 121 })).toMatchObject({ ok: false, reason: expect.stringMatching(/120 seconds/) })
    expect(dubReadiness({ ...base, videoSec: 120 }).ok).toBe(true)
  })
  it('the note shows a figure only when the provider priced it, and never invents one', () => {
    expect(dubDisclosure('Spanish', { cost: 3, currency: 'USD' })).toMatch(/estimates 3 USD/)
    expect(dubDisclosure('Spanish', null)).toMatch(/provider sets the price/)
    expect(dubDisclosure('Spanish', null)).not.toMatch(/\d+ (USD|EUR)/)
    expect(dubDisclosure('Spanish', null)).toMatch(/Nothing starts until you press Start/)
  })
  it('sends the translate model the video and the language, and returns the dubbed address', async () => {
    const processV2V = vi.fn(async () => ({ url: 'https://cdn.test/dub.mp4' }))
    expect(await runDub({ processV2V }, { apiKey: 'k', videoUrl: 'https://cdn.test/v.mp4', language: 'French', languages: LANGS })).toEqual({ url: 'https://cdn.test/dub.mp4' })
    expect(processV2V).toHaveBeenCalledWith('k', { model: DUB_MODEL_ID, video_url: 'https://cdn.test/v.mp4', options: { language: 'French' } })
  })
  it('refuses a non-https video, an unlisted language and a reply with no video, before or without charging', async () => {
    const processV2V = vi.fn(async () => ({ url: 'https://cdn.test/dub.mp4' }))
    await expect(runDub({ processV2V }, { apiKey: 'k', videoUrl: 'http://x/v.mp4', language: 'French', languages: LANGS })).rejects.toThrow(/https/)
    await expect(runDub({ processV2V }, { apiKey: 'k', videoUrl: 'https://x/v.mp4', language: 'Klingon', languages: LANGS })).rejects.toThrow(/list/)
    expect(processV2V).not.toHaveBeenCalled()
    await expect(runDub({ processV2V: vi.fn(async () => ({})) }, { apiKey: 'k', videoUrl: 'https://x/v.mp4', language: 'French', languages: LANGS })).rejects.toThrow(/did not return a video/)
  })
  it('stopping rejects at once with DubCancelled', async () => {
    const ctl = new AbortController()
    const p = runDub({ processV2V: () => new Promise(() => undefined) }, { apiKey: 'k', videoUrl: 'https://x/v.mp4', language: 'French', languages: LANGS, signal: ctl.signal })
    ctl.abort()
    await expect(p).rejects.toBeInstanceOf(DubCancelled)
  })
  it('a failed price estimate gives null instead of throwing', async () => {
    expect(await estimateDub({ processV2V: vi.fn(), estimateV2VCost: vi.fn(async () => { throw new Error('no') }) }, 'https://x/v.mp4', 'French')).toBeNull()
    expect(await estimateDub({ processV2V: vi.fn() }, 'https://x/v.mp4', 'French')).toBeNull()
  })
})

describe('DubPanel', () => {
  it('starts nothing until the box is ticked and Start is pressed, and shows the provider estimate', async () => {
    const deps = mount()
    await waitFor(() => expect(screen.getByTestId('dub-cost').textContent).toMatch(/estimates 3 USD for Spanish/))
    expect((screen.getByTestId('dub-start') as HTMLButtonElement).disabled).toBe(true)
    expect(deps.processV2V).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('dub-agree'))
    expect((screen.getByTestId('dub-start') as HTMLButtonElement).disabled).toBe(false)
    expect(deps.processV2V).not.toHaveBeenCalled()
  })
  it('on Start, dubs, puts the result in the preview and offers the original back', async () => {
    const deps = mount()
    fireEvent.change(screen.getByTestId('dub-language'), { target: { value: 'French' } })
    fireEvent.click(screen.getByTestId('dub-agree')); fireEvent.click(screen.getByTestId('dub-start'))
    await waitFor(() => expect(screen.getByTestId('dub-done')).toBeTruthy())
    expect(deps.processV2V).toHaveBeenCalledWith('key-1', { model: DUB_MODEL_ID, video_url: 'https://cdn.test/v.mp4', options: { language: 'French' } })
    expect(h.setPreviewVideo).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://cdn.test/dub.mp4', title: 'French dub: Source' }))
    fireEvent.click(screen.getByTestId('dub-undo'))
    expect(h.setPreviewVideo).toHaveBeenLastCalledWith(expect.objectContaining({ url: 'https://cdn.test/v.mp4', title: 'Source' }))
  })
  it('loads the real language list from the provider model definition when none is passed in', async () => {
    render(<DubPanel deps={{ processV2V: vi.fn() } as never} />)
    fireEvent.click(screen.getByTestId('dub-toggle'))
    await waitFor(() => expect(screen.getByTestId('dub-language')).toBeTruthy())
    const options = Array.from((screen.getByTestId('dub-language') as HTMLSelectElement).options).map((o) => o.value)
    expect(options.length).toBeGreaterThan(100)
    expect(options).toContain('Spanish')
  })
  it('is blocked, with the reason, for a video that only exists in the browser', () => {
    h.video = { url: 'blob:http://x/1', poster: null, title: 'Local', kind: 'uploaded' }
    mount()
    expect(screen.getByTestId('dub-blocked').textContent).toMatch(/Asset Library/)
    expect((screen.getByTestId('dub-start') as HTMLButtonElement).disabled).toBe(true)
  })
  it('shows a provider failure and does not touch the preview', async () => {
    mount({}, { processV2V: vi.fn(async () => { throw new Error('Provider said no') }) })
    fireEvent.click(screen.getByTestId('dub-agree')); fireEvent.click(screen.getByTestId('dub-start'))
    await waitFor(() => expect(screen.getByTestId('dub-error').textContent).toMatch(/Provider said no/))
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
  it('does not apply a result when the video was changed while it ran', async () => {
    let finish: (v: { url: string }) => void = () => undefined
    const { rerender } = (() => { const deps = { processV2V: vi.fn(() => new Promise<{ url: string }>((r) => { finish = r })) }; return { rerender: render(<DubPanel deps={deps as never} languages={LANGS} />).rerender } })()
    fireEvent.click(screen.getByTestId('dub-toggle'))
    fireEvent.click(screen.getByTestId('dub-agree')); fireEvent.click(screen.getByTestId('dub-start'))
    h.video = { url: 'https://cdn.test/other.mp4', poster: null, title: 'Other', kind: 'uploaded' }
    rerender(<DubPanel deps={{ processV2V: vi.fn() } as never} languages={LANGS} />)
    finish({ url: 'https://cdn.test/dub.mp4' })
    await waitFor(() => expect(screen.getByTestId('dub-error').textContent).toMatch(/video was changed/))
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
})
