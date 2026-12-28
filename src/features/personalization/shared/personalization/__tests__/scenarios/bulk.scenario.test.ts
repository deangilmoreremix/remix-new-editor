/**
 * Scenario E: bulk personalization. Two businesses read by the real crawl (the plumber and the tea shop fixtures) are prepared from ONE source
 * video. Each gets its own logo, photos, colours, fonts, headline, call to action and spoken variables; nothing one business published reaches the
 * other; an approval is saved and survives a reload, and lapses when the business or the video changes. Nothing here generates anything.
 */
import { describe, expect, it } from 'vitest'
import plumber from '../fixtures/plumber-worker.json'
import tea from '../fixtures/tea-shop-worker.json'
import { fromWorker } from './planScenarioHarness'
import { refsFromAssets } from '../../savedProfile'
import { approvePrep, chooseForSlot, matchesFilter, prepareBusiness, type BusinessPrep, type BusinessReview } from '../../bulkPrep'
import { campaignExceptions, plansToCsv, summarizeBusinessPlan } from '../../bulkPlans'
import { cleanReview, loadReviews, reviewKey, saveReviews } from '../../bulkReviewStore'
import { deriveVideoRoles } from '../../roleSuggestions'
import { CAMPAIGN_TIERS } from '../../bulkCampaignClient'
import { libraryTemplateCandidates } from '../../guided/libraryCandidates'
import { assetsFromRefs } from '../../savedProfile'

const NOW = new Date('2026-12-13T00:00:00Z')
// One source video: a logo, a product scene, a service scene, a headline, an offer, a call to action and an end card.
const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'serviceImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: true })
const VIDEO = 'demo-source-1'

const business = (fixture: unknown, website: string, review?: BusinessReview | null, strategy: 'best_product' | 'selected_service' | 'general' | 'offer' = 'best_product', sourceVideoId = VIDEO) => {
  const found = fromWorker(fixture)
  const refs = refsFromAssets(found.assets)
  const prep = prepareBusiness({ website, profile: found.profile, refs, roles, strategy, review, sourceVideoId, runStatus: 'done' })
  const plan = summarizeBusinessPlan({ name: found.profile.name ?? website, website }, found.profile, roles, NOW, prep)
  return { found, refs, prep, plan }
}
const PLUMBER = 'https://riverside.example/'
const TEA = 'https://tea.example/'
const urls = (p: BusinessPrep) => p.slots.flatMap((s) => (s.pick ? [s.pick.url, s.pick.sourcePage] : []))
const text = (x: unknown) => JSON.stringify(x)

