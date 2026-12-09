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
// The panel re-renders on a short timer; one still pending when a test ends must not run after the browser environment is gone.
const redraw = () => { if (typeof document === 'undefined') return; mount.replaceChildren(panel.render()) }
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

const researched = async () => { click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw() }
const openFirst = () => { click($$('[data-outreach-research-row] button').find((b) => b.textContent === 'Details')!); redraw() }
type Rec = Record<string, { overrides: Record<string, string> }>
const research = () => draft.research as never as Rec
const slotKeys = (id: string) => Object.keys(research()[id]?.overrides || {}).filter((k) => k.startsWith('slot_'))

describe('pictures for the video and the page', () => {
  it('picture slots: a picture is given a job, it reaches only that prospect, and Clear removes it (VO-V09..V12, L03..L06)', async () => {
    await researched(); openFirst()
    const c1 = draft.contacts[0] as never; const c2 = draft.contacts[1] as never
    expect(panel.sceneValuesFor(c1)).toEqual({})
    const sel = $('[data-outreach-research-slot]') as HTMLSelectElement
    sel.value = 'product'; sel.dispatchEvent(new Event('change')); redraw()
    const v = panel.sceneValuesFor(c1) as Record<string, string>
    expect(v.productImageUrl).toMatch(/^https:/); expect(panel.sceneValuesFor(c2)).toEqual({}) // another prospect at the same business is not changed
    const again = $('[data-outreach-research-slot]') as HTMLSelectElement
    expect(again.options[0].textContent).toMatch(/^As: Product/)
    again.value = '__clear'; again.dispatchEvent(new Event('change')); redraw()
    expect(panel.sceneValuesFor(c1)).toEqual({})
  })
  it('the scenes card changes nothing until you tick it, shows who will get what, and "Prepare" fills only empty slots, only when pressed (VO-C05, L11)', async () => {
    await researched()
    click($('[data-outreach-scenes-toggle]')); redraw()
    expect((draft.scenes as never as { opening: { on: boolean } }).opening.on).toBe(false)
    const box = $('[data-outreach-scene-on-product]') as HTMLInputElement; box.checked = true; box.dispatchEvent(new Event('change')); redraw()
    expect((draft.scenes as never as { product: { on: boolean } }).product.on).toBe(true)
    expect($('[data-outreach-scenes-coverage]').textContent).toMatch(/Product scene: 0 of 4/)
    expect(($('[data-outreach-scenes-prepare]') as HTMLButtonElement).disabled).toBe(true) // nobody selected yet
    click($$('[data-outreach-research-row] input[type=checkbox]')[0]); redraw()
    const prep = $('[data-outreach-scenes-prepare]') as HTMLButtonElement; expect(prep.disabled).toBe(false)
    expect(slotKeys('1')).toEqual([])
    click(prep); redraw()
    expect(slotKeys('1').length).toBeGreaterThan(0); expect(slotKeys('4')).toEqual([]) // the others were not selected
    const before = JSON.stringify(research()['1'].overrides)
    click($('[data-outreach-scenes-prepare]')); redraw()
    expect(JSON.stringify(research()['1'].overrides)).toBe(before) // pressing again changes nothing
  })
  it('page settings and saved setups work from the card (VO-L02, L07..L13)', async () => {
    await researched()
    click($('[data-outreach-scenes-toggle]')); redraw()
    const on = $('[data-outreach-page-on]') as HTMLInputElement; on.checked = true; on.dispatchEvent(new Event('change')); redraw()
    const intro = $('[data-outreach-page-intro]') as HTMLInputElement; intro.value = 'Hi {{firstName}}<b>'; intro.dispatchEvent(new Event('change')); redraw()
    const pg = () => draft.pageSettings as never as { on: boolean; intro: string }
    expect(pg().on).toBe(true); expect(pg().intro).toBe('Hi {{firstName}}') // markup is removed
    const name = $('[data-outreach-profile-name]') as HTMLInputElement; name.value = 'Plumbers'; name.dispatchEvent(new Event('input'))
    click($('[data-outreach-profile-save]')); redraw()
    expect((draft.pageProfiles as never as { name: string }[]).map((p) => p.name)).toEqual(['Plumbers'])
    const off = $('[data-outreach-page-on]') as HTMLInputElement; off.checked = false; off.dispatchEvent(new Event('change')); redraw()
    expect(pg().on).toBe(false)
    const load = $('[data-outreach-profile-load]') as HTMLSelectElement; load.value = 'Plumbers'; load.dispatchEvent(new Event('change')); redraw()
    expect(pg().on).toBe(true)
    const pick = $('[data-outreach-profile-load]') as HTMLSelectElement; pick.value = 'Plumbers'
    click($('[data-outreach-profile-delete]')); redraw()
    expect((draft.pageProfiles as never as unknown[]).length).toBe(0)
  })
})

