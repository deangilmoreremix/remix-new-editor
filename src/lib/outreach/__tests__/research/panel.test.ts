// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createResearchPanel, ENABLED_BATCH } from '../../../../components/outreach/ResearchPanel.js'
import { registerTokenSource, contactValues, defaultDraft } from '../../draft.js'
import { BEAM_CONTRACT } from './fixtures'

const el = (tag: string, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
const ui = {
  el,
  button: (label: string) => { const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; return b },
  card: (title?: string) => { const c = el('section'); if (title) c.appendChild(el('h2', '', title)); return c },
  field: (label: string, input: HTMLElement, hint?: string) => { const w = el('label'); w.append(el('span', '', label), input); if (hint) w.appendChild(el('span', '', hint)); return w },
  textInput: (value = '', ph = '') => { const i = el('input') as HTMLInputElement; i.value = value; i.placeholder = ph; return i },
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
const flush = async () => { for (let i = 0; i < 12; i++) await tick(2) }

let draft: ReturnType<typeof defaultDraft>; let saves = 0; let mount: HTMLElement; let panel: ReturnType<typeof createResearchPanel>
let starts: string[]; let cancels: string[]; let mode: 'ok' | 'fail'; let contractNow: unknown = BEAM_CONTRACT
const memStore = () => { const m = new Map<string, unknown>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: unknown) => { m.set(k, v) } } }
const fakeClient = () => ({
  start: async ({ website, jobId }: { website: string; jobId: string }) => { starts.push(website); return mode === 'fail' ? { ok: false, retryable: false, error: 'refused' } : { ok: true, jobId } },
  follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: contractNow } }),
  cancel: async (id: string) => { cancels.push(id); return { ok: true } },
})
const redraw = () => { mount.replaceChildren(panel.render()) }
const $ = (sel: string) => mount.querySelector(sel) as HTMLElement
const $$ = (sel: string) => [...mount.querySelectorAll(sel)] as HTMLElement[]
const click = (n: Element) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }))

function contact(id: string, site: string, over = {}) { return { id, firstName: `P${id}`, lastName: '', email: `${id}@x.example`, company: `Co${id}`, website: site, address: '', ...over } }

beforeEach(() => {
  draft = defaultDraft(); draft.contacts = [contact('1', 'https://acme-plumbing.example'), contact('2', 'https://acme-plumbing.example'), contact('3', ''), contact('4', 'https://other.example')] as never
  saves = 0; starts = []; cancels = []; mode = 'ok'; contractNow = BEAM_CONTRACT
  mount = document.body.appendChild(el('div'))
  panel = createResearchPanel({ getDraft: () => draft, persist: () => { saves++ }, rerender: redraw, ui: ui as never, client: fakeClient() as never, store: memStore() as never })
  redraw()
})
afterEach(() => { registerTokenSource(null); document.body.replaceChildren() })

