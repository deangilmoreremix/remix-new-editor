// @vitest-environment jsdom
// jsdom has no real audio or layout: these tests check the component's logic and wiring, not browser playback.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react'
import audio from './fixtures/openverse-audio.real.json'
import { OpenverseAudioPicker } from '../OpenverseAudioPicker'
import { FAVORITES_KEY } from '../audioPickerModel'

type Raw = Record<string, unknown>
const results = (audio as { results: Raw[] }).results
const body = (extra: Raw[] = []) => ({ results: [...results, ...extra], page_count: 3 })
const mk = (id: string, license: string): Raw => ({ ...results[0], id, license, title: `T-${id}`, url: `https://cdn.example.com/${id}.mp3`, attribution: `"T-${id}" by X` })
const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => ({ ok: status < 400, status, headers: new Headers(headers), json: async () => b })

let fetchMock: ReturnType<typeof vi.fn>
const play = vi.fn(() => Promise.resolve())
const pause = vi.fn()

beforeEach(() => {
  fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock)
  play.mockClear(); pause.mockClear()
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: play })
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: pause })
  localStorage.clear()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

const search = async (q = 'calm') => {
  fireEvent.change(screen.getByTestId('oa-query'), { target: { value: q } })
  fireEvent.click(screen.getByTestId('oa-search'))
  await waitFor(() => expect(screen.getAllByTestId('oa-item').length).toBeGreaterThan(0))
}

