// @vitest-environment jsdom
// The last partial items: a customer quote as text (B10), the branch's own location picture (V05), product and service pictures (T04, T05, P07, P08),
// a logo's file type (B03), fonts every computer has (B05), and what background each prospect will get (V04, V14).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createResearchPanel } from '../../../../components/outreach/ResearchPanel.js'
import { defaultDraft, backgroundNote, siteKey } from '../../draft.js'
import { researchValues, buildText, SCRIPT_TEMPLATES } from '../../research/personalize.js'
import { suggestSlots } from '../../research/scenes.js'
import { picturesFor, itemForPicture, pictureForItem, categoryLabel, logoFormat, samePage } from '../../research/pictures.js'
import { drawBrandCard } from '../../brandCardImage.js'
import { applyBackground, applyBrandCard } from '../../research/apply.js'
import { thumbExtras } from '../../research/thumbs.js'
import { drawThumbnail, safeFontFamily, SAFE_FONTS, thumbSettings } from '../../thumbnail.js'
import { BEAM_CONTRACT } from './fixtures'

const H = 'https://acme-plumbing.example'
// A scan result with usable pictures: a product and a service picture on their own pages, a storefront on each branch's page, a PNG and a JPG logo, and a font every computer has.
const CONTRACT = {
  ...BEAM_CONTRACT,
  discovered_assets: [
    { id: 'a_logo', source_url: `${H}/img/logo.png`, preview_url: `${H}/img/logo.png`, category: 'logo', quality_score: 0.9, source_page: `${H}/` },
    { id: 'a_logo2', source_url: `${H}/img/logo-old.jpg`, preview_url: `${H}/img/logo-old.jpg`, category: 'logo', quality_score: 0.4, source_page: `${H}/` },
    { id: 'a_prod', source_url: `${H}/img/heater.jpg`, preview_url: `${H}/img/heater.jpg`, category: 'product', quality_score: 0.8, relevance_score: 0.9, source_page: `${H}/products/heater` },
    { id: 'a_serv', source_url: `${H}/img/drain.jpg`, preview_url: `${H}/img/drain.jpg`, category: 'service', quality_score: 0.7, relevance_score: 0.8, source_page: `${H}/services/drains` },
    { id: 'a_store1', source_url: `${H}/img/tampa.jpg`, preview_url: `${H}/img/tampa.jpg`, category: 'storefront', source_page: `${H}/locations/tampa` },
    { id: 'a_store2', source_url: `${H}/img/orlando.jpg`, preview_url: `${H}/img/orlando.jpg`, category: 'storefront', source_page: `${H}/locations/orlando` },
  ],
  business_profile: {
    ...BEAM_CONTRACT.business_profile,
    brand: { ...BEAM_CONTRACT.business_profile.brand, typography: 'Georgia' },
    locations: [
      { name: 'Tampa', address: '12 Main St, Tampa FL', source_url: `${H}/locations/tampa` },
      { name: 'Orlando', address: '5 Oak Ave, Orlando FL', source_url: `${H}/locations/orlando` },
    ],
  },
}

// ---------------------------------------------------------------- pure logic
const profile = (() => {
  // normalizeBeam is what the panel uses; go through the panel's own path elsewhere. Here a hand-made profile is enough for the helpers.
  const m = (v: unknown, sourceUrl: string) => ({ value: v, sourceUrl })
  return {
    assets: CONTRACT.discovered_assets.map((a) => ({ id: a.id, url: a.preview_url, sourceUrl: a.source_page, category: a.category, qualityScore: a.quality_score, relevanceScore: a.relevance_score })),
    products: [m({ name: 'Water heater' }, `${H}/products/heater`)], services: [m({ name: 'Drain cleaning' }, `${H}/services/drains`)],
    locations: [m({ name: 'Tampa' }, `${H}/locations/tampa`), m({ name: 'Orlando' }, `${H}/locations/orlando`)],
  }
})()