describe('messages and scripts on the card', () => {
  it('previews every message without sending, and can switch to the introduction wording (VO-C06, C08)', async () => {
    await researched()
    expect($('[data-outreach-research-drafts-box]')).toBeNull()
    click($('[data-outreach-research-drafts]')); redraw()
    const box = $('[data-outreach-research-drafts-box]'); expect(box.textContent).toMatch(/4 messages/); expect(box.textContent).toMatch(/Nothing is sent from here/)
    expect($$('[data-outreach-research-draft-row]').length).toBe(4)
    const before = JSON.stringify(draft.email)
    click($('[data-outreach-research-intro-email]')); redraw()
    expect(JSON.stringify(draft.email)).toBe(before) // previewing changes nothing
    click($('[data-outreach-research-intro-use]')); redraw()
    expect((draft.email as never as { subject: string }).subject).toBe('A quick video for {{company}}')
    expect(draft.campaign).toBeNull()
  })
  it('suggests the reviewed script for an industry you typed or approved, and not before (VO-S05)', async () => {
    await researched(); openFirst()
    expect($('[data-outreach-research-industry-script]')).toBeNull()
    const f = $('[data-outreach-research-field="industry"]') as HTMLInputElement; f.value = 'Plumbing and heating'; f.dispatchEvent(new Event('change')); redraw()
    const hint = $('[data-outreach-research-industry-script]'); expect(hint.getAttribute('data-outreach-research-industry-script')).toBe('trades')
    expect(hint.textContent).toMatch(/Trades and home services/)
    click(hint.querySelector('button')!); redraw()
    expect($('[data-outreach-research-industry-script]')).toBeNull() // already the chosen script
  })
})

describe('branches and structured facts on the card', () => {
  it('lets you pick which branch is theirs, and the address you can fill follows (VO-P06)', async () => {
    const c = JSON.parse(JSON.stringify(BEAM_CONTRACT)) as { business_profile: { locations: unknown[]; address?: string } }
    c.business_profile.address = ''
    c.business_profile.locations = [{ name: 'Leeds', address: '1 High St, Leeds', source_url: 'https://acme-plumbing.example/leeds' }, { name: 'York', address: '9 Low Rd, York', source_url: 'https://acme-plumbing.example/york' }]
    contractNow = c
    await researched(); openFirst()
    const pick = $('[data-outreach-research-branch]') as HTMLSelectElement
    expect(pick.options.length).toBe(2); expect(pick.textContent).toMatch(/Leeds/); expect(pick.textContent).toMatch(/York/)
    expect(mount.textContent).toMatch(/1 High St, Leeds/)
    pick.value = '1'; pick.dispatchEvent(new Event('change')); redraw()
    expect(mount.textContent).toMatch(/9 Low Rd, York/)
    expect((research()['1'].overrides as Record<string, string>).branch).toBe('1')
    const back = $('[data-outreach-research-branch]') as HTMLSelectElement; back.value = '0'; back.dispatchEvent(new Event('change')); redraw()
    expect((research()['1'].overrides as Record<string, string>).branch).toBeUndefined() // choosing the first again clears it
  })
})

