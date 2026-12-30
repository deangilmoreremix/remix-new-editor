// @vitest-environment jsdom
// A Video Page for one prospect: built from their research and the pictures you chose, saved as a draft, never published by the app,
// and their personal link comes back only after the page is published.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createResearchPanel } from '../../../../components/outreach/ResearchPanel.js'
import { defaultDraft, cleanProspectPages } from '../../draft.js'
import { buildProspectPage, prospectPageEntry, prospectPageLink, posterFor } from '../../prospectPage.js'
import { BEAM_CONTRACT } from './fixtures'

const H = 'https://acme-plumbing.example'
const CONTRACT = { ...BEAM_CONTRACT, discovered_assets: [{ id: 'a1', source_url: `${H}/img/van.jpg`, preview_url: `${H}/img/van.jpg`, category: 'storefront', source_page: `${H}/` }] }

const m = (v: unknown) => ({ value: v, sourceUrl: `${H}/`, method: 'page', discoveredAt: '2026-01-01T00:00:00Z' })
const prof = () => ({ schemaVersion: 'vo-public-profile/1', website: H, businessName: m('Acme Plumbing'), services: [m({ name: 'Drain cleaning' })], products: [], offers: [], locations: [], contacts: [], testimonials: [], faqs: [], videos: [], assets: [], brand: { logos: [], colors: [], fonts: [], messaging: [] } })

describe('buildProspectPage', () => {
  it('builds a draft page from the research, with the campaign player as the video', () => {
    const r = buildProspectPage({ profile: prof(), record: {}, campaignUrl: 'https://app.example/watch/abcd1234' })
    expect(r.ok).toBe(true)
    expect(r.title).toBe('For Acme Plumbing')
    expect(r.editorData.content.length).toBeGreaterThan(0)
    expect(JSON.stringify(r.editorData)).toContain('https://app.example/watch/abcd1234')
  })
  it('says why when the campaign is not published, or nothing was researched', () => {
    expect(buildProspectPage({ profile: prof(), record: {}, campaignUrl: '' }).reason).toMatch(/Publish the campaign/)
    expect(buildProspectPage({ profile: { ...prof(), businessName: null }, record: {}, campaignUrl: 'https://app.example/watch/abcd1234' }).reason).toMatch(/Research them first/)
  })
  it('uses a typed business name over the researched one, and only pictures you chose', () => {
    const rec = { overrides: { businessName: 'Acme Pipes', scene_opening: `${H}/img/van.jpg` } }
    const r = buildProspectPage({ profile: { ...prof(), assets: [{ url: `${H}/img/other.jpg`, category: 'storefront' }] }, record: rec, campaignUrl: 'https://app.example/watch/abcd1234' })
    expect(r.title).toBe('For Acme Pipes')
    expect(JSON.stringify(r.editorData)).not.toContain('other.jpg') // a found picture you did not choose is not used
  })
  it('never publishes: the link comes back only once the entry is published', () => {
    const e = prospectPageEntry({ id: 'page12345', url: 'https://app.example/p/page12345' })
    expect(e.published).toBe(false)
    expect(prospectPageLink(e, 'https://app.example/watch/abcd1234?c=c1', { id: 'c1', firstName: 'Mike' })).toBe('')
    const link = prospectPageLink({ ...e, published: true }, 'https://app.example/watch/abcd1234?c=c1', { id: 'c1', firstName: 'Mike' })
    expect(link).toContain('/p/page12345'); expect(link).toContain('c=c1'); expect(link).toContain('firstname=Mike')
  })
})

describe('cleanProspectPages', () => {
  it('keeps only entries with a page id and an https address', () => {
    const out = cleanProspectPages({ a: { id: 'page12345', url: 'https://x.example/p/page12345', link: 'javascript:1', published: true }, b: { id: 'x', url: 'https://x.example' }, c: { id: 'page12345', url: 'http://x.example' }, d: 5 })
    expect(Object.keys(out)).toEqual(['a']); expect(out.a.link).toBe(''); expect(out.a.published).toBe(true)
    expect(cleanProspectPages(null)).toEqual({}); expect(cleanProspectPages([1])).toEqual({})
  })
})