describe('Research card', () => {
  it('lists every prospect as not researched, with their website', () => {
    expect($$('[data-outreach-research-row]')).toHaveLength(4)
    expect($$('[data-outreach-research-status]').map((n) => n.getAttribute('data-outreach-research-status'))).toEqual(['idle', 'idle', 'idle', 'idle'])
    expect(mount.textContent).toMatch(/no website/)
    expect($('[data-outreach-research-counts]').textContent).toMatch(/0 ready · 0 missing something · 4 not researched/)
  })
  it('"Research selected" is off until someone is selected, and the plan shows exactly the chosen ones', async () => {
    const sel = $('[data-outreach-research-selected]') as HTMLButtonElement
    expect(sel.disabled).toBe(true)
    click(($$('[data-outreach-research-row] input[type=checkbox]'))[0]); redraw()
    expect(($('[data-outreach-research-selected]') as HTMLButtonElement).disabled).toBe(false)
    expect($('[data-outreach-research-selected]').textContent).toBe('Research selected (1)')
    click($('[data-outreach-research-selected]')); redraw()
    const plan = $('[data-outreach-research-plan]').textContent!
    expect(plan).toMatch(/1 prospect chosen: 1 website to read/); expect(plan).toMatch(/No cost is shown because none has been measured/)
    expect(starts).toEqual([]) // nothing starts until Start is pressed
  })
  it('"Research all" shows skipped prospects with the reason and shares one read between contacts at one business', async () => {
    click($('[data-outreach-research-all]')); redraw()
    const plan = $('[data-outreach-research-plan]').textContent!
    expect(plan).toMatch(/4 prospects chosen: 2 websites to read/); expect(plan).toMatch(/Skipped P3: no website/); expect(plan).toMatch(/share one read/)
    click($('[data-outreach-research-start]')); await flush(); redraw()
    expect(starts.sort()).toEqual(['https://acme-plumbing.example', 'https://other.example']) // two sites, not three
    expect($$('[data-outreach-research-status]').map((n) => n.getAttribute('data-outreach-research-status'))).toEqual(['complete', 'complete', 'idle', 'complete'])
    expect(saves).toBeGreaterThan(0)
  })
  it('a finished prospect whose stored profile is gone says "Needs research again", not "Done", and the normal Research path reads it again', async () => {
    const m = new Map<string, unknown>(); const store = { get: (k: string) => m.get(k) ?? null, set: (k: string, v: unknown) => { m.set(k, v) } }
    panel = createResearchPanel({ getDraft: () => draft, persist: () => { saves++ }, rerender: redraw, ui: ui as never, client: fakeClient() as never, store: store as never }); redraw()
    click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw()
    const statuses = () => $$('[data-outreach-research-status]').map((n) => n.getAttribute('data-outreach-research-status'))
    expect(statuses()).toEqual(['complete', 'complete', 'idle', 'complete'])
    draft.research['1'] = { ...draft.research['1'], approved: { product: 'water heaters' } } as never
    m.clear(); redraw() // the shared store dropped every profile; the campaign records still say complete
    expect(statuses()).toEqual(['needsAgain', 'needsAgain', 'idle', 'needsAgain'])
    expect($$('[data-outreach-research-status]')[0].textContent).toBe('Needs research again')
    expect($('[data-outreach-research-counts]').textContent).toMatch(/0 ready · 0 missing something · 1 not researched · 0 failed or blocked · 3 need research again/) // each prospect is in one group only
    click($('[data-outreach-research-review]')); redraw() // Campaign review classifies them the same way as the counts line
    expect($('[data-outreach-research-review-box]').textContent).toMatch(/0 ready · 3 missing something/); expect($('[data-outreach-research-review-box]').textContent).toMatch(/Needs research again/)
    click($('[data-outreach-research-review]')); redraw()
    click($$('[data-outreach-research-row] button').find((b) => b.textContent === 'Details')!); redraw()
    expect($('[data-outreach-research-detail]').textContent).toMatch(/no longer on this device/)
    starts = []; click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw()
    expect(starts.sort()).toEqual(['https://acme-plumbing.example', 'https://other.example'])
    expect(statuses()).toEqual(['complete', 'complete', 'idle', 'complete'])
    expect((draft.research['1'] as { approved: object }).approved).toMatchObject({ product: 'water heaters' }) // the user's own approval survives the re-read
  })
  it('cancelling the plan starts nothing', () => {
    click($('[data-outreach-research-all]')); redraw(); click($$('[data-outreach-research-plan] button')[1]); redraw()
    expect($('[data-outreach-research-plan]')).toBeNull(); expect(starts).toEqual([])
  })
  it('lets a long quick scan list start (free), with a note, but refuses a deep scan above the enabled size, with the reason', async () => {
    draft.contacts = Array.from({ length: ENABLED_BATCH + 5 }, (_, i) => contact(String(i + 1), `https://site${i}.example`)) as never
    redraw(); const depth = $('[data-outreach-research-depth]') as HTMLSelectElement; depth.value = 'deep'; depth.dispatchEvent(new Event('change')); redraw(); click($('[data-outreach-research-all]')); redraw()
    expect($('[data-outreach-research-plan]').textContent).toMatch(new RegExp(`more than ${ENABLED_BATCH} new websites`))
    expect(($('[data-outreach-research-start]') as HTMLButtonElement).disabled).toBe(true)
  })
  it('shows a failed prospect with its error and retries only that one', async () => {
    mode = 'fail'; click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw()
    expect($$('[data-outreach-research-status]')[0].textContent).toMatch(/Failed/); expect(mount.textContent).toMatch(/refused/)
    expect($('[data-outreach-research-retry]').textContent).toBe('Retry failed (3)')
    mode = 'ok'; starts.length = 0; click($('[data-outreach-research-retry]')); await flush(); redraw()
    expect(starts.sort()).toEqual(['https://acme-plumbing.example', 'https://other.example'])
    expect($$('[data-outreach-research-status]').map((n) => n.getAttribute('data-outreach-research-status'))[2]).toBe('idle') // no website: never queued
  })
})

