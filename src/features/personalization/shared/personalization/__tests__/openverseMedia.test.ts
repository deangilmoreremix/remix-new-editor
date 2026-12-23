import { describe, it, expect, vi } from 'vitest'
import images from './fixtures/openverse-images.real.json'
import audio from './fixtures/openverse-audio.real.json'
import {
  licenseFlags, normalizeOpenverseResults, normalizeOpenverseImage, normalizeOpenverseAudio, usableInOutput, creditLine, searchOpenverse,
} from '../openverseMedia'

// The two fixture files are real responses captured from api.openverse.org/v1 (first two results each), not hand-written.

describe('licenseFlags', () => {
  it('flags NC, ND and public domain correctly', () => {
    expect(licenseFlags('by')).toEqual({ commercialOk: true, derivativesOk: true, attributionRequired: true })
    expect(licenseFlags('by-nc-sa')).toMatchObject({ commercialOk: false, derivativesOk: true })
    expect(licenseFlags('by-nd')).toMatchObject({ commercialOk: true, derivativesOk: false })
    expect(licenseFlags('by-nc-nd')).toMatchObject({ commercialOk: false, derivativesOk: false })
    expect(licenseFlags('cc0')).toEqual({ commercialOk: true, derivativesOk: true, attributionRequired: false })
    expect(licenseFlags('pdm').attributionRequired).toBe(false)
    expect(licenseFlags('nc-sampling+').commercialOk).toBe(false)
  })
})

describe('real Openverse image results', () => {
  const items = normalizeOpenverseResults('images', images)
  it('keeps the creator, licence and original source on every item', () => {
    expect(items).toHaveLength(2)
    for (const it of items) {
      expect(it.source).toBe('openverse')
      expect(it.credit).toBeTruthy()
      expect(it.license).toBeTruthy()
      expect(it.attribution).toContain(it.name)
      expect(it.src).toMatch(/^https:\/\//)
      expect(it.landingUrl).toMatch(/^https:\/\//)
    }
  })
  it('blocks a non-commercial licence from marketing output', () => {
    const nc = items.find((i) => i.license.includes('nc'))
    if (nc) expect(usableInOutput(nc, { willEdit: false })).toBe(false)
    expect(creditLine({ ...items[0], attributionRequired: false })).toBeNull()
    expect(creditLine({ ...items[0], attributionRequired: true })).toBe(items[0].attribution)
  })
})

describe('real Openverse audio results', () => {
  const items = normalizeOpenverseResults('audio', audio)
  it('converts milliseconds to seconds and keeps provenance', () => {
    expect(items.length).toBeGreaterThan(0)
    const raw = (audio as { results: Array<{ duration?: number }> }).results[0]
    if (typeof raw.duration === 'number') expect(items[0].duration).toBeCloseTo(raw.duration / 1000, 0)
    expect(items[0].kind).toBe('audio')
    expect(items[0].credit).toBeTruthy()
    expect(items[0].license).toBeTruthy()
  })
})

describe('guards', () => {
  it('drops http and id-less results', () => {
    expect(normalizeOpenverseImage({ id: 'x', url: 'http://insecure/a.jpg' })).toBeNull()
    expect(normalizeOpenverseAudio({ url: 'https://ok/a.mp3' })).toBeNull()
    expect(normalizeOpenverseResults('images', { results: 'nope' })).toEqual([])
    expect(normalizeOpenverseResults('images', null)).toEqual([])
  })
  it('no-derivatives media cannot be edited', () => {
    const it = normalizeOpenverseImage({ id: 'a', url: 'https://x/a.jpg', license: 'by-nd', creator: 'A', title: 'T' })!
    expect(usableInOutput(it, { willEdit: false })).toBe(true)
    expect(usableInOutput(it, { willEdit: true })).toBe(false)
  })
})

describe('searchOpenverse', () => {
  const resp = (status: number, body: unknown = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => body }) as Response
  it('calls our proxy, never Openverse directly', async () => {
    const f = vi.fn(async () => resp(200, images))
    const r = await searchOpenverse('images', ' sunset ', { fetchImpl: f as unknown as typeof fetch, params: { aspect_ratio: 'wide' } })
    expect(r.ok && r.items.length).toBe(2)
    const url = String((f.mock.calls[0] as unknown[])[0])
    expect(url.startsWith('/api/openverse/picker/images/search?')).toBe(true)
    expect(url).toContain('q=sunset')
    expect(url).toContain('aspect_ratio=wide')
    expect(url).not.toContain('api.openverse.org')
  })
  it('reports rate limiting and failures honestly, with no fake results', async () => {
    const a = await searchOpenverse('audio', 'rain', { fetchImpl: (async () => resp(429)) as unknown as typeof fetch })
    expect(a).toMatchObject({ ok: false, rateLimited: true, items: [] })
    const b = await searchOpenverse('audio', 'rain', { fetchImpl: (async () => resp(500)) as unknown as typeof fetch })
    expect(b).toMatchObject({ ok: false, rateLimited: false })
    const c = await searchOpenverse('audio', 'rain', { fetchImpl: (async () => { throw new TypeError('x') }) as unknown as typeof fetch })
    expect(c).toMatchObject({ ok: false })
  })
  it('does not call out for an empty query', async () => {
    const f = vi.fn()
    expect(await searchOpenverse('images', '   ', { fetchImpl: f as unknown as typeof fetch })).toMatchObject({ ok: true, items: [] })
    expect(f).not.toHaveBeenCalled()
  })
})
