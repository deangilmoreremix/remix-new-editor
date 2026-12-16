import { describe, it, expect, vi } from 'vitest'
import audio from './fixtures/openverse-audio.real.json'
import { normalizeOpenverseResults } from '../openverseMedia'
import {
  audioSearchParams, filterAudio, formatClock, waveformFromChannel, placeholderBars, decodeWaveform, loadFavorites, toggleFavorite, parseRetryAfter, FAVORITES_KEY, WAVE_BARS,
} from '../audioPickerModel'

const items = normalizeOpenverseResults('audio', audio)
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }

describe('audioSearchParams', () => {
  it('maps categories and length to proxy params and always requires commercial licences', () => {
    expect(audioSearchParams('music', 'any', false, ' calm ')).toEqual({ q: 'calm', params: { category: 'music', license_type: 'commercial' } })
    expect(audioSearchParams('sound-effect', 'shortest', true, 'door').params).toEqual({ category: 'sound_effect', length: 'shortest', license_type: 'commercial,modification' })
    expect(audioSearchParams('ambient', 'any', false, 'forest').q).toBe('forest ambient')
    expect(audioSearchParams('ambient', 'any', false, '').q).toBe('ambient')
  })
})

describe('filterAudio', () => {
  it('drops non-commercial and over-long items', () => {
    const nc = { ...items[0], id: 'nc', commercialOk: false }
    expect(filterAudio([nc, ...items], { commercialOnly: true }).some((i) => i.id === 'nc')).toBe(false)
    expect(filterAudio(items, { commercialOnly: true, maxSeconds: 30 })).toHaveLength(0)
    expect(filterAudio(items, { commercialOnly: true, maxSeconds: 120 })).toHaveLength(items.length)
  })
})

describe('time and waveform', () => {
  it('formats clock', () => { expect(formatClock(65.9)).toBe('1:05'); expect(formatClock(NaN)).toBe('0:00') })
  it('computes normalised peaks from real samples', () => {
    const data = new Float32Array(640).map((_, i) => (i < 320 ? 0.1 : 0.5) * (i % 2 ? 1 : -1))
    const bars = waveformFromChannel(data, 64)
    expect(bars).toHaveLength(64)
    expect(Math.max(...bars)).toBe(1)
    expect(bars[0]).toBeCloseTo(0.2)
    expect(waveformFromChannel([], 4)).toEqual([0, 0, 0, 0])
  })
  it('placeholder bars are deterministic from the id and differ between ids', () => {
    expect(placeholderBars('abc')).toEqual(placeholderBars('abc'))
    expect(placeholderBars('abc')).not.toEqual(placeholderBars('abd'))
    expect(placeholderBars('abc')).toHaveLength(WAVE_BARS)
    expect(placeholderBars('abc').every((b) => b > 0 && b <= 1)).toBe(true)
  })
  it('decodeWaveform decodes with WebAudio when fetch works and returns null otherwise', async () => {
    class Ctx { decodeAudioData = async () => ({ getChannelData: () => new Float32Array([0, 1, 0, -1]) }); close = vi.fn() }
    const ok = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })
    const bars = await decodeWaveform('https://x/a.mp3', { fetchImpl: ok as never, AudioCtx: Ctx as never })
    expect(bars).toHaveLength(64)
    expect(await decodeWaveform('https://x/a.mp3', { fetchImpl: vi.fn().mockRejectedValue(new Error('cors')) as never, AudioCtx: Ctx as never })).toBeNull()
    expect(await decodeWaveform('https://x/a.mp3', { fetchImpl: ok as never, AudioCtx: undefined })).toBeNull()
    expect(await decodeWaveform('https://x/a.mp3', { fetchImpl: vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(100) }) as never, AudioCtx: Ctx as never, maxBytes: 10 })).toBeNull()
  })
})

describe('favourites', () => {
  it('toggles, persists and reloads', () => {
    const s = mem()
    let favs = toggleFavorite([], items[0], s)
    expect(favs).toHaveLength(1)
    expect(loadFavorites(s)[0].id).toBe(items[0].id)
    favs = toggleFavorite(favs, items[0], s)
    expect(favs).toHaveLength(0)
    expect(loadFavorites(s)).toEqual([])
  })
  it('ignores corrupt or unsafe stored data', () => {
    const s = mem()
    s.setItem(FAVORITES_KEY, 'not json'); expect(loadFavorites(s)).toEqual([])
    s.setItem(FAVORITES_KEY, JSON.stringify([{ id: 'a', kind: 'audio', src: 'http://insecure/a.mp3' }, items[0]]))
    expect(loadFavorites(s).map((f) => f.id)).toEqual([items[0].id])
  })
})

describe('parseRetryAfter', () => {
  it('reads seconds, dates and falls back to 60', () => {
    expect(parseRetryAfter('30')).toBe(30)
    expect(parseRetryAfter(null)).toBe(60)
    expect(parseRetryAfter('garbage')).toBe(60)
    expect(parseRetryAfter(new Date(1_000_000 + 45_000).toUTCString(), 1_000_000)).toBe(45)
  })
})
