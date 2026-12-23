import { describe, it, expect } from 'vitest'
import audio from './fixtures/openverse-audio.real.json'
import { normalizeOpenverseResults } from '../openverseMedia'
import { provenanceFromOpenverse, type AssetProvenance } from '../assetProvenance'
import {
  assertUsable, automatedUsageIssues, creditLinesForInput, creditManifestForInput, creditsForInput, duplicateSettingsProvenance,
  moveProvenance, pruneSettingsProvenance, settingsStrings, usedUrlsOfInput,
} from '../provenanceWiring'
import { createDefaultPreviewSettings } from '../preview/presets'
import { stripSessionScopedUrls } from '../supabaseProjectPersistence'
import { retargetLayerImages } from '../DemoPersonalizeProvider'

const [track] = normalizeOpenverseResults('audio', audio)
const prov = (license: string, id = 'a1', extra: Partial<AssetProvenance> = {}): AssetProvenance => ({
  ...provenanceFromOpenverse(track, '2026-12-16T10:00:00.000Z'), assetId: id, license, creditLine: license === 'cc0' ? '' : `"${id}" by Z (${license})`, sourceUrl: `https://openverse.org/audio/${id}`, ...extra,
})
const input = (settings: any, extra: any = {}) => ({ settings, brand: { logoUrl: null, productUrl: null, serviceUrl: null, ...extra.brand }, audioUrl: extra.audioUrl ?? null, videoUrl: extra.videoUrl ?? null })
const withTrack = (url: string, p: AssetProvenance, more: Record<string, AssetProvenance> = {}) => ({
  ...createDefaultPreviewSettings(), audioTracks: [{ id: 't1', url, name: 'x.mp3', kind: 'music', volume: 1, startSec: 0 }] as any, assetProvenance: { [url]: p, ...more },
})

describe('settingsStrings', () => {
  it('collects strings anywhere in the settings except the provenance map and image hints', () => {
    const s = withTrack('https://cdn/a.mp3', prov('by 4.0'))
    const set = settingsStrings({ ...s, imageHints: { 'https://hint/only.png': { aspect: 1 } } })
    expect(set.has('https://cdn/a.mp3')).toBe(true)
    expect(set.has('https://openverse.org/audio/a1')).toBe(false)
  })
})

describe('credits for a render', () => {
  it('lists the credit of every used asset with provenance, and nothing for CC0', () => {
    const s = withTrack('https://cdn/a.mp3', prov('by 4.0'), { 'https://cdn/pd.jpg': prov('cc0', 'pd1') })
    const i = input({ ...s, layers: [{ ...s.layers[0], imageUrl: 'https://cdn/pd.jpg' }] })
    expect(creditsForInput(i)).toBe('Credits:\n"a1" by Z (by 4.0) https://openverse.org/audio/a1')
    expect(creditLinesForInput(i)).toHaveLength(1)
    expect(creditManifestForInput(i).map((e) => e.assetId).sort()).toEqual(['a1', 'pd1'])
  })
  it('leaves out an asset that is no longer in the video', () => {
    const s = withTrack('https://cdn/a.mp3', prov('by 4.0'), { 'https://cdn/gone.jpg': prov('by 2.0', 'gone') })
    expect(creditsForInput(input(s))).not.toContain('gone')
    expect(creditManifestForInput(input(s)).map((e) => e.assetId)).toEqual(['a1'])
  })
  it('counts brand images and the mixed audio url as used', () => {
    const s = { ...createDefaultPreviewSettings(), assetProvenance: { 'https://cdn/logo.png': prov('by 2.0', 'logo') } }
    expect(usedUrlsOfInput(input(s, { brand: { logoUrl: 'https://cdn/logo.png' } }))).toContain('https://cdn/logo.png')
    expect(creditsForInput(input(s, { brand: { logoUrl: 'https://cdn/logo.png' } }))).toContain('"logo" by Z')
    expect(creditsForInput(input(s))).toBe('')
  })
  it('is empty for projects that predate provenance', () => {
    expect(creditsForInput(input(createDefaultPreviewSettings()))).toBe('')
    expect(creditManifestForInput(input(createDefaultPreviewSettings()))).toEqual([])
  })
})

