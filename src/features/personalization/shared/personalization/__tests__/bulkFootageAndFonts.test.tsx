// @vitest-environment jsdom
/**
 * Each business in a bulk campaign gets the footage the order promises, and says so on screen: its own demonstration, then promotional, facility
 * and other published footage, then the campaign's own source video, and only then "no footage". The same plan states the weight and style of each
 * brand font as it will be drawn. Nothing is downloaded and nothing is chosen for the customer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { BulkDiscoveryPanel } from '../BulkDiscoveryPanel'
import { summarizeBusinessPlan, plansToCsv } from '../bulkPlans'
import { deriveVideoRoles } from '../roleSuggestions'
import { snapshotProfile, type SavedAssetRef } from '../savedProfile'
import type { BulkApi } from '../bulkDiscovery'
import type { BeamBusinessProfile } from '../beamProfileContent'

const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false })
const src = (host: string) => ({ source_url: `https://${host}/` })
const biz = (host: string, o: Partial<BeamBusinessProfile> = {}): BeamBusinessProfile => ({
  name: host.split('.')[0], website: `https://${host}/`,
  products: [{ name: 'Walnut desk', price: 'USD 420.00', image_url: `https://${host}/desk.jpg`, purchase_url: `https://${host}/buy`, benefits: ['Fewer back aches'], ...src(host) }],
  ctas: [{ text: 'Buy now', url: `https://${host}/buy`, intent: 'purchase', ...src(host) }], ...o,
})
const demo = (host: string) => ({ video_id: `v-${host}`, url: `https://${host}/m/desk.mp4`, kind: 'direct' as const, import_eligible: true, title: 'Desk demo', purpose: 'product_demo' as const, product: 'Walnut desk', ...src(host) })
const promo = (host: string) => ({ video_id: `p-${host}`, url: `https://${host}/m/tour.mp4`, kind: 'direct' as const, import_eligible: true, title: 'Shop tour', purpose: 'promotional' as const, ...src(host) })
const embedOnly = (host: string) => ({ video_id: `e-${host}`, url: 'https://www.youtube.com/embed/abc', kind: 'embed' as const, import_eligible: false, title: 'Desk on YouTube', purpose: 'product_demo' as const, product: 'Walnut desk', note: 'embedded on YouTube', ...src(host) })
const at = new Date('2026-12-10')
const plan = (p: BeamBusinessProfile, sourceVideo?: { title?: string }) =>
  summarizeBusinessPlan({ name: p.name ?? '', website: p.website ?? '' }, p, roles, at, undefined, sourceVideo ? { candidates: [], sourceVideo } : undefined)

describe('footage order in a business plan', () => {
  it('1: its own demonstration of the featured item comes first, even when a source video is given', () => {
    const r = plan(biz('a.example', { video_items: [demo('a.example'), promo('a.example')] }), { title: 'Campaign video' }).footage
    expect(r).toMatchObject({ status: 'selected_item' })
    expect(r.video?.url).toBe('https://a.example/m/desk.mp4')
  })
  it('2: without a demonstration, its promotional footage is offered', () => {
    const r = plan(biz('b.example', { video_items: [promo('b.example')] }), { title: 'Campaign video' }).footage
    expect(r.status).toBe('general'); expect(r.video?.url).toBe('https://b.example/m/tour.mp4')
  })
  it('5: with nothing importable the campaign’s source video is kept as it is, and the plan says so', () => {
    const none = plan(biz('c.example'), { title: 'Campaign video' }).footage
    expect(none).toMatchObject({ status: 'source', video: null })
    expect(none.reason).toMatch(/source video “Campaign video” is used as it is/)
    const refOnly = plan(biz('d.example', { video_items: [embedOnly('d.example')] }), { title: 'Campaign video' }).footage
    expect(refOnly.status).toBe('source')
    expect(refOnly.reason).toMatch(/reference-only|embedded on YouTube/)           // why the business’s own video is not used stays in the sentence
  })
  it('with no source video given the plan still says there is none, and never invents footage', () => {
    const r = plan(biz('e.example')).footage
    expect(r).toMatchObject({ status: 'missing', video: null })
  })
  it('five businesses, one source video: each gets its own footage or the source video, never another business’s', () => {
    const hosts = ['one.example', 'two.example', 'three.example', 'four.example', 'five.example']
    const lists = [[demo(hosts[0])], [promo(hosts[1])], [], [embedOnly(hosts[3])], []]
    const plans = hosts.map((h, i) => plan(biz(h, { video_items: lists[i] }), { title: 'Campaign video' }))
    expect(plans.map((p) => p.footage.status)).toEqual(['selected_item', 'general', 'source', 'source', 'source'])
    expect(plans.every((p) => Array.isArray(p.videos))).toBe(true)                  // library suggestions are a separate list; the footage above is what the business itself published
    plans.forEach((p, i) => hosts.forEach((h, j) => { if (j !== i) expect(JSON.stringify(p)).not.toContain(h) }))
    const csv = plansToCsv(plans).trim().split('\r\n')
    expect(csv[3]).toContain('source video: ')
    expect(csv[1]).toContain('selected_item: https://one.example/m/desk.mp4')
  })
})

describe('brand fonts in a business plan state weight and style as they will be drawn', () => {
  const withFonts = (b: Record<string, unknown>) => plan(biz('f.example', { brand: b as never })).brand
  it('keeps each business’s own weights', () => {
    expect(withFonts({ heading_font: 'Montserrat', heading_weight: 700, body_font: 'Lato', body_weight: 400 })).toMatchObject({ headingLook: '700', bodyLook: '400' })
    expect(withFonts({ heading_font: 'Lato', heading_weight: 900 }).headingLook).toMatch(/^800|700/)                  // capped under the heaviest face the video can draw
  })
  it('says when a style or weight is not available in the embedded font', () => {
    const b = withFonts({ heading_font: 'Oswald', heading_weight: 700, heading_style: 'italic' })
    expect(b.headingLook).toMatch(/^700 /); expect(b.headingLook).toMatch(/italic is not available in Oswald, drawn upright/)
  })
  it('a site that states none leaves the line out, and never invents one', () => {
    const b = withFonts({ heading_font: 'Oswald' })
    expect(b.headingLook).toBeUndefined(); expect(b.bodyLook).toBeUndefined()
  })
})

const colors = { cyan: '#0ff', muted: '#999', border: '#333' }
const results: any[] = [{ id: 'a', name: 'Alpha', website: 'https://alpha.example' }, { id: 'b', name: 'Beta', website: 'https://beta.example' }]
const ref = (host: string, id: string, category: SavedAssetRef['category']): SavedAssetRef => ({ id, category, url: `https://${host}/${id}.jpg`, sourcePage: `https://${host}/`, quality: 0.8, relevance: 0.8, confidence: 0.8, width: 1200, height: 800 })
const saved = (id: string, host: string, p: BeamBusinessProfile): any => ({ id, website: host, businessName: host, savedProfile: snapshotProfile(p, 'deep', host, new Date(), [ref(host, 'logo', 'logo'), ref(host, 'dish', 'product')]) })
const api: BulkApi = { start: async () => ({ profile: {} as never, assetCount: 0, assets: [] }), poll: async () => ({ status: 'complete' }), cancel: async () => {} }
beforeEach(() => { window.localStorage.clear() })
afterEach(cleanup)

describe('the campaign review shows each business’s featured item and footage', () => {
  const mount = () => render(<BulkDiscoveryPanel results={results} clients={[
    saved('c1', 'alpha.example', biz('alpha.example', { video_items: [demo('alpha.example')], brand: { heading_font: 'Montserrat', heading_weight: 700, body_font: 'Lato', body_weight: 400 } as never })),
    saved('c2', 'beta.example', biz('beta.example')),
  ]} saveClient={vi.fn()} colors={colors} api={api} video={{ url: 'https://cdn.example/campaign.mp4', title: 'Campaign video' }} />)

  it('shows the price, purchase link and benefit of that business only', () => {
    mount()
    const a = screen.getByTestId('bulk-featured-alpha.example').textContent ?? ''
    expect(a).toMatch(/Walnut desk/); expect(a).toMatch(/price USD 420\.00/); expect(a).toMatch(/link https:\/\/alpha\.example\/buy/); expect(a).toMatch(/Fewer back aches/)
    expect(a).not.toMatch(/beta/)
  })
  it('says which footage each business has: its own, or the campaign’s source video, never an invented one', () => {
    mount()
    const a = screen.getByTestId('bulk-footage-alpha.example'); const b = screen.getByTestId('bulk-footage-beta.example')
    expect(a.getAttribute('data-status')).toBe('selected_item'); expect(a.textContent).toMatch(/Desk demo/)
    expect(b.getAttribute('data-status')).toBe('source'); expect(b.textContent).toMatch(/source video “Campaign video” is used as it is/)
    expect(b.textContent).not.toMatch(/alpha/)
  })
  it('shows each brand font with its weight', () => {
    mount()
    expect(screen.getByTestId('bulk-brand-alpha.example').textContent).toMatch(/headings Montserrat 700/)
    expect(screen.getByTestId('bulk-brand-alpha.example').textContent).toMatch(/text Lato 400/)
  })
})