describe('after research', () => {
  const researched = async () => { click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw() }
  const openFirst = () => { click($$('[data-outreach-research-row] button').find((b) => b.textContent === 'Details')!); redraw() }
  it('filters the list by an approved city and select-all picks only the shown ones (VO-P11)', async () => {
    await researched()
    expect($$('[data-outreach-research-filter]')).toHaveLength(0) // nothing approved yet: nothing to group by
    const research = draft.research as Record<string, { overrides: Record<string, string> }>
    research['1'].overrides = { city: 'Tampa' }
    research['4'].overrides = { city: 'Miami' }
    redraw()
    const sel = $('[data-outreach-research-filter="city"]') as HTMLSelectElement
    expect(sel).not.toBeNull()
    sel.value = 'Tampa'; sel.dispatchEvent(new Event('change')); redraw()
    expect($$('[data-outreach-research-row]')).toHaveLength(1)
    expect(mount.textContent).toMatch(/Showing 1 of 4/)
    click($('[aria-label="Select every prospect"]')); redraw()
    expect(panel.selected.size).toBe(1) // not the hidden three
  })
  it('shows brand details with sources and records testimonial permission (VO-B04..B10)', async () => {
    await researched(); openFirst()
    const brand = $('[data-outreach-research-brand]'); expect(brand).not.toBeNull()
    expect(brand.textContent).toMatch(/#0a5cff/); expect(brand.textContent).toMatch(/Fixed right, first time/); expect(brand.textContent).toMatch(/Inter/)
    const cb = $('[data-outreach-research-testimonial]') as HTMLInputElement; expect(cb.checked).toBe(false)
    cb.checked = true; cb.dispatchEvent(new Event('change')); redraw()
    expect(($('[data-outreach-research-testimonial]') as HTMLInputElement).checked).toBe(true)
    const f = $('[data-outreach-research-brand-field="slogan"]') as HTMLInputElement; f.value = 'My slogan'; f.dispatchEvent(new Event('change')); redraw()
    expect(($('[data-outreach-research-brand]').textContent)).toMatch(/My slogan \(yours\)/)
  })
  it('refreshing shows what changed and keeps approvals and typed values (VO-B12)', async () => {
    await researched()
    const recs = draft.research as Record<string, { overrides: Record<string, string> }>
    recs['1'].overrides = { slogan: 'Mine', city: 'Tampa' }
    const before = starts.length
    // Without refresh a stored result is not read again.
    click($$('[data-outreach-research-row] input[type=checkbox]')[0]); redraw(); click($('[data-outreach-research-selected]')); redraw()
    expect($('[data-outreach-research-plan]').textContent).toMatch(/already stored/)
    click($('[data-outreach-research-start]')); await flush(); redraw()
    expect(starts.length).toBe(before)
    // With refresh it is read again and the difference is shown.
    const c2 = JSON.parse(JSON.stringify(BEAM_CONTRACT)) as { business_profile: { testimonials: unknown[]; services?: unknown[] } }
    c2.business_profile.testimonials = []
    c2.business_profile.services = [...(c2.business_profile.services || []), { name: 'Water heater repair', source_url: 'https://acme-plumbing.example/services' }]
    contractNow = c2
    click($('[data-outreach-research-refresh]')); redraw()
    click($('[data-outreach-research-start]')); await flush(); redraw()
    expect(starts.length).toBe(before + 1)
    expect(recs['1'].overrides).toEqual({ slogan: 'Mine', city: 'Tampa' })
    openFirst()
    const box = $('[data-outreach-research-changes]')
    expect(box).not.toBeNull()
    expect(box.textContent).toMatch(/Water heater repair/)
    expect(box.textContent).toMatch(/Your approvals and typed values were kept/)
    click(box.querySelector('button')!); redraw()
    expect($('[data-outreach-research-changes]')).toBeNull()
  })
  it('a picture and a colour reach one prospect\'s thumbnail only when chosen (VO-T02, T04, T05)', async () => {
    await researched(); openFirst()
    const c1 = draft.contacts[0] as never
    const settings = { bannerColor: '#000000', textColor: '#ffffff' } as never
    expect(panel.thumbExtrasFor(c1, settings).styled).toBe(false)
    const btn = $('[data-outreach-research-thumb-image]') as HTMLButtonElement
    expect(btn.disabled).toBe(false); click(btn); redraw()
    const x = panel.thumbExtrasFor(c1, settings)
    expect(x.image).toMatch(/^https:/); expect(panel.thumbExtrasFor(draft.contacts[3] as never, settings).image).toBe('')
    const f = $('[data-outreach-research-brand-field="color"]') as HTMLInputElement; f.value = '#0a5cff'; f.dispatchEvent(new Event('change')); redraw()
    expect(panel.thumbExtrasFor(c1, settings).settings.bannerColor).toBe('#0a5cff')
    click($('[data-outreach-research-thumb-image]')); redraw()
    expect(panel.thumbExtrasFor(c1, settings).image).toBe('')
  })
  it('a logo only reaches the thumbnail once the user picks it, and picking it again clears the choice (VO-T01)', async () => {
    await researched(); openFirst()
    const c1 = draft.contacts[0] as never
    expect(panel.approvedLogoFor(c1)).toBe('') // recommended is only a suggestion
    expect($$('[data-outreach-research-logos] img').length).toBeGreaterThan(0)
    const use = $('[data-outreach-research-logos] button'); expect(use.textContent).toBe('Use this logo'); click(use); redraw()
    expect(panel.approvedLogoFor(c1)).toMatch(/^https:\/\/acme-plumbing\.example\/img\/logo/)
    expect($('[data-outreach-research-logos] button').textContent).toBe('Chosen')
    click($('[data-outreach-research-logos] button')); redraw()
    expect(panel.approvedLogoFor(c1)).toBe('')
    expect(panel.approvedLogoFor({ id: 'zzz' } as never)).toBe('') // an unresearched contact has no chosen logo
  })
  it('shows what was found with its page, ideas with their limits, and never presents an offer as current', async () => {
    await researched(); openFirst()
    const d = $('[data-outreach-research-detail]').textContent!
    expect(d).toMatch(/Acme Plumbing/); expect(d).toMatch(/Water heater/); expect(d).toMatch(/Offer \(unreviewed\)/)
    expect(d).toMatch(/not found on those pages/i)
    expect($('[data-outreach-opportunity="VO-O04"]').textContent).toMatch(/unreviewed, not as currently running/)
    expect($('[data-outreach-opportunity]').textContent).toMatch(/Limit:/)
    expect(d).toMatch(/promise no result/)
    const links = $$('[data-outreach-research-detail] a'); expect(links.length).toBeGreaterThan(3)
    for (const a of links) { expect((a as HTMLAnchorElement).rel).toBe('noopener noreferrer'); expect((a as HTMLAnchorElement).href).toMatch(/^https:/) }
  })
  it('a script uses only what the user approved, drops what is missing, and the greeting tokens agree with the written text', async () => {
    await researched(); openFirst()
    ;(($('[data-outreach-research-script]')).textContent) // intro by default
    const sel = $$('select').find((s) => s.getAttribute('aria-label') === 'Script type') as HTMLSelectElement; sel.value = 'product'; sel.dispatchEvent(new Event('change')); redraw()
    expect($('[data-outreach-research-script]').textContent).toBe('Hi P1, I made this short video for Co1.') // no product approved: that sentence is left out
    const input = $('[data-outreach-research-field="product"]') as HTMLInputElement; input.value = 'tankless heaters'; input.dispatchEvent(new Event('change')); redraw()
    expect($('[data-outreach-research-script]').textContent).toMatch(/I noticed tankless heaters/)
    // This script is longer than the spoken greeting allows, so it becomes the recording script and the greeting is left alone (Generate would refuse it).
    const before = draft.greeting
    click($('[data-outreach-research-use-greeting]')); redraw()
    expect(draft.greeting).toBe(before)
    // The teleprompter fills no {{tokens}}, so the script is saved already written for this prospect: exactly what the preview shows.
    expect(draft.script).toBe($('[data-outreach-research-script]').textContent); expect(draft.script).toMatch(/tankless heaters/); expect(draft.script).not.toMatch(/\{\{/)
    expect($('[data-outreach-research-use-greeting]').textContent).toBe('Use as my recording script')
    expect(contactValues(draft.contacts[0] as never).product).toBe('tankless heaters') // the spoken greeting resolves from the same approved value
    expect(contactValues(draft.contacts[3] as never)).not.toHaveProperty('product') // another prospect is untouched
  })
  it('keeps the user’s picks (background, rejected image, typed values) after the page redraws', async () => {
    await researched(); openFirst()
    const use = $$('button').filter((b) => b.textContent === 'Use')[0]; click(use); redraw()
    expect(draft.research['1'].selectedBackground).toMatchObject({ assetId: expect.any(String) })
    const rej = $$('button').filter((b) => b.textContent === 'Not this')[0]; click(rej); redraw()
    expect(draft.research['1'].rejectedAssets).toHaveLength(1)
    const before = JSON.stringify(draft.research['1'].selectedBackground)
    click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw()
    expect(JSON.stringify(draft.research['1'].selectedBackground)).toBe(before) // running again does not wipe it
    expect(draft.research['1'].rejectedAssets).toHaveLength(1)
  })
  it('stop cancels pending work and tells the service', async () => {
    const slow = { ...fakeClient(), follow: () => new Promise(() => {}) }
    panel = createResearchPanel({ getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, client: slow as never, store: memStore() as never }); redraw()
    click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw()
    expect($$('[data-outreach-research-status]')[0].getAttribute('data-outreach-research-status')).toBe('running')
    click($('[data-outreach-research-stop]')); await flush(); redraw()
    expect($$('[data-outreach-research-status]').slice(0, 2).map((n) => n.getAttribute('data-outreach-research-status'))).toEqual(['cancelled', 'cancelled'])
    expect(cancels.length).toBeGreaterThan(0)
  })
  it('work that was running when the page closed is "can be resumed", not "running"', async () => {
    const d2 = defaultDraft(); d2.contacts = [contact('1', 'https://acme-plumbing.example')] as never
    d2.research = { 1: { contactId: '1', identity: 'acme-plumbing.example', depth: 'deep', jobId: 'jobX', status: 'running', approved: {}, overrides: {}, rejectedAssets: [], selectedBackground: null, snapshot: null } } as never
    const m = document.body.appendChild(el('div'))
    const p2 = createResearchPanel({ getDraft: () => d2, persist: () => {}, rerender: () => {}, ui: ui as never, client: fakeClient() as never, store: memStore() as never }); await tick(); m.replaceChildren(p2.render())
    expect(m.querySelector('[data-outreach-research-status]')!.getAttribute('data-outreach-research-status')).toBe('resumable')
    expect((m.querySelector('[data-outreach-research-resume]') as HTMLElement).textContent).toBe('Resume (1)')
  })
  it('shows nothing to research when there are no contacts', () => {
    draft.contacts = [] as never; redraw(); expect($$('[data-outreach-research-row]')).toHaveLength(0); expect($('[data-outreach-research-all]')).toBeNull()
  })
})