describe('pictures: labels, pairing with a product or service, logo file type (T04, T05, P07, P08, B03)', () => {
  it('labels each picture with what the scan called it', () => {
    expect(categoryLabel('product')).toBe('Product picture'); expect(categoryLabel('completed_work')).toMatch(/Service picture/); expect(categoryLabel('weird_thing')).toBe('weird thing')
  })
  it('lists only the pictures for that kind, best first, never a rejected or unsafe one', () => {
    expect(picturesFor(profile, {}, 'product').map((a: { id: string }) => a.id)).toEqual(['a_prod'])
    expect(picturesFor(profile, { rejectedAssets: [`${H}/img/heater.jpg`] }, 'product')).toEqual([])
    const unsafe = { assets: [{ id: 'x', url: 'http://169.254.169.254/x', category: 'product', sourceUrl: '' }] }
    expect(picturesFor(unsafe, {}, 'product')).toEqual([])
  })
  it('pairs a picture with the product or service found on the same page', () => {
    expect(itemForPicture(profile, profile.assets[2])).toEqual({ kind: 'product', name: 'Water heater' })
    expect(itemForPicture(profile, profile.assets[3])).toEqual({ kind: 'service', name: 'Drain cleaning' })
    expect(itemForPicture(profile, profile.assets[0])).toBeNull()
    expect(pictureForItem(profile, {}, 'product', 'water HEATER')).toBe(`${H}/img/heater.jpg`)
    expect(pictureForItem(profile, {}, 'service', 'nothing here')).toBe('')
    expect(samePage(`${H}/a/`, `${H}/A#x`)).toBe(true); expect(samePage(`${H}/a`, `${H}/b`)).toBe(false); expect(samePage('', '')).toBe(false)
  })
  it('says what a logo file type can do, without claiming it is transparent', () => {
    expect(logoFormat(`${H}/l.png`)).toMatchObject({ format: 'png', mayBeTransparent: true }); expect(logoFormat(`${H}/l.svg?v=2`).mayBeTransparent).toBe(true)
    expect(logoFormat(`${H}/l.jpeg`)).toMatchObject({ format: 'jpg', mayBeTransparent: false }); expect(logoFormat(`${H}/l`).note).toBe('File type unknown')
    expect(logoFormat(`${H}/l.png`).note).toMatch(/may have a transparent/)
  })
})

describe('the location picture follows the branch you picked (V05)', () => {
  it('suggests the picture from the picked branch’s own page, and the first one when none matches', () => {
    expect(suggestSlots({ overrides: {} }, profile).location).toBe(`${H}/img/tampa.jpg`)
    expect(suggestSlots({ overrides: { branch: '1' } }, profile).location).toBe(`${H}/img/orlando.jpg`)
    expect(suggestSlots({ overrides: { branch: 7 } }, profile).location).toBe(`${H}/img/tampa.jpg`) // a branch that does not exist: the first
    const noMatch = { ...profile, locations: [{ value: { name: 'X' }, sourceUrl: `${H}/elsewhere` }] }
    expect(suggestSlots({ overrides: {} }, noMatch).location).toBe(`${H}/img/tampa.jpg`)
  })
})

