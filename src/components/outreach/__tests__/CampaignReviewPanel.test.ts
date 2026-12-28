// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCampaignReviewPanel } from '../CampaignReviewPanel.js'
import { defaultDraft } from '../../../lib/outreach/draft.js'
import { approveAllReady, buildReview } from '../../../lib/outreach/campaignReview.js'

const el = (tag: string, cls?: string, text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
const ui = {
  el,
  button: (label: string) => { const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; return b },
  card: (title?: string) => { const c = el('section'); if (title) c.appendChild(el('h2', '', title)); return c },
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
const $ = (sel: string, root: ParentNode = document) => root.querySelector(sel) as HTMLElement
const $$ = (sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)] as HTMLElement[]
const click = (n: Element) => n.dispatchEvent(new MouseEvent('click', { bubbles: true }))
const type = (n: HTMLElement, v: string) => { (n as HTMLInputElement).value = v; n.dispatchEvent(new Event('input', { bubbles: true })) }
const readBytes = (b: Blob) => new Promise<Uint8Array>((res, rej) => { const r = new FileReader(); r.onload = () => res(new Uint8Array(r.result as ArrayBuffer)); r.onerror = rej; r.readAsArrayBuffer(b) })
const readText = async (b: Blob) => new TextDecoder().decode(await readBytes(b))
const NOW = Date.parse('2026-12-16T10:00:00Z')

function makeDraft(n: number) {
  const d: any = defaultDraft(); d.name = 'UI campaign'; d.kind = 'variables'; d.greeting = 'Hi {{firstname}}'; d.header = 'Hi {{firstname}}'; d.message = 'About {{company}}'
  d.background = { ...d.background, mode: 'recording' }
  d.contacts = Array.from({ length: n }, (_, i) => ({ id: `c${i}`, firstName: `P${i}`, lastName: 'T', email: `p${i}@x${i % 5}.test`, company: `Co ${i % 5}`, website: `https://x${i % 5}.test` }))
  d.research = Object.fromEntries(d.contacts.map((c: any) => [c.id, { contactId: c.id, identity: c.website, status: 'complete', approved: { businessName: c.company }, overrides: {} }]))
  d.campaign = { id: 'a', url: 'https://w.test/v/a', links: d.contacts.map((c: any) => ({ contactId: c.id, name: c.firstName, email: c.email, company: c.company, voiced: true, link: `https://w.test/v/a?c=${c.id}`, thumbnailUrl: `https://f.test/${c.id}.gif`, stillUrl: `https://f.test/${c.id}.jpg` })) }
  return d
}

let draft: any; let saves: number; let mount: HTMLElement; let panel: ReturnType<typeof createCampaignReviewPanel>; let overflow: any[]; let downloads: { name: string; blob: Blob }[]
const redraw = () => { mount.replaceChildren(panel.renderTiers(), panel.renderReview()) }
const setup = (n: number, env: any = { storage: { quota: 5e9, usage: 1e6 }, device: { memoryGb: 8, cores: 8 } }) => {
  draft = makeDraft(n); saves = 0; overflow = []; downloads = []
  mount = document.body.appendChild(el('div'))
  panel = createCampaignReviewPanel({ getDraft: () => draft, persist: () => { saves++ }, rerender: redraw, ui: ui as never, now: () => NOW, lookup: async () => env, getOverflow: () => overflow, clearOverflow: () => { overflow = [] }, download: (name, blob) => { downloads.push({ name, blob }) } })
  redraw()
}
afterEach(() => { document.body.replaceChildren() })

describe('campaign size card', () => {
  it('shows the tier the list is in, with the plan and where each number comes from', async () => {
    setup(30); await tick(5)
    expect($('[data-outreach-tier][aria-current]').getAttribute('data-outreach-tier')).toBe('30'); expect($$('[data-outreach-tier]').map((n) => n.getAttribute('data-outreach-tier'))).toEqual(['30', '100', '250', '500'])
    expect($('[data-outreach-tier-summary]').textContent).toMatch(/30 contacts in this campaign: tier 30/)
    expect($$('[data-outreach-tier-item]').map((n) => n.getAttribute('data-outreach-tier-item'))).toEqual(expect.arrayContaining(['size', 'reads', 'thumbs', 'draft', 'space', 'device']))
    expect($('[data-outreach-tier-item="space"]').textContent).toMatch(/Source: navigator.storage.estimate/); expect($('[data-outreach-tier-over]')).toBeNull()
  })
  it('moves up a tier as the list grows', () => {
    setup(101); expect($('[data-outreach-tier][aria-current]').getAttribute('data-outreach-tier')).toBe('250')
  })
  it('says plainly when contacts did not fit, offers them as a CSV, and never drops them', async () => {
    setup(30); overflow = Array.from({ length: 475 }, (_, i) => ({ id: `o${i}`, firstName: 'O', email: `o${i}@x.test` })); redraw()
    expect($('[data-outreach-tier-over]').textContent).toMatch(/505 contacts is more than one campaign can hold \(500\)/); expect($('[data-outreach-tier-over]').textContent).toMatch(/Nothing was dropped/)
    expect($('[data-outreach-tier-over]').textContent).toMatch(/2 campaigns: 1–500, 501–505/)
    click($('[data-outreach-tier-overflow-csv]')); expect(downloads).toHaveLength(1); expect(downloads[0].name).toBe('UI_campaign-next-batch.csv')
    const csv = await readText(downloads[0].blob); expect(csv.trim().split('\r\n')).toHaveLength(476)
    click($('[data-outreach-tier-overflow-clear]')); expect($('[data-outreach-tier-over]')).toBeNull()
  })
  it('an unknown browser says unknown instead of pretending the space is fine', async () => {
    setup(30, {}); await tick(5); expect($('[data-outreach-tier-item="space"]').textContent).toMatch(/unknown/)
  })
})

describe('review table', () => {
  beforeEach(() => { setup(12); delete draft.campaign.links[1].thumbnailUrl; delete draft.campaign.links[1].stillUrl; draft.campaign.links[2].voiced = false; draft.campaign.links[3].lipsyncError = 'timed out'; delete draft.research.c4; redraw() })
  const status = (id: string) => $(`[data-outreach-review-row="${id}"]`).getAttribute('data-status')

  it('lists every prospect with a mark for each check and a status', () => {
    expect($$('[data-outreach-review-row]')).toHaveLength(12)
    expect($$('[data-outreach-review-col]').map((n) => n.textContent)).toEqual(['Approved profile', 'Script', 'Thumbnail', 'Video fields', 'Page link', 'Message'])
    expect(status('c0')).toBe('ready'); expect(status('c1')).toBe('missing'); expect(status('c3')).toBe('failed'); expect(status('c4')).toBe('missing')
    expect($('[data-outreach-review-row="c1"] [data-check^="thumbnail"]').getAttribute('data-check')).toBe('thumbnail:missing')
    expect($('[data-outreach-review-row="c1"] [data-check^="thumbnail"]').getAttribute('aria-label')).toMatch(/missing: No thumbnail was made/)
    expect($('[data-outreach-review-count="ready"]').textContent).toBe('8 ready'); expect($('[data-outreach-review-count="failed"]').textContent).toBe('1 failed')
  })
  it('filters to ready, failed, or missing one particular thing', () => {
    const f = $('[data-outreach-review-filter]') as HTMLSelectElement
    const pick = (v: string) => { f.value = v; f.dispatchEvent(new Event('change', { bubbles: true })) }
    pick('failed'); expect($$('[data-outreach-review-row]').map((n) => n.getAttribute('data-outreach-review-row'))).toEqual(['c3'])
    pick('missing:thumbnail'); expect($$('[data-outreach-review-row]').map((n) => n.getAttribute('data-outreach-review-row'))).toEqual(['c1'])
    pick('ready'); expect($$('[data-outreach-review-row]')).toHaveLength(8)
    expect(($('[data-outreach-review-filter]') as HTMLSelectElement).value).toBe('ready') // the choice survives the redraw
  })
  it('approves one prospect: saved on its research record, once, and the row says approved', () => {
    const before = saves; click($('[data-outreach-review-approve="c0"]'))
    expect(draft.research.c0.review).toMatchObject({ decision: 'approved' }); expect(saves).toBe(before + 1); expect(status('c0')).toBe('approved')
    expect(($('[data-outreach-review-approve="c0"]') as HTMLButtonElement).disabled).toBe(true); expect(draft.research.c5.review).toBeUndefined()
    expect(($('[data-outreach-review-approve="c1"]') as HTMLButtonElement).disabled).toBe(true) // missing: cannot be approved
    expect(($('[data-outreach-review-approve="c4"]') as HTMLButtonElement).disabled).toBe(true) // no research record to keep the approval in
  })
  it('bulk approve takes all ready rows only, and pressing it again does nothing', () => {
    click($('[data-outreach-review-approve-all]'))
    expect($('[data-outreach-review-message]').textContent).toMatch(/Approved 8 prospects/); expect($$('[data-status="approved"]')).toHaveLength(8)
    for (const id of ['c1', 'c2', 'c3', 'c4']) expect(draft.research[id]?.review).toBeUndefined()
    const snap = JSON.stringify(draft.research); expect(($('[data-outreach-review-approve-all]') as HTMLButtonElement).disabled).toBe(true); expect(JSON.stringify(draft.research)).toBe(snap)
  })
  it('flags a prospect as needing an asset with a note; it stays out of the bulk approve and the export', async () => {
    click($('[data-outreach-review-needs="c0"]'))
    type($('[data-outreach-review-field="assets"]'), 'logo, photo'); type($('[data-outreach-review-field="note"]'), 'Ask them')
    $('[data-outreach-review-form="asset"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(draft.research.c0.review).toMatchObject({ decision: 'needs-asset', assets: ['logo', 'photo'], note: 'Ask them' }); expect(status('c0')).toBe('needs-asset')
    expect($('[data-outreach-review-detail="c0"]').textContent).toMatch(/Needs: logo, photo — Ask them/)
    click($('[data-outreach-review-approve-all]')); expect(draft.research.c0.review.decision).toBe('needs-asset'); expect($$('[data-status="approved"]')).toHaveLength(7)
    click($('[data-outreach-review-zip]')); await tick(10); const zip = await readText(downloads.at(-1)!.blob); expect(zip).not.toContain('p0@x0.test'); expect(zip).toContain('p5@x0.test')
  })
  it('an individual override needs a reason, makes the prospect ready, and can be removed', () => {
    click($('[data-outreach-review-override="c1"]'))
    expect(($('[data-outreach-review-field="check"]') as HTMLSelectElement).value).toBe('thumbnail')
    $('[data-outreach-review-form="waive"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect($('[data-outreach-review-message]').textContent).toMatch(/Say why/); expect(draft.research.c1.review).toBeUndefined()
    type($('[data-outreach-review-field="note"]'), 'Thumbnail not needed'); $('[data-outreach-review-form="waive"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(status('c1')).toBe('ready'); expect($('[data-outreach-review-detail="c1"]').textContent).toMatch(/Override on thumbnail: Thumbnail not needed/)
    click($('[data-outreach-review-approve="c1"]')); expect(status('c1')).toBe('approved')
    click($('[data-outreach-review-unwaive="c1:thumbnail"]')); expect(status('c1')).toBe('missing'); expect(draft.research.c1.review.decision).toBeUndefined()
  })
  it('undo removes an approval', () => {
    click($('[data-outreach-review-approve="c0"]')); click($('[data-outreach-review-undo="c0"]')); expect(status('c0')).toBe('ready'); expect(draft.research.c0.review.decision).toBeUndefined()
  })
  it('exports approved rows only, as a CSV and as a ZIP', async () => {
    expect(($('[data-outreach-review-csv]') as HTMLButtonElement).disabled).toBe(true); expect(($('[data-outreach-review-zip]') as HTMLButtonElement).disabled).toBe(true)
    click($('[data-outreach-review-approve="c0"]')); click($('[data-outreach-review-approve="c5"]'))
    expect($('[data-outreach-review-csv]').textContent).toBe('Download approved links (CSV, 2)')
    click($('[data-outreach-review-csv]')); expect(downloads.at(-1)!.name).toBe('UI_campaign-approved-links.csv')
    const lines = (await readText(downloads.at(-1)!.blob)).trim().split('\r\n'); expect(lines).toHaveLength(3); expect(lines[1].startsWith('c0,')).toBe(true); expect(lines[2].startsWith('c5,')).toBe(true)
    click($('[data-outreach-review-zip]')); await tick(10); expect(downloads.at(-1)!.name).toBe('UI_campaign-approved-pack.zip')
    const bytes = await readBytes(downloads.at(-1)!.blob); expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b])
    const text = new TextDecoder().decode(bytes); expect(text).toContain('approved-links.csv'); expect(text).toContain('media-references.json'); expect(text).not.toContain('p6@x1.test')
  })
  it('an approval that no longer holds is shown as changed, and is not exported', async () => {
    click($('[data-outreach-review-approve="c0"]')); draft.campaign.links[0].thumbnailUrl = 'https://f.test/other.gif'; redraw()
    expect(status('c0')).toBe('changed'); expect($('[data-outreach-review-approve="c0"]').textContent).toBe('Approve again'); expect(($('[data-outreach-review-csv]') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('a long list', () => {
  it('shows 100 rows at a time and says how many there are', () => {
    setup(130); expect($$('[data-outreach-review-row]')).toHaveLength(100); expect(mount.textContent).toMatch(/Showing 100 of 130/)
    click($('[data-outreach-review-more]')); expect($$('[data-outreach-review-row]')).toHaveLength(130)
  })
  it('bulk approve reaches rows that are not on screen', () => {
    setup(130); click($('[data-outreach-review-approve-all]')); expect(buildReview(draft, { now: NOW }).counts.approved).toBe(130)
    expect(approveAllReady(draft.research, buildReview(draft, { now: NOW }).rows).approved).toEqual([])
  })
})