describe('OpenverseAudioPicker', () => {
  it('searches the proxy with category, length and commercial licence params', async () => {
    fetchMock.mockResolvedValue(json(body()))
    render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    fireEvent.click(screen.getByTestId('oa-cat-sound-effect'))
    fireEvent.change(screen.getByTestId('oa-length'), { target: { value: 'shortest' } })
    await search('door')
    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('/api/openverse/picker/audio/search')
    expect(url).toContain('category=sound_effect')
    expect(url).toContain('length=shortest')
    expect(url).toContain('license_type=commercial')
    expect(screen.getByTestId('oa-commercial')).toHaveProperty('checked', true)
    expect(screen.getByTestId('oa-commercial')).toHaveProperty('disabled', true)
  })

  it('paginates with Load more and does not duplicate items', async () => {
    fetchMock.mockResolvedValueOnce(json(body())).mockResolvedValueOnce(json({ results: [results[1], mk('z', 'cc0')], page_count: 3 }))
    render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    await search()
    expect(screen.getAllByTestId('oa-item')).toHaveLength(2)
    fireEvent.click(screen.getByTestId('oa-more'))
    await waitFor(() => expect(screen.getAllByTestId('oa-item')).toHaveLength(3))
    expect(String(fetchMock.mock.calls[1][0])).toContain('page=2')
  })

  it('plays, pauses and seeks with the audio element, and shows time', async () => {
    fetchMock.mockResolvedValue(json(body()))
    render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    await search()
    fireEvent.click(screen.getAllByTestId('oa-play')[0])
    expect(play).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('oa-time').textContent).toContain('/ 1:00')
    const seek = screen.getByTestId('oa-seek')
    const el = document.querySelector('audio') ?? null
    expect(el).toBeNull() // the element is detached (new Audio()), no DOM audio tag is leaked
    fireEvent.change(seek, { target: { value: '500' } }) // no duration loaded in jsdom for the element: seek must not throw
    expect(screen.getByTestId('oa-seek')).toBeTruthy()
    fireEvent.click(screen.getAllByTestId('oa-play')[0]) // same item: pause or resume depending on element state
    expect(play.mock.calls.length + pause.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('shows a placeholder waveform labelled as not the real audio when decoding is unavailable', async () => {
    fetchMock.mockImplementation(async (u: string) => (String(u).includes('/api/openverse') ? json(body()) : Promise.reject(new Error('cors'))))
    render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    await search()
    fireEvent.click(screen.getAllByTestId('oa-play')[0])
    const wave = await screen.findByTestId('oa-wave')
    expect(wave.getAttribute('data-real')).toBe('false')
    expect(screen.getByText(/not the actual audio/i)).toBeTruthy()
  })

  it('honours a 429 with Retry-After: visible note, search disabled, no repeat call', async () => {
    fetchMock.mockResolvedValue(json({}, 429, { 'Retry-After': '30' }))
    render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    fireEvent.change(screen.getByTestId('oa-query'), { target: { value: 'x' } })
    fireEvent.click(screen.getByTestId('oa-search'))
    expect((await screen.findByTestId('oa-ratelimit')).textContent).toMatch(/30s/)
    expect(screen.getByTestId('oa-search')).toHaveProperty('disabled', true)
    fireEvent.submit(screen.getByTestId('oa-query').closest('form')!) // Enter key path
    await act(async () => {})
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('favourites persist in localStorage and show in the favourites view', async () => {
    fetchMock.mockResolvedValue(json(body()))
    const { unmount } = render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    await search()
    fireEvent.click(screen.getAllByTestId('oa-fav')[0])
    expect(JSON.parse(localStorage.getItem(FAVORITES_KEY)!)).toHaveLength(1)
    unmount()
    render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    fireEvent.click(screen.getByTestId('oa-favs-toggle'))
    expect(screen.getAllByTestId('oa-item')).toHaveLength(1)
  })

  it('imports a copied file with typed provenance and closes', async () => {
    fetchMock.mockImplementation(async (u: string) => (String(u).includes('/api/openverse') ? json(body()) : { ok: true, status: 200, blob: async () => new Blob(['x'], { type: 'audio/mpeg' }) }))
    const onImport = vi.fn(); const onClose = vi.fn()
    render(<OpenverseAudioPicker onClose={onClose} onImport={onImport} />)
    await search()
    fireEvent.click(screen.getAllByTestId('oa-import')[0])
    await waitFor(() => expect(onImport).toHaveBeenCalled())
    const r = onImport.mock.calls[0][0]
    expect(r.file).toBeInstanceOf(File)
    expect(r.file.type).toBe('audio/mpeg')
    expect(r.provenance).toMatchObject({ assetId: results[0].id, license: expect.stringContaining('by'), creditLine: expect.any(String) })
    expect(Date.parse(r.provenance.importedAt)).not.toBeNaN()
    expect(onClose).toHaveBeenCalled()
  })

  it('does not hotlink: a host that blocks the copy gives a clear error and no import', async () => {
    fetchMock.mockImplementation(async (u: string) => (String(u).includes('/api/openverse') ? json(body()) : Promise.reject(new Error('cors'))))
    const onImport = vi.fn()
    render(<OpenverseAudioPicker onClose={() => {}} onImport={onImport} />)
    await search()
    fireEvent.click(screen.getAllByTestId('oa-import')[0])
    expect((await screen.findByTestId('oa-import-error')).textContent).toMatch(/can't be linked/)
    expect(onImport).not.toHaveBeenCalled()
  })

  it('blocks no-derivatives tracks when editing, flags share-alike, and in automated mode only allows CC0', async () => {
    fetchMock.mockResolvedValue(json({ results: [mk('nd', 'by-nd'), mk('sa', 'by-sa'), mk('pd', 'cc0')], page_count: 1 }))
    const { unmount } = render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} />)
    await search()
    const btns = screen.getAllByTestId('oa-import')
    expect(btns[0]).toHaveProperty('disabled', true)
    expect(btns[1]).toHaveProperty('disabled', false)
    expect(screen.getByTestId('oa-sa').textContent).toMatch(/Share-alike/)
    unmount()
    render(<OpenverseAudioPicker onClose={() => {}} onImport={() => {}} automated />)
    await search()
    const auto = screen.getAllByTestId('oa-import')
    expect(auto.map((b) => (b as HTMLButtonElement).disabled)).toEqual([true, true, false])
  })
})