describe('a customer quote as text (B10)', () => {
  const rec = (a: Record<string, unknown>) => ({ approved: a, overrides: {} })
  it('is a value only when you chose that quote AND permission for it is ticked', () => {
    expect(researchValues(rec({})).values.testimonial).toBeUndefined()
    expect(researchValues(rec({ testimonialQuote: 'Fast and tidy.', testimonialQuoteId: 'q1' })).values.testimonial).toBeUndefined() // chosen, but no permission
    const ok = researchValues(rec({ testimonialQuote: 'Fast and tidy.', testimonialQuoteId: 'q1', testimonialPermission: { q1: true } }))
    expect(ok.values.testimonial).toBe('Fast and tidy.')
    const withdrawn = researchValues(rec({ testimonialQuote: 'Fast and tidy.', testimonialQuoteId: 'q1', testimonialPermission: { q1: false } }))
    expect(withdrawn.values.testimonial).toBeUndefined(); expect(withdrawn.left.find((l: { token: string }) => l.token === 'testimonial').reason).toMatch(/withdrawn/)
    const other = researchValues(rec({ testimonialQuote: 'Fast and tidy.', testimonialQuoteId: 'q1', testimonialPermission: { q2: true } }))
    expect(other.values.testimonial).toBeUndefined() // permission for a different quote is not permission for this one
  })
  it('the customer-quote script uses the quote when allowed and drops the sentence when not', () => {
    const t = SCRIPT_TEMPLATES.testimonial.text
    const withQuote = buildText(t, { firstName: 'Mike', company: 'Acme' }, rec({ testimonialQuote: 'Fast and tidy.', testimonialQuoteId: 'q1', testimonialPermission: { q1: true } }))
    expect(withQuote.text).toContain('“Fast and tidy.”')
    const without = buildText(t, { firstName: 'Mike', company: 'Acme' }, rec({}))
    expect(without.text).not.toMatch(/customer say|\{\{/); expect(without.left.some((l: { token: string }) => l.token === 'testimonial')).toBe(true)
    // A customer's words are used whole or not at all: a quote over the limit is left out with the reason, never cut short.
    const long = researchValues(rec({ testimonialQuote: 'x'.repeat(500), testimonialQuoteId: 'q1', testimonialPermission: { q1: true } }))
    expect(long.values.testimonial).toBeUndefined()
    expect(long.left.find((l: { token: string }) => l.token === 'testimonial').reason).toMatch(/longer than 200 characters and is not cut short/)
    const exact = researchValues(rec({ testimonialQuote: 'y'.repeat(200), testimonialQuoteId: 'q1', testimonialPermission: { q1: true } }))
    expect(exact.values.testimonial).toHaveLength(200)
  })
})

describe('fonts every computer already has (B05)', () => {
  it('only a font on the safe list is used; anything else is ignored', () => {
    expect(safeFontFamily('georgia')).toBe('Georgia'); expect(safeFontFamily(' Times New Roman ')).toBe('Times New Roman'); expect(safeFontFamily('Proxima Nova')).toBe('')
    expect(safeFontFamily('Arial", sans-serif; background:url(x)')).toBe(''); expect(SAFE_FONTS.length).toBeGreaterThan(5)
  })
  it('a chosen safe font reaches the thumbnail settings and the drawn text; an unsafe one does not', () => {
    const base = thumbSettings({})
    expect(thumbExtras({ overrides: { font: 'Georgia' } }, base).settings.fontFamily).toBe('Georgia')
    expect(thumbExtras({ overrides: { font: 'Georgia' } }, base).styled).toBe(true)
    expect(thumbExtras({ overrides: { font: 'Proxima Nova' } }, base).settings.fontFamily).toBeUndefined()
    expect(thumbExtras({ overrides: {} }, base).settings).toBe(base)
    const fonts: string[] = []
    const ctx: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : () => ctx),
      set: (t, k: string, v) => { if (k === 'font') fonts.push(String(v)); t[k] = v; return true },
    })
    drawThumbnail(ctx as never, { text: 'Hello Acme', width: 640, height: 360, fontFamily: 'Georgia' })
    expect(fonts.some((f) => f.includes('"Georgia", Inter'))).toBe(true)
    fonts.length = 0
    drawThumbnail(ctx as never, { text: 'Hello Acme', width: 640, height: 360, fontFamily: 'Evil", x' })
    expect(fonts.some((f) => f.includes('Evil'))).toBe(false); expect(fonts.some((f) => /800 \d+px Inter/.test(f))).toBe(true)
  })
  it('two prospects share a rendered thumbnail only when the font matches too', async () => {
    const { styleKey } = await import('../../research/thumbs.js')
    const base = thumbSettings({})
    expect(styleKey(thumbExtras({ overrides: { font: 'Georgia' } }, base))).not.toBe(styleKey(thumbExtras({ overrides: {} }, base)))
  })
})

describe('what background each prospect will get (V04, V14)', () => {
  const d = (over: Record<string, unknown> = {}, bg: Record<string, unknown> = {}) => ({ ...defaultDraft(), background: { mode: 'website', fallbackSite: `${H}/fallback`, onMissing: 'fallback', ...bg }, ...over }) as never
  const c = { id: '1', website: 'https://other.example' } as never
  it('says so plainly in every case', () => {
    expect(backgroundNote(d({}, { mode: 'none' }), c)).toEqual({ state: 'off', text: '' })
    expect(backgroundNote(d({ siteShots: { [siteKey('https://other.example')!]: 'https://x/s.png' } }), c).state).toBe('own')
    expect(backgroundNote(d(), { ...(c as object), backgroundShot: 'https://x/up.png' } as never).state).toBe('uploaded')
    const pending = backgroundNote(d({ siteShots: { [siteKey(`${H}/fallback`)!]: 'https://x/fb.png' } }), c)
    expect(pending.text).toMatch(/not been captured yet/)
  })
  it('a failed capture uses your fallback and says why; with no fallback it says that too; "stop" mode says it will stop', () => {
    const failed = { siteErrors: { [siteKey('https://other.example')!]: 'URL returned an error. Please use a different URL.' } }
    const withFb = d({ ...failed, siteShots: { [siteKey(`${H}/fallback`)!]: 'https://x/fb.png' } })
    const a = backgroundNote(withFb, c); expect(a.state).toBe('fallback'); expect(a.text).toMatch(/could not be captured.*fallback picture is used/)
    const b = backgroundNote(d(failed), c); expect(b.state).toBe('none'); expect(b.text).toMatch(/no fallback picture/)
    const e = backgroundNote(d(failed, { onMissing: 'error' }), c); expect(e.state).toBe('error'); expect(e.text).toMatch(/stop for this prospect/)
    expect(backgroundNote(d({}, { onMissing: 'error' }), { id: '2', website: '' } as never).state).toBe('error')
  })
})