// ---------------------------------------------------------------- through the research card
const el = (tag: string, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
const ui = {
  el, button: (label: string) => { const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; return b },
  card: (title?: string) => { const x = el('section'); if (title) x.appendChild(el('h2', '', title)); return x },
  field: (label: string, input: HTMLElement) => { const w = el('label'); w.append(el('span', '', label), input); return w },
  textInput: (value = '', ph = '') => { const i = el('input') as HTMLInputElement; i.value = value; i.placeholder = ph; return i },
}
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 2)) }
let draft: ReturnType<typeof defaultDraft>; let mount: HTMLElement; let panel: ReturnType<typeof createResearchPanel>
const memStore = () => { const mm = new Map<string, unknown>(); return { get: (k: string) => mm.get(k) ?? null, set: (k: string, v: unknown) => { mm.set(k, v) } } }
const redraw = () => { mount.replaceChildren(panel.render()) }
const $ = (sel: string) => mount.querySelector(sel) as HTMLElement
const $$ = (sel: string) => [...mount.querySelectorAll(sel)] as HTMLElement[]
const click = (n: Element) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }))
const savePage = vi.fn(); const checkPage = vi.fn()

beforeEach(() => {
  savePage.mockReset(); checkPage.mockReset()
  draft = defaultDraft(); draft.contacts = [{ id: '1', firstName: 'Mike', lastName: '', email: 'm@x.example', company: 'Acme', website: H, address: '' }] as never
  draft.campaign = { id: 'camp1', url: 'https://app.example/watch/abcd1234', links: [{ contactId: '1', link: 'https://app.example/watch/abcd1234?c=1' }] } as never
  mount = document.body.appendChild(el('div'))
  panel = createResearchPanel({ getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, store: memStore() as never, savePage, checkPage,
    client: { start: async ({ jobId }: { jobId: string }) => ({ ok: true, jobId }), follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: CONTRACT } }), cancel: async () => ({ ok: true }) } as never })
  redraw()
})
afterEach(() => { mount.remove() })
const open = async () => { click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw(); click($$('[data-outreach-research-row] button').find((b) => b.textContent === 'Details')!); redraw() }

