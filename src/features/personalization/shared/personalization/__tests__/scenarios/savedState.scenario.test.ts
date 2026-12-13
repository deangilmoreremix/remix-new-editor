/**
 * Saved business intelligence. A real crawl (the plumber and tea-shop fixtures) is saved as a business, goes through JSON (what storage and the
 * server keep) and is restored: the facts, where each came from, the photo references, the summary and a customer's correction all come back, the
 * saved copy is only ever restored onto its own website, and it is marked stale after a week.
 */
import { describe, expect, it } from 'vitest'
import plumber from '../fixtures/plumber-worker.json'
import tea from '../fixtures/tea-shop-worker.json'
import assetKinds from '../fixtures/asset-kinds-worker.json'
import { fromWorker } from './planScenarioHarness'
import { SAVED_PROFILE_SCHEMA_VERSION, diffProfiles, isProfileStale, profileAgeDays, refsFromAssets, restoreAssetRefs, restoreProfile, snapshotProfile } from '../../savedProfile'
import { applyProfileEdits, upsertEdit } from '../../profileEdits'
import { businessOverview } from '../../businessOverview'
import { combineSameSite } from '../../profileMerge'

const NOW = new Date('2026-12-13T00:00:00Z')
const PLUMBER = 'https://riverside.example/'
const TEA = 'https://tea.example/'
const through = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

function saved(fixture: unknown, website: string) {
  const found = fromWorker(fixture)
  const refs = refsFromAssets(found.assets)
  const snap = snapshotProfile(found.profile, 'deep', website, NOW, refs)!
  return { found, refs, snap, back: through(snap) }
}

describe('what is saved with a business comes back, with its sources', () => {
  const p = saved(plumber, PLUMBER)
  const t = saved(tea, TEA)

  it('the profile is saved with the time, the depth and its website, and restores to the same facts', () => {
    expect(p.snap).toMatchObject({ schemaVersion: SAVED_PROFILE_SCHEMA_VERSION, depth: 'deep', host: 'riverside.example', savedAt: NOW.toISOString() })
    expect(restoreProfile(p.back, PLUMBER)).toEqual(p.found.profile)
    expect(restoreProfile(t.back, TEA)).toEqual(t.found.profile)
  })

  it('contact details, services, offers and the brand keep their value and source page', () => {
    const r = restoreProfile(p.back, PLUMBER)!
    expect(r.phone).toMatchObject({ value: '+1 813 555 0142', source_url: 'https://riverside.example/' })
    expect(r.services!.map((s) => [s.name, s.source_url])).toContainEqual(['Leak repair', expect.stringContaining('riverside.example')])
    expect(r.offers![0]).toMatchObject({ discount: '20% off', promo_code: 'SPRING20' })
    expect(r.brand).toMatchObject({ primary_color: '#0b5394', heading_font: 'Oswald', heading_weight: 700, body_font: 'Poppins' })
    expect(r.rating_summary).toMatchObject({ value: 4.8, source_url: 'https://riverside.example/' })
  })

  it('a shop\'s product catalogue keeps its prices, photos and source pages', () => {
    const r = restoreProfile(t.back, TEA)!
    expect(r.products!.length).toBeGreaterThan(1)
    for (const prod of r.products!) expect(prod.source_url).toMatch(/^https:\/\/tea\.example/)
    expect(r.products![0]).toMatchObject({ name: t.found.profile.products![0].name, price: t.found.profile.products![0].price })
  })

  it('photo references keep kind, subtype, size and the page each came from, and never the picture itself', () => {
    const kinds = fromWorker(assetKinds)
    const back = through(snapshotProfile({ ...kinds.profile, name: kinds.profile?.name ?? 'Acme' }, 'deep', 'https://acme.example/', NOW, refsFromAssets(kinds.assets))!)
    const refs = restoreAssetRefs(back, 'https://acme.example/')
    expect(refs.length).toBeGreaterThan(5)
    for (const r of refs) { expect(r.url).toMatch(/^https:/); expect(r.sourcePage).toMatch(/^https:/) }
    expect(refs.map((r) => r.category)).toEqual(expect.arrayContaining(['logo', 'team', 'completed_work']))
    expect(JSON.stringify(refs)).not.toMatch(/data:image|base64/)
    // how each picture was found is kept with it
    expect(refs.every((r) => typeof r.method === 'string' && r.method.length > 0)).toBe(true)
    const source = new Map(kinds.assets.map((x) => [x.id, x.extractionMethod]))
    for (const r of refs) expect(r.method).toBe(source.get(r.id))
  })

  it('the profile keeps how it was read, and a hand-edited row is marked as edited by the customer', () => {
    expect(p.found.profile.extraction_method).toBeTruthy()
    expect(restoreProfile(p.back, PLUMBER)!.extraction_method).toBe(p.found.profile.extraction_method)
    const edits = upsertEdit([], { kind: 'about', original: p.found.profile.about_text!, value: 'Corrected about text.' })
    const edited = through(snapshotProfile(applyProfileEdits(p.found.profile, edits)!, 'deep', PLUMBER, NOW)!)
    expect(restoreProfile(edited, PLUMBER)!.edited_fields).toContain('about_text')
  })

  it('the business summary is the same before and after saving', () => {
    const before = businessOverview({ profile: p.found.profile, assets: p.found.assets, now: NOW })
    const after = businessOverview({ profile: restoreProfile(p.back, PLUMBER), assets: p.found.assets, now: NOW })
    expect(after).toEqual(before)
  })

  it('a saved business is only restored onto its own website, and not under another schema', () => {
    expect(restoreProfile(p.back, TEA)).toBeNull()
    expect(restoreAssetRefs(p.back, TEA)).toEqual([])
    expect(restoreProfile({ ...p.back, schemaVersion: SAVED_PROFILE_SCHEMA_VERSION + 1 }, PLUMBER)).toBeNull()
    expect(restoreProfile({ ...p.back, host: 'www.riverside.example' }, PLUMBER)).toBeNull()
  })

  it('www and the bare address are the same business', () => {
    expect(restoreProfile(p.back, 'https://www.riverside.example/')).toEqual(p.found.profile)
  })

  it('a quick run saves nothing, and a copy older than a week is marked stale', () => {
    expect(snapshotProfile(p.found.profile, 'quick', PLUMBER, NOW)).toBeNull()
    expect(isProfileStale(p.back, new Date('2026-12-14T00:00:00Z'))).toBe(false)
    expect(isProfileStale(p.back, new Date('2026-12-21T00:00:00Z'))).toBe(true)
    expect(profileAgeDays(p.back, new Date('2026-12-16T00:00:00Z'))).toBe(3)
  })
})