// ---------------------------------------------------------------- through the research card
const el = (tag: string, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
const ui = {
  el,
  button: (label: string) => { const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; return b },
  card: (title?: string) => { const x = el('section'); if (title) x.appendChild(el('h2', '', title)); return x },
  field: (label: string, input: HTMLElement, hint?: string) => { const w = el('label'); w.append(el('span', '', label), input); if (hint) w.appendChild(el('span', '', hint)); return w },
  textInput: (value = '', ph = '') => { const i = el('input') as HTMLInputElement; i.value = value; i.placeholder = ph; return i },
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
const flush = async () => { for (let i = 0; i < 12; i++) await tick(2) }
let draft: ReturnType<typeof defaultDraft>; let mount: HTMLElement; let panel: ReturnType<typeof createResearchPanel>
const memStore = () => { const m = new Map<string, unknown>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: unknown) => { m.set(k, v) } } }
const redraw = () => { if (typeof document === 'undefined') return; mount.replaceChildren(panel.render()) }
const $ = (sel: string) => mount.querySelector(sel) as HTMLElement
const $$ = (sel: string) => [...mount.querySelectorAll(sel)] as HTMLElement[]
const click = (n: Element) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }))
type Rec = Record<string, { overrides: Record<string, string>; approved: Record<string, unknown> }>
const research = () => draft.research as never as Rec

beforeEach(() => {
  draft = defaultDraft(); draft.contacts = [{ id: '1', firstName: 'P1', lastName: '', email: 'p1@x.example', company: 'Co1', website: H, address: '' }] as never
  mount = document.body.appendChild(el('div'))
  panel = createResearchPanel({ getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, store: memStore() as never,
    client: { start: async ({ jobId }: { jobId: string }) => ({ ok: true, jobId }), follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: CONTRACT } }), cancel: async () => ({ ok: true }) } as never })
  redraw()
})
afterEach(() => { mount.remove() })

const researched = async () => { click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw() }
const openFirst = () => { click($$('[data-outreach-research-row] button').find((b) => b.textContent === 'Details')!); redraw() }