describe('on the research card', () => {
  it('makes a draft page, remembers it, and shows the personal link only after it is published', async () => {
    savePage.mockResolvedValue({ id: 'page12345', url: 'https://app.example/p/page12345' })
    await open()
    click($('[data-outreach-prospect-page-make]')); await flush(); redraw()
    expect(savePage).toHaveBeenCalledTimes(1)
    const arg = savePage.mock.calls[0][0]
    expect(arg.videoUrl).toBe('https://app.example/watch/abcd1234'); expect(arg.contactId).toBe('1'); expect(arg.editorData.content.length).toBeGreaterThan(0)
    expect(draft.prospectPages['1']).toMatchObject({ id: 'page12345', published: false })
    expect($('[data-outreach-prospect-page]').textContent).toMatch(/Draft page made/)
    // not published yet
    checkPage.mockResolvedValueOnce(false); click($('[data-outreach-prospect-page-check]')); await flush(); redraw()
    expect(draft.prospectPages['1'].published).toBe(false); expect(draft.prospectPages['1'].link).toBe('')
    // published in Video Pages
    checkPage.mockResolvedValueOnce(true); click($('[data-outreach-prospect-page-check]')); await flush(); redraw()
    expect(draft.prospectPages['1'].published).toBe(true)
    expect(draft.prospectPages['1'].link).toContain('/p/page12345'); expect(draft.prospectPages['1'].link).toContain('c=1')
  })
  it('01H: the personal link carries this prospect\'s approved city and industry, and nobody else\'s', async () => {
    savePage.mockResolvedValue({ id: 'page12345', url: 'https://app.example/p/page12345' })
    draft.contacts = [...draft.contacts, { id: '2', firstName: 'Zed', lastName: '', email: 'z@y.example', company: 'Other', website: 'https://other.example', address: '' }] as never
    draft.campaign = { id: 'camp1', url: 'https://app.example/watch/abcd1234', links: [{ contactId: '1', link: 'https://app.example/watch/abcd1234?c=1' }, { contactId: '2', link: 'https://app.example/watch/abcd1234?c=2' }] } as never
    await open()
    draft.research['1'].overrides = { ...(draft.research['1'].overrides || {}), city: 'Tampa', industry: 'Plumbing' }
    click($('[data-outreach-prospect-page-make]')); await flush(); redraw()
    checkPage.mockResolvedValueOnce(true); click($('[data-outreach-prospect-page-check]')); await flush(); redraw()
    const q = new URL(draft.prospectPages['1'].link).searchParams
    expect(q.get('city')).toBe('Tampa'); expect(q.get('industry')).toBe('Plumbing'); expect(q.get('c')).toBe('1'); expect(q.get('firstname')).toBe('Mike')
    // the second prospect has nothing approved: nothing of the first one appears on their link
    const other = prospectPageLink({ ...draft.prospectPages['1'], published: true }, 'https://app.example/watch/abcd1234?c=2', draft.contacts[1] as never, panel.landingTokensFor(draft.contacts[1] as never))
    expect(other).not.toContain('Tampa'); expect(other).not.toContain('Plumbing'); expect(other).toContain('firstname=Zed')
  })
  it('uses the still picture, never the animated GIF, as the page cover (its share picture)', async () => {
    savePage.mockResolvedValue({ id: 'page12345', url: 'https://app.example/p/page12345' })
    draft.campaign = { id: 'camp1', url: 'https://app.example/watch/abcd1234', links: [{ contactId: '1', link: 'https://app.example/watch/abcd1234?c=1', thumbnailUrl: 'https://cdn.example/mike.gif', stillUrl: 'https://cdn.example/mike-still.jpg' }] } as never
    await open(); click($('[data-outreach-prospect-page-make]')); await flush(); redraw()
    const json = JSON.stringify(savePage.mock.calls[0][0].editorData)
    expect(json).toContain('https://cdn.example/mike-still.jpg'); expect(json).not.toContain('mike.gif')
  })
  it('leaves the cover to the page when only a GIF was made', async () => {
    savePage.mockResolvedValue({ id: 'page12345', url: 'https://app.example/p/page12345' })
    draft.campaign = { id: 'camp1', url: 'https://app.example/watch/abcd1234', links: [{ contactId: '1', link: 'https://app.example/watch/abcd1234?c=1', thumbnailUrl: 'https://cdn.example/mike.gif' }] } as never
    await open(); click($('[data-outreach-prospect-page-make]')); await flush(); redraw()
    expect(JSON.stringify(savePage.mock.calls[0][0].editorData)).not.toContain('mike.gif')
  })
  it('a still thumbnail with no separate still is used as it is', () => {
    expect(posterFor({ thumbnailUrl: 'https://cdn.example/t.jpg' })).toBe('https://cdn.example/t.jpg')
    expect(posterFor({ thumbnailUrl: 'https://cdn.example/t.gif?v=2', stillUrl: 'http://insecure.example/s.jpg' })).toBe('')
    expect(posterFor(undefined)).toBe('')
  })
  it('does nothing and says why when the campaign has no video yet', async () => {
    draft.campaign = null as never
    await open()
    click($('[data-outreach-prospect-page-make]')); await flush(); redraw()
    expect(savePage).not.toHaveBeenCalled(); expect($('[data-outreach-prospect-page]')).not.toBeNull()
    expect(mount.textContent).toMatch(/Publish the campaign first/)
  })
  it('keeps the draft and says so when saving fails', async () => {
    savePage.mockRejectedValue(new Error('network down'))
    await open(); click($('[data-outreach-prospect-page-make]')); await flush(); redraw()
    expect(draft.prospectPages['1']).toBeUndefined(); expect(mount.textContent).toMatch(/could not be made: network down/)
  })
})
