// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createResearchPanel } from '../../../../components/outreach/ResearchPanel.js'
import { registerTokenSource, defaultDraft } from '../../draft.js'
import { BEAM_VO05 } from './vo05.fixtures'
import { approveVar } from '../../research/approvedVars.js'
import { researchValues } from '../../research/personalize.js'

// The product or service a video is about, and "look again at chosen kinds", through the real Research card with a STAND-IN client (a contract fixture,
// not worker output). Nothing here talks to the deployed worker.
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

let draft: ReturnType<typeof defaultDraft>; let mount: HTMLElement; let panel: ReturnType<typeof createResearchPanel>
let sent: Record<string, unknown>[]
const memStore = () => { const m = new Map<string, unknown>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: unknown) => { m.set(k, v) } } }
const fakeClient = () => ({
  start: async (req: Record<string, unknown>) => { sent.push(req); return { ok: true, jobId: req.jobId } },
  follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: BEAM_VO05 } }),
  cancel: async () => ({ ok: true }),
})
const redraw = () => { mount.replaceChildren(panel.render()) }
const $ = (sel: string) => mount.querySelector(sel) as HTMLElement
const $$ = (sel: string) => [...mount.querySelectorAll(sel)] as HTMLElement[]
const click = (n: Element) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }))

beforeEach(() => {
  draft = defaultDraft()
  draft.contacts = [{ id: '1', firstName: 'Dana', lastName: '', email: 'd@x.example', company: 'Acme', website: 'https://acme-plumbing.example', address: '' }] as never
  sent = []
  mount = document.body.appendChild(el('div'))
  panel = createResearchPanel({ getDraft: () => draft, persist: () => {}, rerender: redraw, ui: ui as never, client: fakeClient() as never, store: memStore() as never })
  redraw()
})
afterEach(() => { registerTokenSource(null); document.body.replaceChildren() })

const researched = async () => { click($('[data-outreach-research-all]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw() }
const openFirst = () => { click($$('[data-outreach-research-row] button').find((b) => b.textContent === 'Details')!); redraw() }
const choose = (kind: string, label: RegExp) => {
  const s = $(`[data-outreach-research-item-select="${kind}"]`) as HTMLSelectElement
  const o = [...s.options].find((x) => label.test(x.textContent || ''))!
  s.value = o.value; s.dispatchEvent(new Event('change')); redraw()
}
const rec = () => (draft.research as Record<string, any>)['1']
void choose
const pickCand = (key: string, re: RegExp) => {
  const s = $(`[data-outreach-var-candidate="${key}"]`) as HTMLSelectElement
  const o = [...s.options].find((x) => re.test(x.textContent || ''))!
  s.value = o.value; s.dispatchEvent(new Event('change'))
}

describe('Research card: details you approve for pages and messages (stand-in client)', () => {
  it('shows nine details, none used until approved, then the approved value with its page and read time', async () => {
    await researched(); openFirst()
    expect($$('[data-outreach-var]').map((n) => n.getAttribute('data-outreach-var'))).toEqual(['price', 'headline', 'cta', 'bookingLink', 'purchaseLink', 'phone', 'email', 'address', 'brandColor'])
    expect($('[data-outreach-var="price"]').textContent).toContain('Not approved: left out')
    expect(researchValues(rec(), { now: Date.parse('2026-12-01T12:00:00.000Z') }).values.price).toBeUndefined()
    pickCand('headline', /Plumbing done right/); click($('[data-outreach-var-approve="headline"]')); redraw()
    expect($('[data-outreach-var-value="headline"]').textContent).toBe('Plumbing done right')
    expect($('[data-outreach-var="headline"]').textContent).toMatch(/From their website, read 2026-12-01/)
    expect($('[data-outreach-var="headline"] a').getAttribute('href')).toMatch(/^https:\/\/acme-plumbing\.example/)
    expect(rec().approved.vars.headline.trail).toHaveLength(1)
    expect($('[data-outreach-var="price"]').textContent).toContain('Not approved: left out')
  })
  it('a typed value is validated; a bad one is refused with a reason and saves nothing; reject and take back leave it out', async () => {
    await researched(); openFirst()
    const t = $('[data-outreach-var-typed="email"]') as HTMLInputElement; t.value = 'not-an-email'; click($('[data-outreach-var-approve="email"]')); redraw()
    expect($('[data-outreach-var-message="email"]').textContent).toMatch(/Not saved/); expect(rec().approved.vars?.email).toBeUndefined()
    const t2 = $('[data-outreach-var-typed="email"]') as HTMLInputElement; t2.value = 'hello@acme-plumbing.example'; click($('[data-outreach-var-approve="email"]')); redraw()
    expect($('[data-outreach-var-value="email"]').textContent).toBe('hello@acme-plumbing.example'); expect($('[data-outreach-var="email"]').textContent).toContain('Typed by you')
    click($('[data-outreach-var-revoke="email"]')); redraw()
    expect($('[data-outreach-var-value="email"]')).toBeNull(); expect(rec().approved.vars.email.trail.map((e: any) => e.decision)).toEqual(['revoked', 'approved'])
    pickCand('phone', /0100/); click($('[data-outreach-var-reject="phone"]')); redraw()
    expect($('[data-outreach-var-value="phone"]')).toBeNull(); expect($('[data-outreach-var="phone"]').textContent).toContain('Rejected')
  })
  it('warns when the page no longer shows an approved value, and keeps the approval', async () => {
    await researched(); openFirst()
    draft.research = approveVar(draft.research, '1', 'price', { value: '$777.00', sourceUrl: 'https://acme-plumbing.example/old', readAt: new Date().toISOString() }).research; redraw()
    expect($('[data-outreach-vars]').textContent).toMatch(/no longer shows the price you approved/)
    expect($('[data-outreach-var-value="price"]').textContent).toBe('$777.00')
  })
})