describe('a refresh and a correction', () => {
  const p = saved(plumber, PLUMBER)

  it('a refresh says which sections changed, and nothing when the site did not', () => {
    expect(diffProfiles(p.found.profile, restoreProfile(p.back, PLUMBER))).toEqual([])
    const changed = { ...p.found.profile, services: [...p.found.profile.services!, { name: 'Sewer inspection', source_url: PLUMBER }] }
    expect(diffProfiles(p.found.profile, changed)).toEqual([{ section: 'services', added: 1, removed: 0 }])
  })

  it('a correction the customer made is kept in the saved profile and wins after a refresh', () => {
    const edits = upsertEdit([], { kind: 'about', original: p.found.profile.about_text!, value: 'Family plumbers in Tampa, here day and night.' })
    const edited = applyProfileEdits(p.found.profile, edits)!
    const savedEdited = through(snapshotProfile(edited, 'deep', PLUMBER, NOW)!)
    expect(restoreProfile(savedEdited, PLUMBER)!.about_text).toBe('Family plumbers in Tampa, here day and night.')
    // the site is read again: the same correction lands on the same row of the fresh read
    expect(applyProfileEdits(fromWorker(plumber).profile, edits)!.about_text).toBe('Family plumbers in Tampa, here day and night.')
  })

  it('running a second kind of discovery on the same site keeps what the first found', () => {
    const first = { ...p.found.profile, services: undefined, products: [{ name: 'Water filter', source_url: PLUMBER }] }
    const second = { ...p.found.profile, products: undefined }
    const both = combineSameSite(first as never, second as never)!
    expect(both.products!.map((x) => x.name)).toContain('Water filter')
    expect(both.services!.length).toBeGreaterThan(0)
  })
})