describe('Scenario E: one source video, a distinct plan for each business', () => {
  const a = business(plumber, PLUMBER, null, 'selected_service')
  const b = business(tea, TEA, null, 'best_product')

  it('each business gets its own name, headline, offer, colours, fonts and spoken variables', () => {
    expect(a.plan.name).toBe('Riverside Plumbing')
    expect(b.plan.name).not.toBe(a.plan.name)
    expect(a.plan.service).toBe('Leak repair')
    expect(b.plan.product).toBe(b.found.profile.products![0].name)
    expect(a.plan.brand.headingFont).toBe('Oswald')
    expect(a.plan.brand.colors).toContain('#0b5394')
    expect(a.plan.brand.colors).not.toEqual(b.plan.brand.colors)
    expect(a.plan.speech.map((v) => v.key)).toContain('call_to_action')
    expect(text(a.plan.speech)).not.toContain(b.found.profile.name!)
  })

  it('each business gets its own logo and photos, each from its own website', () => {
    const logoA = a.prep.slots.find((s) => s.key === 'logo')!.pick
    const logoB = b.prep.slots.find((s) => s.key === 'logo')!.pick
    expect(logoA?.url).toContain('riverside.example')
    if (logoB) expect(logoB.url).toContain('tea.example')
    expect(urls(a.prep).length).toBeGreaterThan(0)
    for (const u of urls(a.prep)) expect(u).toContain('riverside.example')
    for (const u of urls(b.prep)) expect(u).toContain('tea.example')
  })

  it('nothing one business published appears anywhere in the other\'s plan, prep or export', () => {
    const forA = text([a.plan, a.prep])
    const forB = text([b.plan, b.prep])
    expect(forA).not.toMatch(/tea\.example/)
    expect(forB).not.toMatch(/riverside\.example/)
    expect(forA).not.toContain(b.found.profile.name!)
    expect(forB).not.toContain('Riverside Plumbing')
    // One row per business: the plumber's row never names the tea shop's site and the other way round.
    const rows = plansToCsv([a.plan, b.plan]).trim().split(/\r?\n/)
    expect(rows).toHaveLength(3)
    expect(rows[1]).not.toMatch(/tea\.example/)
    expect(rows[2]).not.toMatch(/riverside\.example/)
  })

  it('two businesses may reuse the same reference id, but each id is only ever resolved to its own business\'s photo', () => {
    // The crawl numbers photos per business, so both fixtures have a disc_01. Reference ids are not shared; the photo and where it came from are.
    const idsA = a.prep.slots.map((s) => s.pick?.refId).filter(Boolean)
    const idsB = b.prep.slots.map((s) => s.pick?.refId).filter(Boolean)
    expect(idsA.some((id) => idsB.includes(id))).toBe(true)
    for (const s of a.prep.slots) if (s.pick) expect(s.pick.url).toContain('riverside.example')
    for (const s of b.prep.slots) if (s.pick) expect(s.pick.url).toContain('tea.example')
  })

  it('the opening frame and the closing frame are each prepared from the business\'s own photos, the closing one only when the video ends on a scene', () => {
    for (const [biz, host] of [[a, 'riverside.example'], [b, 'tea.example']] as const) {
      const keys = biz.prep.slots.map((s) => s.key)
      expect(keys).toContain('opening')
      expect(keys).toContain('closing')
      for (const k of ['opening', 'closing']) {
        const pick = biz.prep.slots.find((s) => s.key === k)!.pick
        if (pick) expect(pick.url).toContain(host)
      }
    }
    const noEnd = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'headline' }], showEndCard: false, hasVoiceover: false })
    const found = fromWorker(plumber)
    const p = prepareBusiness({ website: PLUMBER, profile: found.profile, refs: refsFromAssets(found.assets), roles: noEnd, strategy: 'general', sourceVideoId: VIDEO, runStatus: 'done' })
    expect(p.slots.map((s) => s.key)).toContain('opening')
    expect(p.slots.map((s) => s.key)).not.toContain('closing')
  })

  it('the campaign review lists the business that is missing something and leaves the complete one out', () => {
    const nothing = business({ ...plumber, business_profile: { name: 'Empty Co' }, discovered_assets: [], raw_candidates: [] }, 'https://empty.example/')
    const exceptions = campaignExceptions([a.plan, b.plan, nothing.plan])
    const names = exceptions.map((x) => x.name)
    expect(names).toContain('Empty Co')
    expect(nothing.prep.missing.length).toBeGreaterThan(0)
    expect(matchesFilter(nothing.prep, 'missing') || matchesFilter(nothing.prep, 'attention')).toBe(true)
  })

  it('the campaign sizes offered are 30, 100, 250 and 500', () => {
    expect([...CAMPAIGN_TIERS]).toEqual([30, 100, 250, 500])
  })
})

