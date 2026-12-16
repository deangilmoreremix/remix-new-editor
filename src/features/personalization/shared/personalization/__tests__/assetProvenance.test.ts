import { describe, it, expect } from 'vitest'
import audio from './fixtures/openverse-audio.real.json'
import { normalizeOpenverseResults } from '../openverseMedia'
import {
  provenanceFromOpenverse, normalizeProvenance, normalizeProvenanceMap, withProvenance, restoreProvenance, rekeyProvenance, pruneProvenance,
  usageVerdict, preferPublicDomain, exportCredits, creditsDescription, type AssetProvenance,
} from '../assetProvenance'
import { normalizePreviewSettings } from '../preview/presets'

const [track] = normalizeOpenverseResults('audio', audio)
const prov = (license: string, extra: Partial<AssetProvenance> = {}): AssetProvenance => ({ ...provenanceFromOpenverse(track, '2026-12-16T10:00:00.000Z'), license, ...extra })

describe('provenanceFromOpenverse', () => {
  it('captures every field from a real Openverse audio result', () => {
    const p = provenanceFromOpenverse(track, '2026-12-16T10:00:00.000Z')
    expect(p.provider).toMatch(/^openverse:/)
    expect(p.assetId).toBe(track.id)
    expect(p.creator).toBe(track.credit)
    expect(p.license).toContain('by')
    expect(p.creditLine).toBe(track.attribution)
    expect(p.importedAt).toBe('2026-12-16T10:00:00.000Z')
  })
  it('has an empty credit line for CC0', () => {
    expect(provenanceFromOpenverse({ ...track, license: 'cc0', attributionRequired: false }).creditLine).toBe('')
  })
})

describe('saving and restoring', () => {
  it('round-trips through JSON', () => {
    const p = prov('by 4.0')
    expect(normalizeProvenance(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
  it('drops malformed records and non-http urls without throwing', () => {
    expect(normalizeProvenance(null)).toBeNull()
    expect(normalizeProvenance({ provider: 'x' })).toBeNull()
    const n = normalizeProvenance({ ...prov('by'), creatorUrl: 'javascript:alert(1)', sourceUrl: 'https://ok.example/a' })!
    expect(n.creatorUrl).toBeUndefined()
    expect(n.sourceUrl).toBe('https://ok.example/a')
    expect(normalizeProvenanceMap({ 'https://a/b.mp3': prov('by'), bad: 5 })).toEqual({ 'https://a/b.mp3': prov('by') })
    expect(normalizeProvenanceMap(undefined)).toBeUndefined()
    expect(normalizeProvenanceMap([])).toBeUndefined()
  })
  it('projects saved before the field existed normalize unchanged and carry no provenance', () => {
    const old = { layout: 'overlay', audio: { url: 'https://x/a.mp3', name: 'a' } }
    const settings = normalizePreviewSettings(old)
    expect(settings.audio?.url).toBe('https://x/a.mp3')
    expect('assetProvenance' in restoreProvenance(settings, old)).toBe(false)
  })
  it('a saved project keeps its provenance through settings normalization', () => {
    const url = 'https://storage.example/a.mp3'
    const saved = JSON.parse(JSON.stringify(withProvenance(normalizePreviewSettings({ audio: { url, name: 'a' } }), url, prov('cc0'))))
    const restored = restoreProvenance(normalizePreviewSettings(saved), saved)
    expect(restored.assetProvenance?.[url]?.license).toBe('cc0')
    expect(restored.audio?.url).toBe(url)
  })
})

describe('duplication', () => {
  it('re-keys provenance to the copied urls without mutating the original', () => {
    const map = { 'https://a/1.mp3': prov('by'), 'https://a/2.mp3': prov('cc0') }
    const copy = rekeyProvenance(map, { 'https://a/1.mp3': 'https://b/1.mp3' })!
    expect(Object.keys(copy).sort()).toEqual(['https://a/2.mp3', 'https://b/1.mp3'])
    copy['https://b/1.mp3'].creator = 'changed'
    expect(map['https://a/1.mp3'].creator).toBe(track.credit)
    expect(rekeyProvenance(undefined, {})).toBeUndefined()
  })
  it('prunes provenance of assets that are no longer used', () => {
    expect(Object.keys(pruneProvenance({ a: prov('by'), b: prov('by') }, ['b'])!)).toEqual(['b'])
    expect(pruneProvenance({ a: prov('by') }, [])).toBeUndefined()
  })
})

describe('usage rules', () => {
  it('refuses non-commercial always', () => {
    expect(usageVerdict(prov('by-nc'), { willEdit: false }).allowed).toBe(false)
  })
  it('refuses no-derivatives when the workflow edits, allows it when it does not', () => {
    expect(usageVerdict(prov('by-nd'), { willEdit: true }).allowed).toBe(false)
    expect(usageVerdict(prov('by-nd'), { willEdit: false }).allowed).toBe(true)
  })
  it('flags share-alike with a warning but allows it', () => {
    const v = usageVerdict(prov('by-sa'), { willEdit: true })
    expect(v.allowed).toBe(true)
    expect(v.warnings.join(' ')).toMatch(/Share-alike/)
  })
  it('automated personalization only accepts CC0 and public domain', () => {
    expect(usageVerdict(prov('by'), { willEdit: true, automated: true }).allowed).toBe(false)
    expect(usageVerdict(prov('cc0 1.0'), { willEdit: true, automated: true }).allowed).toBe(true)
    expect(usageVerdict(prov('pdm'), { willEdit: true, automated: true }).allowed).toBe(true)
  })
  it('prefers public-domain candidates and keeps order otherwise', () => {
    const c = [{ n: 1, provenance: prov('by') }, { n: 2, provenance: prov('cc0') }, { n: 3 }, { n: 4, provenance: prov('pdm') }]
    expect(preferPublicDomain(c).map((x) => x.n)).toEqual([2, 4, 1, 3])
  })
})

describe('export credits', () => {
  it('lists unique credit lines for used assets only and skips CC0', () => {
    const map = { a: prov('by'), b: prov('by'), c: prov('cc0', { creditLine: '' }), d: prov('by', { creditLine: 'Unused by Z' }) }
    const lines = exportCredits(map, ['a', 'b', 'c'])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(track.attribution)
    expect(creditsDescription(map, ['a'])).toMatch(/^Credits:\n/)
    expect(creditsDescription({ c: map.c })).toBe('')
    expect(creditsDescription(undefined)).toBe('')
  })
})
