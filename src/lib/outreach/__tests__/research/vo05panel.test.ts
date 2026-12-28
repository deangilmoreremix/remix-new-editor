// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createResearchPanel } from '../../../../components/outreach/ResearchPanel.js'
import { registerTokenSource, defaultDraft } from '../../draft.js'
import { BEAM_VO05 } from './vo05.fixtures'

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

describe('Research card: the product or service a video is about, and looking again at chosen kinds (stand-in client)', () => {
  it('offers each product with its published price; nothing is used until one is chosen, then its details and source show', async () => {
    await researched(); openFirst()
    expect($('[data-outreach-research-item="product"]')).not.toBeNull()
    expect($('[data-outreach-research-item-details="product"]')).toBeNull()
    expect(($('[data-outreach-research-item-select="product"]') as HTMLSelectElement).textContent).toContain('Tankless water heater — $1,200.00')
    choose('product', /Tankless/)
    const d = $('[data-outreach-research-item-details="product"]').textContent!
    expect(d).toContain('Price (as printed): $1,200.00')
    expect(d).toContain('Buy link: https://acme-plumbing.example/cart/add/tankless')
    expect(d).toContain('source page')
    expect(rec().approved.product).toBe('Tankless water heater')
    expect(rec().approved.selected.product.sourceUrl).toBe('https://acme-plumbing.example/products/tankless')
  })
  it('a chosen service whose page published no booking link shows none', async () => {
    await researched(); openFirst(); choose('service', /Drain cleaning/)
    const d = $('[data-outreach-research-item-details="service"]').textContent!
    expect(d).toContain('Description: Camera inspection')
    expect(d).not.toContain('Booking link')
  })
  it('choosing "Choose a product" again clears it', async () => {
    await researched(); openFirst(); choose('product', /Tankless/); choose('product', /Choose a product/)
    expect($('[data-outreach-research-item-details="product"]')).toBeNull()
    expect(rec().approved.selected?.product).toBeUndefined()
  })
  it('"Look again" needs a prospect and a ticked kind, always reads the site, and sends only those kinds', async () => {
    await researched()
    click($$('[data-outreach-research-row] input[type=checkbox]')[0]); redraw()
    expect(($('[data-outreach-research-again]') as HTMLButtonElement).disabled).toBe(true)
    const kind = $('[data-outreach-research-kind="offers"]') as HTMLInputElement; kind.checked = true; kind.dispatchEvent(new Event('change')); redraw()
    expect(($('[data-outreach-research-again]') as HTMLButtonElement).disabled).toBe(false)
    const before = sent.length
    click($('[data-outreach-research-again]')); redraw()
    expect($('[data-outreach-research-plan]').textContent).toContain('1 new, 0 already stored')
    click($('[data-outreach-research-start]')); await flush(); redraw()
    expect(sent.length).toBe(before + 1)
    expect(sent[before]).toMatchObject({ profileSections: ['offers'], includeAssets: false })
  })
  it('the kinds list stays open while kinds are ticked (the card is redrawn on every tick)', async () => {
    await researched()
    expect($('[data-outreach-research-kinds] summary').textContent).toMatch(/Look again at only some kinds/)
    const d = $('[data-outreach-research-kinds]') as HTMLDetailsElement; d.open = true; d.dispatchEvent(new Event('toggle')); redraw()
    expect(($('[data-outreach-research-kinds]') as HTMLDetailsElement).open).toBe(true)
    const kind = $('[data-outreach-research-kind="offers"]') as HTMLInputElement; kind.checked = true; kind.dispatchEvent(new Event('change')); redraw()
    expect(($('[data-outreach-research-kinds]') as HTMLDetailsElement).open).toBe(true)
    expect(($('[data-outreach-research-kind="offers"]') as HTMLInputElement).checked).toBe(true)
  })
  it('keeps the chosen product after looking again', async () => {
    await researched(); openFirst(); choose('product', /Tankless/)
    click($$('[data-outreach-research-row] input[type=checkbox]')[0]); redraw()
    const kind = $('[data-outreach-research-kind="products"]') as HTMLInputElement; kind.checked = true; kind.dispatchEvent(new Event('change')); redraw()
    click($('[data-outreach-research-again]')); redraw(); click($('[data-outreach-research-start]')); await flush(); redraw()
    expect(rec().approved.selected.product.name).toBe('Tankless water heater')
  })
})
