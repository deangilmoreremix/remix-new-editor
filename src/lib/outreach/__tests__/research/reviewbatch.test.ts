// @vitest-environment jsdom
// A long quick-scan list can start at once; a deep scan stays at 30. A campaign-wide review shows who is ready and what the rest need, and exports the exceptions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createResearchPanel, batchLimit, ENABLED_BATCH, QUICK_BATCH } from '../../../../components/outreach/ResearchPanel.js'
import { campaignReview, exceptionsCsv } from '../../research/review.js'
import { registerTokenSource, defaultDraft } from '../../draft.js'
import { BEAM_CONTRACT } from './fixtures'

const el = (tag: string, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
const ui = {
  el, button: (label: string) => { const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; return b },
  card: (title?: string) => { const c = el('section'); if (title) c.appendChild(el('h2', '', title)); return c },
  field: (label: string, input: HTMLElement) => { const w = el('label'); w.append(el('span', '', label), input); return w },
  textInput: (value = '', ph = '') => { const i = el('input') as HTMLInputElement; i.value = value; i.placeholder = ph; return i },
}
let draft: ReturnType<typeof defaultDraft>; let mount: HTMLElement; let panel: ReturnType<typeof createResearchPanel>
const memStore = () => { const m = new Map<string, unknown>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: unknown) => { m.set(k, v) } } }
const redraw = () => { mount.replaceChildren(panel.render()) }
const $ = (s: string) => mount.querySelector(s) as HTMLElement
const click = (n: Element) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }))
const contact = (id: string, site: string, over = {}) => ({ id, firstName: `P${id}`, lastName: '', email: `${id}@x.example`, company: `Co${id}`, website: site, address: '', ...over })
const client = { start: async ({ jobId }: { jobId: string }) => ({ ok: true, jobId }), follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: BEAM_CONTRACT } }), cancel: async () => ({ ok: true }) }
beforeEach(() => {
  draft = defaultDraft(); mount = document.body.appendChild(el('div'))
  panel = createResearchPanel({ getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, client: client as never, store: memStore() as never })
})
afterEach(() => { registerTokenSource(null); document.body.replaceChildren() })

describe('batch limits', () => {
  it('a quick read may take a whole list (free); deep and complete profile stay at 30', () => {
    expect(batchLimit('quick')).toBe(QUICK_BATCH); expect(QUICK_BATCH).toBe(500)
    expect(batchLimit('deep')).toBe(ENABLED_BATCH); expect(batchLimit('complete_profile')).toBe(ENABLED_BATCH)
  })
  it('lets 120 websites start in one quick run, with a note that this size has not been timed', () => {
    draft.contacts = Array.from({ length: 120 }, (_, i) => contact(String(i + 1), `https://site${i}.example`)) as never
    redraw(); click($('[data-outreach-research-all]')); redraw()
    expect(($('[data-outreach-research-start]') as HTMLButtonElement).disabled).toBe(false)
    expect($('[data-outreach-research-plan]').textContent).toMatch(/120 websites, a few at a time.*not been timed/)
  })
  it('refuses 501 new websites even for a quick read', () => {
    draft.contacts = Array.from({ length: 501 }, (_, i) => contact(String(i + 1), `https://site${i}.example`)) as never
    redraw(); click($('[data-outreach-research-all]')); redraw()
    expect(($('[data-outreach-research-start]') as HTMLButtonElement).disabled).toBe(true); expect($('[data-outreach-research-plan]').textContent).toMatch(/more than 500 new websites/)
  })
})

const tpl = 'Hi {{firstname}}, I saw {{company}} in {{city}} doing {{industry}}.'
const rec = (over = {}) => ({ status: 'complete', identity: 'a.example', approved: {}, overrides: {}, ...over })
describe('campaignReview', () => {
  const contacts = [contact('1', 'https://a.example'), contact('2', 'https://b.example'), contact('3', 'https://c.example'), contact('4', '')]
  it('sorts every prospect into ready, missing something, failed or not researched, with the reason', () => {
    const research = { '1': rec({ approved: { businessName: 'A', city: 'Tampa', industry: 'plumbing', product: 'x', service: 'y' } }), '2': rec(), '3': { status: 'failed', error: 'the site refused' } }
    const r = campaignReview(contacts, research, tpl, { prospectPages: { '1': { published: true } } })
    expect(r.rows.map((x) => x.state)).toEqual(expect.arrayContaining(['needs', 'blocked', 'not-started']))
    expect(r.rows.find((x) => x.id === '3')!.reasons).toEqual(['the site refused'])
    expect(r.rows.find((x) => x.id === '4')!.reasons).toEqual(['Not researched yet'])
    expect(r.rows.find((x) => x.id === '1')!.page).toBe('live')
    expect(Object.values(r.counts).reduce((a, b) => a + b, 0)).toBe(4)
  })
  it('exports only the prospects that are not ready, and makes formula-looking text plain', () => {
    const csv = exceptionsCsv([{ id: '1', name: '=HYPERLINK("x")', company: 'A, Inc', website: 'https://a.example', state: 'needs', reasons: ['city: unknown'], page: 'none' }, { id: '2', name: 'Ok', company: '', website: '', state: 'ready', reasons: [], page: 'live' }])
    const lines = csv.trim().split('\r\n'); expect(lines).toHaveLength(2)
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"")"`); expect(lines[1]).toContain('"A, Inc"'); expect(lines[1]).not.toContain('Ok')
  })
})

describe('the review on the research card', () => {
  it('shows the counts and the exceptions, downloads a file, and changes nothing', () => {
    draft.contacts = [contact('1', 'https://a.example'), contact('2', '')] as never; draft.research = { '1': { status: 'failed', error: 'refused' } } as never
    const before = JSON.stringify(draft)
    redraw(); click($('[data-outreach-research-review]')); redraw()
    expect($('[data-outreach-research-review-box]').textContent).toMatch(/0 ready.*1 failed or blocked.*1 not researched.*Nothing is approved, published or sent/)
    const created: Blob[] = []; (URL as any).createObjectURL = (b: Blob) => { created.push(b); return 'blob:x' }; (URL as any).revokeObjectURL = vi.fn()
    click($('[data-outreach-research-review-csv]'))
    expect(created).toHaveLength(1); expect(created[0].type).toBe('text/csv')
    expect(JSON.stringify(draft)).toBe(before)
  })
})