describe('reusable brand profiles (VO-B11)', () => {
  it('saves only what you typed or approved, applies it to another prospect, re-checks it, and can delete it', async () => {
    await researched(); openFirst()
    const set = (key: string, v: string) => { const f = $(`[data-outreach-research-brand-field="${key}"]`) as HTMLInputElement; f.value = v; f.dispatchEvent(new Event('change')); redraw() }
    set('color', '#0A5CFF'); set('slogan', 'Fixed right, first time')
    const name = $('[data-outreach-brand-profile-name]') as HTMLInputElement; name.value = '  Acme group '; click($('[data-outreach-brand-profile-save]')); redraw()
    const saved = draft.brandProfiles as never as { name: string; values: Record<string, string> }[]
    expect(saved).toHaveLength(1); expect(saved[0].name).toBe('Acme group'); expect(saved[0].values).toEqual({ color: '#0a5cff', slogan: 'Fixed right, first time' }) // nothing from the unreviewed scan
    // Apply to the prospect at the other business.
    click($$('[data-outreach-research-row] button').filter((b) => b.textContent === 'Details' || b.textContent === 'Hide')[0]); redraw() // close the first
    click($$('[data-outreach-research-row]')[3].querySelector('button:last-of-type')!); redraw()
    const pick = $('[data-outreach-brand-profile-pick]') as HTMLSelectElement; pick.value = 'Acme group'; pick.dispatchEvent(new Event('change')); redraw()
    expect(research()['4'].overrides).toMatchObject({ color: '#0a5cff', slogan: 'Fixed right, first time' })
    expect(research()['2']?.overrides?.color).toBeUndefined() // nobody else changed
    // A stored profile is never trusted as stored.
    draft.brandProfiles = [{ name: 'Bad', values: { color: 'red;}', slogan: '<script>x</script>', logo: 'javascript:alert(1)' } }] as never; redraw()
    const pick2 = $('[data-outreach-brand-profile-pick]') as HTMLSelectElement; pick2.value = 'Bad'; pick2.dispatchEvent(new Event('change')); redraw()
    expect(research()['4'].overrides.color).toBe('#0a5cff'); expect(research()['4'].overrides.slogan).not.toMatch(/</); expect(research()['4'].overrides.logo).toBeUndefined()
    const pick3 = $('[data-outreach-brand-profile-pick]') as HTMLSelectElement; pick3.value = 'Bad'; click($('[data-outreach-brand-profile-delete]')); redraw()
    expect((draft.brandProfiles as never as unknown[]).length).toBe(0)
  })
  it('refuses to save an empty brand', async () => {
    await researched(); openFirst()
    const name = $('[data-outreach-brand-profile-name]') as HTMLInputElement; name.value = 'Empty'; click($('[data-outreach-brand-profile-save]')); redraw()
    expect((draft.brandProfiles as never as unknown[]).length).toBe(0); expect(mount.textContent).toMatch(/at least one brand value of your own/)
  })
})

describe('website finder (VO-P05)', () => {
  const withFinder = (answer: unknown) => {
    panel = createResearchPanel({ getDraft: () => draft, persist: () => { saves++ }, rerender: redraw, ui: ui as never, client: { ...fakeClient(), resolveWebsite: async () => answer } as never, store: memStore() as never })
    redraw()
  }
  it('offers it only for a prospect with no website, shows what it found, and writes nothing until you say so', async () => {
    withFinder({ website: 'https://co3.example/', confidence: 0.82, evidence: ['the email domain matches'] })
    expect($$('[data-outreach-research-find-site]').map((b) => b.getAttribute('data-outreach-research-find-site'))).toEqual(['3'])
    click($('[data-outreach-research-find-site]')); await flush(); redraw()
    const box = $('[data-outreach-research-found-site]'); expect(box.textContent).toMatch(/co3\.example/); expect(box.textContent).toMatch(/82%/); expect(box.textContent).toMatch(/email domain matches/)
    expect((draft.contacts[2] as never as { website: string }).website).toBe('') // a guess is never applied by itself
    click($('[data-outreach-research-use-site]')); redraw()
    expect((draft.contacts[2] as never as { website: string }).website).toBe('https://co3.example/')
    expect($$('[data-outreach-research-find-site]')).toHaveLength(0)
  })
  it('"Not theirs" and "nothing found" leave the contact alone', async () => {
    withFinder({ website: 'https://wrong.example/', confidence: 0.4, evidence: [] })
    click($('[data-outreach-research-find-site]')); await flush(); redraw()
    click($$('[data-outreach-research-found-site] button').find((b) => b.textContent === 'Not theirs')!); redraw()
    expect((draft.contacts[2] as never as { website: string }).website).toBe(''); expect($('[data-outreach-research-found-site]')).toBeNull()
    withFinder(null)
    click($('[data-outreach-research-find-site]')); await flush(); redraw()
    expect($('[data-outreach-research-found-site]').textContent).toMatch(/No website could be confirmed/)
  })
  it('the client sends only the business name and email, and treats any failure as "not found"', async () => {
    const { createResearchClient } = await import('../../research/client.js')
    let sent: { url?: string; body?: Record<string, unknown> } = {}
    const ok = createResearchClient({ fetchImpl: (async (url: string, init: RequestInit) => { sent = { url, body: JSON.parse(String(init.body)) }; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true, website: 'https://co3.example', confidence: 0.9, evidence: ['x'] }) } }) as never })
    expect(await ok.resolveWebsite({ name: 'Co3', email: 'a@co3.example' })).toMatchObject({ website: 'https://co3.example/' })
    expect(sent.url).toBe('/api/personalization/resolve-website'); expect(sent.body).toEqual({ name: 'Co3', email: 'a@co3.example' })
    expect(await ok.resolveWebsite({ name: '  ' })).toBeNull()
    expect(await createResearchClient({ fetchImpl: (async () => { throw new Error('x') }) as never }).resolveWebsite({ name: 'Co3' })).toBeNull()
    expect(await createResearchClient({ fetchImpl: (async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ ok: true, website: null }) })) as never }).resolveWebsite({ name: 'Co3' })).toBeNull()
  })
})