describe('on the research card', () => {
  it('a customer quote: usable only after you tick permission, appears in the customer-quote script, and goes when permission is withdrawn (B10)', async () => {
    await researched(); openFirst()
    const use = () => $('[data-outreach-research-testimonial-use]') as HTMLButtonElement
    expect(use().disabled).toBe(true) // no permission yet
    const cb = $('[data-outreach-research-testimonial]') as HTMLInputElement
    cb.checked = true; cb.dispatchEvent(new Event('change')); redraw()
    expect(use().disabled).toBe(false); click(use()); redraw()
    expect(use().textContent).toBe('Using in my text')
    const contact = draft.contacts[0] as never
    const text = () => buildText(SCRIPT_TEMPLATES.testimonial.text, { firstName: 'Mike', company: 'Acme' }, research()['1']).text
    expect(text()).toContain('Fast and tidy.')
    const cb2 = $('[data-outreach-research-testimonial]') as HTMLInputElement
    cb2.checked = false; cb2.dispatchEvent(new Event('change')); redraw()
    expect(text()).not.toContain('Fast and tidy.'); expect(contact).toBeTruthy()
    expect((use() as HTMLButtonElement).disabled).toBe(true)
  })

  it('product and service pictures: labelled, paired with the item on their page, and one click puts the best on the thumbnail (T04, T05, P07, P08)', async () => {
    await researched(); openFirst()
    const labels = $$('[data-outreach-research-picture-item]').map((n) => n.textContent)
    expect(labels).toContain('Product: Water heater'); expect(labels).toContain('Service: Drain cleaning')
    expect(mount.textContent).toContain('Product picture'); expect(mount.textContent).toContain('Service picture')
    click($('[data-outreach-research-pick-product]')); redraw()
    expect(research()['1'].overrides.thumbImage).toBe(`${H}/img/heater.jpg`)
    click($('[data-outreach-research-pick-service]')); redraw()
    expect(research()['1'].overrides.thumbImage).toBe(`${H}/img/drain.jpg`)
  })

  it('a pick button is off, with the reason, when the scan found nothing for it', async () => {
    const none = { ...CONTRACT, discovered_assets: CONTRACT.discovered_assets.filter((a) => a.category !== 'service') }
    panel = createResearchPanel({ getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, store: memStore() as never,
      client: { start: async ({ jobId }: { jobId: string }) => ({ ok: true, jobId }), follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: none } }), cancel: async () => ({ ok: true }) } as never })
    redraw(); await researched(); openFirst()
    const svc = $('[data-outreach-research-pick-service]') as HTMLButtonElement
    expect(svc.disabled).toBe(true); expect(svc.title).toMatch(/no picture labelled service/)
    expect(($('[data-outreach-research-pick-product]') as HTMLButtonElement).disabled).toBe(false)
  })

  it('fonts: a font every computer has can be used on the thumbnail text; a custom one is shown but not used (B05)', async () => {
    await researched(); openFirst()
    const b = $('[data-outreach-research-font]') as HTMLButtonElement
    expect(b.getAttribute('data-outreach-research-font')).toBe('Georgia'); click(b); redraw()
    expect(research()['1'].overrides.font).toBe('Georgia')
    expect(thumbExtras(research()['1'], thumbSettings({})).settings.fontFamily).toBe('Georgia')
    click($('[data-outreach-research-font]')); redraw(); expect(research()['1'].overrides.font).toBeUndefined() // pressing again turns it off
  })
  it('a custom font is not offered for use', async () => {
    const custom = { ...CONTRACT, business_profile: { ...CONTRACT.business_profile, brand: { ...CONTRACT.business_profile.brand, typography: 'Proxima Nova' } } }
    panel = createResearchPanel({ getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, store: memStore() as never,
      client: { start: async ({ jobId }: { jobId: string }) => ({ ok: true, jobId }), follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: custom } }), cancel: async () => ({ ok: true }) } as never })
    redraw(); await researched(); openFirst()
    expect($('[data-outreach-research-font]')).toBeNull(); expect($('[data-outreach-research-fonts]').textContent).toMatch(/Proxima Nova.*not used/)
  })

  it('logos say what their file type can do (B03)', async () => {
    await researched(); openFirst()
    expect(mount.textContent).toMatch(/PNG: may have a transparent background/); expect(mount.textContent).toMatch(/JPG: has a solid background/)
  })

  it('the card says what background this prospect gets, including a failed capture (V04, V14)', async () => {
    draft.background = { ...draft.background, mode: 'website', fallbackSite: 'https://fallback.example', onMissing: 'fallback' } as never
    ;(draft as never as { siteErrors: Record<string, string> }).siteErrors = { [siteKey(H)!]: 'URL returned an error. Please use a different URL.' }
    await researched(); openFirst()
    const note = $('[data-outreach-research-background-note]')
    expect(note.getAttribute('data-outreach-research-background-note')).toBe('none'); expect(note.textContent).toMatch(/could not be captured/)
    ;(draft as never as { siteShots: Record<string, string> }).siteShots = { [siteKey('https://fallback.example')!]: 'https://x/fb.png' }; redraw()
    expect($('[data-outreach-research-background-note]').getAttribute('data-outreach-research-background-note')).toBe('fallback')
    ;(draft as never as { siteShots: Record<string, string> }).siteShots = { [siteKey(H)!]: 'https://x/s.png' }; redraw()
    expect($('[data-outreach-research-background-note]').getAttribute('data-outreach-research-background-note')).toBe('own')
  })
})