describe('Scenario E: approvals are saved, survive a reload and lapse when the plan changes', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }

  it('approve, save, reload: the approval is still there for the same plan', () => {
    const first = business(tea, TEA)
    expect(first.prep.missing).toEqual([])
    const approved = approvePrep(null, first.prep, NOW)
    expect(approved.approvedSig).toBe(first.prep.signature)
    const store = memory()
    saveReviews({ [reviewKey(TEA)]: approved }, store)
    // the page is reloaded: nothing in memory, the review comes back from storage
    const restored = loadReviews(store)[reviewKey(TEA)]
    expect(restored?.approvedSig).toBe(first.prep.signature)
    expect(business(tea, TEA, restored).prep.status).toBe('approved')
  })

  it('an approval belongs to one business: it does not approve another', () => {
    const t = business(tea, TEA)
    const approved = approvePrep(null, t.prep, NOW)
    expect(business(plumber, PLUMBER, approved).prep.status).not.toBe('approved')
  })

  it('an approval lapses when the source video changes', () => {
    const t = business(tea, TEA)
    const approved = approvePrep(null, t.prep, NOW)
    expect(business(tea, TEA, approved, 'best_product', 'a-different-video').prep.status).not.toBe('approved')
  })

  it('a photo the customer chose by hand is kept, and choosing it withdraws an earlier approval', () => {
    const t = business(tea, TEA)
    const approved = approvePrep(null, t.prep, NOW)
    const other = t.prep.slots.flatMap((s) => s.alternatives).find(Boolean)
    if (other) {
      const changed = chooseForSlot(approved, 'logo', other)
      expect(changed.approvedSig).toBeUndefined()
      const again = business(tea, TEA, cleanReview(JSON.parse(JSON.stringify(changed))))
      expect(again.prep.slots.find((s) => s.key === 'logo')!.pick?.refId).toBe(other.refId)
    }
  })

  it('a plan with something missing cannot be approved', () => {
    const empty = business({ ...tea, business_profile: { name: 'Empty Co' }, discovered_assets: [], raw_candidates: [] }, 'https://empty.example/')
    expect(empty.prep.missing.length).toBeGreaterThan(0)
    expect(approvePrep(null, empty.prep, NOW)).toEqual({})
  })
})

describe('Scenario E: each business is shown the library videos that suit it', () => {
  const lib = { candidates: libraryTemplateCandidates() }
  const planFor = (fixture: unknown, website: string) => {
    const found = fromWorker(fixture)
    const refs = refsFromAssets(found.assets)
    const prep = prepareBusiness({ website, profile: found.profile, refs, roles, strategy: 'best_product', sourceVideoId: VIDEO, runStatus: 'done' })
    const host = new URL(website).host
    return summarizeBusinessPlan({ name: found.profile.name!, website }, found.profile, roles, NOW, prep, { ...lib, assets: assetsFromRefs(refs, host) })
  }

  it('a plumber is offered only general-purpose clips, each labelled as such, because the library has none made for plumbing', () => {
    const p = planFor(plumber, PLUMBER)
    expect(p.videos.length).toBeGreaterThan(0)
    expect(p.videos.every((v) => v.level === 'general')).toBe(true)
    expect(p.videos[0].reason).toContain('no plumbing-specific clip')
  })

  it('a business with a made-for niche in the library gets those clips, and a different business does not inherit them', () => {
    const restaurant = summarizeBusinessPlan({ name: 'Bella', website: 'https://bella.example/' }, { name: 'Bella', category: 'Italian restaurant', products: [{ name: 'Margherita pizza', source_url: 'https://bella.example/' }] } as never, roles, NOW, undefined, lib)
    expect(restaurant.videos.length).toBeGreaterThan(0)
    expect(restaurant.videos.some((v) => v.level === 'niche')).toBe(true)
    const p = planFor(plumber, PLUMBER)
    expect(p.videos.map((v) => v.id)).not.toEqual(restaurant.videos.map((v) => v.id))
  })

  it('a business with nothing published gets no suggestion, and no library means no suggestions', () => {
    expect(summarizeBusinessPlan({ name: 'Empty', website: 'https://e.example/' }, { name: 'Empty' } as never, roles, NOW, undefined, lib).videos).toEqual([])
    expect(summarizeBusinessPlan({ name: 'A', website: 'https://a.example/' }, { name: 'A', category: 'Italian restaurant' } as never, roles, NOW).videos).toEqual([])
  })

  it('the suggestions are in the campaign export, one cell per business', () => {
    const p = planFor(plumber, PLUMBER)
    const [head, row] = plansToCsv([p]).trim().split(/\r?\n/)
    expect(head.split(',')).toContain('suggested_videos')
    expect(row).toContain(p.videos[0].title.replace(/"/g, '""'))
  })
})