describe('usage rules', () => {
  it('refuses no-derivatives and non-commercial assets because personalization edits them', () => {
    expect(() => assertUsable(prov('by-nd 4.0'))).toThrow(/No-derivatives/)
    expect(() => assertUsable(prov('by-nc 4.0'))).toThrow(/non-commercial/i)
    expect(assertUsable(prov('by-sa 4.0')).warnings.join(' ')).toMatch(/Share-alike/)
  })
  it('automated runs accept only CC0 / public domain', () => {
    expect(() => assertUsable(prov('by 4.0'), { automated: true })).toThrow(/CC0/)
    expect(() => assertUsable(prov('cc0 1.0'), { automated: true })).not.toThrow()
    expect(() => assertUsable(prov('pdm 1.0'), { automated: true })).not.toThrow()
  })
  it('reports used assets an unattended render must not contain', () => {
    const s = withTrack('https://cdn/a.mp3', prov('by 4.0'), { 'https://cdn/ok.jpg': prov('cc0 1.0', 'ok') })
    const withOk = { ...s, layers: [{ ...s.layers[0], imageUrl: 'https://cdn/ok.jpg' }] }
    const issues = automatedUsageIssues(input(withOk))
    expect(issues).toHaveLength(1)
    expect(issues[0]).toContain('a1')
    expect(automatedUsageIssues(input(createDefaultPreviewSettings()))).toEqual([])
  })
})

describe('duplicate, prune, move', () => {
  it('duplicating carries each record to its new URL and drops the ones the copy does not use', () => {
    const s = withTrack('https://old/a.mp3', prov('by 4.0'), { 'https://old/removed.jpg': prov('by 2.0', 'rm') })
    const copy = duplicateSettingsProvenance(s, { 'https://old/a.mp3': 'https://new/a.mp3' })
    expect(Object.keys(copy.assetProvenance ?? {})).toEqual(['https://new/a.mp3'])
    expect(copy.assetProvenance!['https://new/a.mp3']).toEqual(s.assetProvenance['https://old/a.mp3'])
    expect(s.assetProvenance['https://old/a.mp3']).toBeTruthy() // the original is untouched
  })
  it('removes the field when nothing is left', () => {
    const s = { ...createDefaultPreviewSettings(), assetProvenance: { 'https://x/y.jpg': prov('by 2.0') } }
    expect('assetProvenance' in pruneSettingsProvenance(s)).toBe(false)
  })
  it('moveProvenance follows an upload from the blob to the durable URL', () => {
    const s = withTrack('blob:abc', prov('by 4.0'))
    const m = moveProvenance(s, ['blob:abc'], 'https://cdn/a.mp3')
    expect(Object.keys(m.assetProvenance!)).toEqual(['https://cdn/a.mp3'])
    expect(moveProvenance(s, ['blob:other'], 'https://cdn/a.mp3')).toBe(s)
  })
  it('retargetLayerImages (used after an upload) moves provenance even when no layer shows the image', () => {
    const s = { ...createDefaultPreviewSettings(), assetProvenance: { 'blob:img': prov('by 2.0') } }
    const r = retargetLayerImages(s, ['blob:img'], 'https://cdn/img.png')
    expect(Object.keys(r.assetProvenance!)).toEqual(['https://cdn/img.png'])
  })
  it('saving a project prunes the record of a still-uploading (blob) track and of removed assets', () => {
    const s = withTrack('blob:uploading', prov('by 4.0'), { 'https://cdn/kept.jpg': prov('by 2.0', 'kept') })
    const state: any = { sourceType: 'x', originalPrompt: '', personalizedPrompt: '', identityAssetIds: [], logoAssetIds: [], productAssetIds: [], brandReferenceAssetIds: [], outputUrls: [], outputType: 'video', assetUrls: { a: 'https://cdn/kept.jpg' }, previewSettings: s }
    const saved = stripSessionScopedUrls(state)
    expect(Object.keys(saved.previewSettings!.assetProvenance!)).toEqual(['https://cdn/kept.jpg'])
  })
})