// ---------------------------------------------------------------- the brand card as a background (V06)
describe('the brand card (V06)', () => {
  const fakeCtx = () => {
    const calls: string[] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k in t ? t[k as string] : (...a: unknown[]) => { calls.push(`${String(k)}:${a.join(',')}`) }),
      set: (t, k, v) => { t[k as string] = v; calls.push(`set ${String(k)}=${v}`); return true },
    })
    return { ctx: ctx as never, calls }
  }
  const scene = { background: '#123456', text: '#ffffff', name: 'Acme Plumbing', message: 'Fast repairs', logo: { url: `${H}/img/logo.png` } }

  it('paints the colour, the logo on a plate and the name', () => {
    const { ctx, calls } = fakeCtx()
    drawBrandCard(ctx, scene as never, { logo: { width: 400, height: 200 } as never })
    expect(calls).toContain('set fillStyle=#123456')
    expect(calls.some((c) => c.startsWith('drawImage'))).toBe(true)
    expect(calls.some((c) => c.startsWith('fillText:Acme Plumbing'))).toBe(true)
  })
  it('without a logo it still draws the name and does not call drawImage', () => {
    const { ctx, calls } = fakeCtx(); drawBrandCard(ctx, scene as never, { logo: null })
    expect(calls.some((c) => c.startsWith('drawImage'))).toBe(false)
    expect(calls.some((c) => c.startsWith('fillText:Acme Plumbing'))).toBe(true)
  })

  it('the brand-card option asks to be made; it is never applied by itself', () => {
    const r = applyBackground({ id: '1', website: H } as never, { kind: 'brand-composition', id: 'brand-card' } as never)
    expect(r.applied).toBe(false); expect((r as { needsMaking?: boolean }).needsMaking).toBe(true)
  })
  it('a finished card becomes the background, but only https and never over the user own upload', () => {
    const ok = applyBrandCard({ id: '1', website: H } as never, 'https://cdn.example/brand-card.jpg')
    expect(ok.applied).toBe(true)
    expect(ok.contact).toMatchObject({ backgroundShot: 'https://cdn.example/brand-card.jpg', backgroundFrom: 'research' })
    expect(applyBrandCard({ id: '1' } as never, 'http://insecure.example/x.jpg').applied).toBe(false)
    expect(applyBrandCard({ id: '1' } as never, 'javascript:alert(1)').applied).toBe(false)
    const own = applyBrandCard({ id: '1', backgroundShot: 'https://x/mine.png' } as never, 'https://cdn.example/brand-card.jpg')
    expect(own.applied).toBe(false); expect(own.reason).toMatch(/your own screenshot/)
  })
  it('choosing a page afterwards drops a card the research made, but keeps one the user uploaded', () => {
    const made = { id: '1', backgroundShot: 'https://cdn.example/brand-card.jpg', backgroundFrom: 'research' } as never
    const a = applyBackground(made, { kind: 'product-page', url: `${H}/products` } as never)
    expect(a.applied).toBe(true)
    expect((a.contact as Record<string, unknown>).backgroundShot).toBeUndefined()
    expect((a.contact as Record<string, unknown>).backgroundPage).toBe(`${H}/products`)
    const h = applyBackground(made, { kind: 'homepage' } as never)
    expect((h.contact as Record<string, unknown>).backgroundShot).toBeUndefined()
    const mine = { id: '1', backgroundShot: 'https://x/mine.png' } as never
    expect(applyBackground(mine, { kind: 'product-page', url: `${H}/products` } as never).applied).toBe(false)
  })

  const mountWith = (makeBrandCard: (s: unknown) => Promise<string>) => {
    panel = createResearchPanel({
      getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, store: memStore() as never, makeBrandCard,
      client: { start: async ({ jobId }: { jobId: string }) => ({ ok: true, jobId }), follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: CONTRACT } }), cancel: async () => ({ ok: true }) } as never,
    })
    redraw()
  }
  const chooseBrandCard = async () => {
    await researched(); openFirst()
    const radio = $$('input[type="radio"]').find((r) => r.closest('label')?.textContent?.includes('Brand card')) as HTMLInputElement
    expect(radio).toBeTruthy()
    radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); await flush(); redraw()
  }

  it('through the card: choosing "Brand card" draws it, uploads it, and sets it as the background', async () => {
    const made: unknown[] = []
    mountWith(async (sc) => { made.push(sc); return 'https://cdn.example/brand-card.jpg' })
    await chooseBrandCard()
    expect(made).toHaveLength(1)
    expect((draft.contacts[0] as unknown as Record<string, unknown>).backgroundShot).toBe('https://cdn.example/brand-card.jpg')
  })
  it('a failed upload is reported and changes nothing', async () => {
    mountWith(async () => { throw new Error('upload failed') })
    await chooseBrandCard()
    expect(mount.textContent).toMatch(/brand card could not be made: upload failed/)
    expect((draft.contacts[0] as unknown as Record<string, unknown>).backgroundShot).toBeUndefined()
  })
})
