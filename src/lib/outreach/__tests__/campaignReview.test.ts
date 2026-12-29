import { describe, expect, it } from 'vitest'
import {
  CAMPAIGN_TIERS, CAMPAIGN_LIMIT, tierFor, tierEvidence, splitIntoBatches, planAddContacts, contactsCsv, measureDraft, safetyPlan, planInputs, lookupDevice,
  buildReview, filterRows, approveRow, approveAllReady, flagNeedsAsset, setWaiver, clearWaiver, clearDecision, approvedRows, exportTable, exportCsv, exportFiles, verifyContactMapping,
  CHECKS,
} from '../campaignReview.js'
import { createZip } from '../zipStore.js'
import { defaultDraft, MAX_CONTACTS } from '../draft.js'
import { siteIdentity } from '../research/identity.js'
import { createCloudSync, syncRecord } from '../research/cloudSync.js'
import { ENABLED_BATCH, QUICK_BATCH } from '../research/state.js'
import { MAX_ENTRIES } from '../research/store.js'
import { MAX_PARALLEL } from '../research/runner.js'
import { CONCURRENCY } from '../lipsync.js'
import { GIF_MAX_BYTES } from '../thumbnail.js'

const NOW = Date.parse('2026-12-16T10:00:00Z')
const contacts = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, firstName: `P${i}`, lastName: 'T', email: `p${i}@acme-${i % 7}.test`, company: `Acme ${i % 7}`, website: `https://acme-${i % 7}.test` }))
const WATCH = 'https://watch.test/v/abc'

/** A generated, researched, approved-profile campaign of n contacts. `skip` lets a test leave something out for one contact. */
function campaign(n: number, skip: Record<string, string[]> = {}) {
  const d: any = defaultDraft()
  d.name = 'Test campaign'; d.kind = 'variables'
  d.greeting = 'Hi {{firstname}} at {{company}}'; d.header = 'Hi {{firstname}}'; d.message = 'About {{company}}'
  d.background = { ...d.background, mode: 'website' }
  d.contacts = contacts(n)
  d.research = {}; d.siteShots = {}
  for (const c of d.contacts) d.research[c.id] = { contactId: c.id, identity: siteIdentity(c.website), status: 'complete', depth: 'quick', approved: { businessName: c.company, approvedAt: '2026-12-01T00:00:00Z' }, overrides: {}, rejectedAssets: [], snapshot: { ref: c.website } }
  d.campaign = { id: 'abc', url: WATCH, publishedAt: '2026-12-16T09:00:00Z', links: d.contacts.map((c: any) => ({
    contactId: c.id, name: `${c.firstName} ${c.lastName}`, email: c.email, company: c.company, voiced: true, site: 'own',
    link: `${WATCH}?c=${c.id}&firstName=${c.firstName}`, thumbnailUrl: `https://files.test/${c.id}.gif`, stillUrl: `https://files.test/${c.id}.jpg`,
  })) }
  for (const [id, parts] of Object.entries(skip)) {
    const l = d.campaign.links.find((x: any) => x.contactId === id)
    for (const p of parts) { if (p === 'thumb') { delete l.thumbnailUrl; delete l.stillUrl } if (p === 'voice') l.voiced = false; if (p === 'fallback') l.site = 'fallback' }
  }
  return d
}
const review = (d: any, o = {}) => buildReview(d, { now: NOW, ...o })
const byId = (r: any, id: string) => r.rows.find((x: any) => x.id === id)

describe('tiers', () => {
  it('uses the four tiers and the contact cap that already exist in the code', () => {
    expect([...CAMPAIGN_TIERS]).toEqual([30, 100, 250, 500]); expect(CAMPAIGN_LIMIT).toBe(MAX_CONTACTS); expect(MAX_CONTACTS).toBe(500)
  })
  it('puts a list in the smallest tier that holds it, with the exact edges', () => {
    const t = (n: number) => tierFor(n).tier
    expect([0, 1, 30, 31, 100, 101, 250, 251, 500, 501].map(t)).toEqual([null, 30, 30, 100, 100, 250, 250, 500, 500, null])
    expect(tierFor(0).empty).toBe(true); expect(tierFor(31).headroom).toBe(69)
  })
  it('says plainly when the list is over the supported size and by how much', () => {
    const t = tierFor(731); expect(t.over).toBe(true); expect(t.overBy).toBe(231); expect(t.tier).toBeNull()
    expect(tierFor(500).over).toBe(false)
  })
  it('evidence never claims a run above the largest one that was done', () => {
    expect(tierEvidence(30)).toMatch(/Smaller than the 300-contact run/); expect(tierEvidence(250)).toMatch(/Smaller than the 300-contact run/)
    expect(tierEvidence(500)).toMatch(/has not been run end to end/); expect(tierEvidence(7)).toBe('')
  })
})

describe('splitting never loses a contact', () => {
  it('cuts 1,234 contacts into batches of 500 in order, with every contact exactly once', () => {
    const all = contacts(1234); const b = splitIntoBatches(all)
    expect(b.map((x) => x.size)).toEqual([500, 500, 234]); expect(b.map((x) => [x.from, x.to])).toEqual([[1, 500], [501, 1000], [1001, 1234]])
    expect(b.flatMap((x) => x.ids)).toEqual(all.map((c) => c.id))
  })
  it('honours a smaller batch size and never makes one bigger than the cap', () => {
    expect(splitIntoBatches(contacts(70), 30).map((x) => x.size)).toEqual([30, 30, 10])
    expect(splitIntoBatches(contacts(900), 5000).map((x) => x.size)).toEqual([500, 400])
    expect(splitIntoBatches([], 30)).toEqual([])
  })
  it('adding past the cap keeps the overflow, in order, instead of cutting it', () => {
    const have = contacts(495); const incoming = contacts(520).slice(490).map((c, i) => ({ ...c, id: `n${i}`, email: `new${i}@x.test` }))
    const r = planAddContacts(have, incoming)
    expect(r.contacts).toHaveLength(500); expect(r.added).toBe(5); expect(r.overflow).toHaveLength(25)
    expect(r.overflow.map((c: any) => c.id)).toEqual(incoming.slice(5).map((c) => c.id))
    expect(r.contacts.length + r.overflow.length).toBe(495 + incoming.length)
  })
  it('a duplicate is a duplicate, not overflow', () => {
    const have = contacts(10); const r = planAddContacts(have, [...have.slice(0, 3), { id: 'z', email: 'z@z.test', firstName: 'Z' }])
    expect(r.duplicates).toBe(3); expect(r.added).toBe(1); expect(r.overflow).toEqual([])
  })
  it('the overflow downloads as CSV with every contact and the same columns the list exports', () => {
    const csv = contactsCsv([{ firstName: 'A', lastName: 'B', email: 'a@b.test', company: 'Co, Inc', website: 'x.test' }])
    const [head, row] = csv.trim().split('\r\n'); expect(head).toBe('firstName,lastName,email,company,jobTitle,website,address,backgroundImage,linkedin'); expect(row).toContain('"Co, Inc"')
  })
})

describe('safety plan', () => {
  const find = (p: any, id: string) => p.items.find((i: any) => i.id === id)
  it('is computed from the limits in the code, naming each source', () => {
    const p = safetyPlan({ count: 250, sites: 120, greetings: 250, lipsync: true, depth: 'quick' })
    expect(p.tier.tier).toBe(250); expect(p.status).toBe('ok'); expect(safetyPlan({ count: 250, sites: MAX_ENTRIES + 1 }).status).toBe('warn')
    expect(find(p, 'reads').note).toContain(`${QUICK_BATCH} new websites per run, ${MAX_PARALLEL} at a time`); expect(find(p, 'reads').note).toContain('3 runs')
    expect(find(p, 'profiles').status).toBe('ok'); expect(find(p, 'profiles').value).toBe('120 of 500') // 120 businesses all fit now
    expect(find(p, 'profiles').note).toContain('size limit') // the byte budget can bind before the entry count
    const over = find(safetyPlan({ count: 250, sites: MAX_ENTRIES + 1 }), 'profiles'); expect(over.status).toBe('warn'); expect(over.value).toBe(`${MAX_ENTRIES} of ${MAX_ENTRIES}`); expect(over.note).toContain('Needs research again')
    expect(find(p, 'lipsync').note).toContain(`${CONCURRENCY} at a time`); expect(find(p, 'lipsync').note).toContain('roughly 84 minutes')
    expect(find(p, 'thumbs').note).toContain(`${Math.ceil((250 * GIF_MAX_BYTES) / 1048576)} MB`)
    for (const i of p.items) expect(i.source).toBeTruthy()
  })
  it('deep scans use the smaller batch', () => {
    expect(find(safetyPlan({ count: 60, sites: 60, depth: 'deep' }), 'reads').note).toContain(`${ENABLED_BATCH} new websites per run`)
  })
  it('a list that fits is ok and shows no split', () => {
    const p = safetyPlan({ count: 30, sites: 10, greetings: 30, storage: { quota: 5e9, usage: 1e6 }, device: { memoryGb: 8, cores: 8 } })
    expect(p.status).toBe('ok'); expect(p.batches).toEqual([]); expect(p.recommendedBatch).toBeNull(); expect(find(p, 'space').status).toBe('ok')
  })
  it('over the limit: status over, a split into batches, no contact dropped', () => {
    const p = safetyPlan({ count: 1100 })
    expect(p.status).toBe('over'); expect(p.recommendedBatch).toBe(500); expect(p.batches.map((b: any) => b.size)).toEqual([500, 500, 100])
    expect(p.batches.reduce((n: number, b: any) => n + b.size, 0)).toBe(1100); expect(find(p, 'size').note).toContain('Nothing is dropped')
  })
  it('low free space and a small device raise warnings; an unknown browser says unknown, not ok', () => {
    const low = safetyPlan({ count: 250, storage: { quota: 300e6, usage: 200e6 }, device: { memoryGb: 2, cores: 2 } })
    expect(find(low, 'space').status).toBe('warn'); expect(find(low, 'device').status).toBe('warn'); expect(low.recommendedBatch).toBe(100); expect(low.batches.map((b: any) => b.size)).toEqual([100, 100, 50])
    const unknown = safetyPlan({ count: 30 }); expect(find(unknown, 'space').value).toBe('unknown'); expect(find(unknown, 'space').status).toBe('info'); expect(find(unknown, 'device')).toBeUndefined()
  })
  it('projects the saved draft from what this draft weighs per contact', () => {
    const d = campaign(30); const m = measureDraft(d)
    expect(m.perContactBytes).toBeGreaterThan(100); expect(m.totalBytes).toBeGreaterThan(m.growingBytes)
    const ok = safetyPlan({ count: 30, measured: m }); expect(find(ok, 'draft').status).toBe('ok')
    const big = safetyPlan({ count: 200, measured: { totalBytes: 4e6, perContactBytes: 40000 } }); expect(find(big, 'draft').status).toBe('warn')
  })
  it('planInputs counts distinct websites and, only for a personal greeting, distinct greetings', () => {
    const d = campaign(30); const i = planInputs(d, { greetingOf: (c: any) => `hi ${c.firstName} ${c.company}` })
    expect(i.count).toBe(30); expect(i.sites).toBe(7); expect(i.greetings).toBe(30); expect(i.personal).toBe(true)
    d.kind = 'same'; expect(planInputs(d, { greetingOf: () => 'x' }).greetings).toBe(0)
  })
  it('device lookup survives a browser with nothing', async () => {
    expect(await lookupDevice({ navigator: {} } as any)).toEqual({ storage: null, device: { memoryGb: 0, cores: 0 } })
    const got = await lookupDevice({ navigator: { storage: { estimate: async () => ({ quota: 100, usage: 40 }) }, deviceMemory: 4, hardwareConcurrency: 8 } } as any)
    expect(got.storage).toEqual({ quota: 100, usage: 40 }); expect(got.device).toEqual({ memoryGb: 4, cores: 8 })
  })
})

describe('review rows', () => {
  it('a fully prepared prospect is ready, with every check ok', () => {
    const r = review(campaign(3)); const row = byId(r, 'c0')
    expect(row.status).toBe('ready'); expect(CHECKS.map(([k]) => row.checks[k].state)).toEqual(['ok', 'ok', 'ok', 'ok', 'na', 'ok'])
    expect(r.counts).toMatchObject({ total: 3, ready: 3, missing: 0, failed: 0 })
  })
  it('names what is missing, per check, and filters by it', () => {
    const d = campaign(6, { c1: ['thumb'], c2: ['voice'], c3: ['fallback'] })
    delete d.research.c4; d.contacts[5].email = ''
    const r = review(d)
    expect(byId(r, 'c1').missingKeys).toEqual(['thumbnail']); expect(byId(r, 'c2').checks.video.why).toMatch(/not voiced/); expect(byId(r, 'c3').checks.video.why).toMatch(/fallback website/)
    expect(byId(r, 'c4').checks.profile.why).toBe('Not researched yet'); expect(byId(r, 'c5').checks.message.why).toMatch(/no email/)
    expect(filterRows(r.rows, 'missing:thumbnail').map((x: any) => x.id)).toEqual(['c1'])
    expect(filterRows(r.rows, 'ready').map((x: any) => x.id)).toEqual(['c0'])
    expect(filterRows(r.rows, 'missing').map((x: any) => x.id)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']); expect(r.byCheck.thumbnail).toBe(1)
  })
  it('a profile with nothing approved is missing, and a failed scan is failed with its reason', () => {
    const d = campaign(3); d.research.c0.approved = { approvedAt: 'x' }; d.research.c1 = { ...d.research.c1, status: 'failed', error: 'robots.txt said no' }
    const r = review(d); expect(byId(r, 'c0').checks.profile.why).toMatch(/Nothing from the scan/); expect(byId(r, 'c1').status).toBe('failed'); expect(byId(r, 'c1').reasons.join(' ')).toContain('robots.txt said no')
    expect(filterRows(r.rows, 'failed').map((x: any) => x.id)).toEqual(['c1'])
  })
  it('a lip-sync failure from the existing retry list shows as a failed video', () => {
    const d = campaign(2); d.campaign.links[1].lipsyncError = 'provider timeout'
    expect(byId(review(d), 'c1').status).toBe('failed'); expect(byId(review(d), 'c1').checks.video.why).toContain('provider timeout')
  })
  it('before the campaign is generated nothing has a thumbnail or a link', () => {
    const d = campaign(2); d.campaign = null; const r = review(d)
    expect(byId(r, 'c0').missingKeys).toEqual(expect.arrayContaining(['thumbnail', 'video', 'message']))
  })
  it('a page link is required only when the campaign uses pages, and a draft page is not a link', () => {
    const d = campaign(3); expect(review(d).requirePage).toBe(false)
    d.prospectPages = { c0: { id: 'p', url: 'https://p.test/p', link: 'https://p.test/p?c=c0', published: true }, c1: { id: 'q', url: 'https://p.test/q', link: '', published: false } }
    const r = review(d); expect(byId(r, 'c0').checks.page.state).toBe('ok'); expect(byId(r, 'c1').checks.page.why).toMatch(/draft/); expect(byId(r, 'c2').checks.page.why).toMatch(/No page link/)
  })
  it('a script that needs a detail nobody approved is missing, and a waiver (with a note) turns it into waived', () => {
    const d = campaign(2); d.message = 'We help {{company}} in {{city}}'
    expect(byId(review(d), 'c0').checks.script.why).toMatch(/city/)
    const w = setWaiver(d.research, 'c0', 'script', 'Generic line is fine')
    expect(w.ok).toBe(true); d.research = w.research
    const row = byId(review(d), 'c0'); expect(row.checks.script.state).toBe('waived'); expect(row.status).toBe('ready'); expect(row.waivedKeys).toEqual(['script'])
  })
})

describe('decisions are stored in the existing research record', () => {
  it('approving writes record.review and nothing else on the record changes', () => {
    const d = campaign(3); const before = JSON.parse(JSON.stringify(d.research)); const row = byId(review(d), 'c1')
    const a = approveRow(d.research, row, { now: NOW }); expect(a.ok).toBe(true)
    expect(a.research.c1.review).toMatchObject({ decision: 'approved', fp: row.fingerprint, at: '2026-12-16T10:00:00.000Z' })
    const { review: _r, ...rest } = a.research.c1; expect(rest).toEqual(before.c1); expect(a.research.c0).toEqual(before.c0) // others untouched
    expect(byId(review({ ...d, research: a.research }), 'c1').status).toBe('approved')
  })
  it('cannot approve what is missing or failed, or what has no research record to hold the approval', () => {
    const d = campaign(4, { c1: ['thumb'] }); d.research.c2.status = 'failed'; delete d.research.c3
    const r = review(d)
    expect(approveRow(d.research, byId(r, 'c1')).ok).toBe(false); expect(approveRow(d.research, byId(r, 'c2')).reason).toMatch(/failed/); expect(approveRow(d.research, byId(r, 'c3')).reason).toMatch(/Research this prospect first/)
  })
  it('bulk approve takes every ready row and only those, and a second press changes nothing', () => {
    const d = campaign(8, { c2: ['thumb'], c5: ['voice'] }); delete d.research.c7
    const r = review(d); const b = approveAllReady(d.research, r.rows, { now: NOW })
    expect(b.approved).toEqual(['c0', 'c1', 'c3', 'c4', 'c6']); expect(b.research.c2.review).toBeUndefined(); expect(b.research.c7).toBeUndefined()
    const again = approveAllReady(b.research, review({ ...d, research: b.research }).rows, { now: NOW + 1000 })
    expect(again.approved).toEqual([]); expect(again.research).toEqual(b.research)
  })
  it('an approval goes stale when what was reviewed changes, and bulk approve does not re-approve it silently', () => {
    const d = campaign(2); d.research = approveAllReady(d.research, review(d).rows).research
    expect(review(d).counts.approved).toBe(2)
    d.campaign.links[0].thumbnailUrl = 'https://files.test/new.gif' // regenerated
    const r = review(d); expect(byId(r, 'c0').status).toBe('changed'); expect(byId(r, 'c1').status).toBe('approved')
    expect(approveAllReady(d.research, r.rows).approved).toEqual([]) // needs a person to look
    expect(approveRow(d.research, byId(r, 'c0')).ok).toBe(true)
    d.contacts[1].email = 'other@x.test'; expect(byId(review(d), 'c1').status).toBe('changed')
  })
  it('an approved prospect whose check later breaks is changed, not approved', () => {
    const d = campaign(1); d.research = approveAllReady(d.research, review(d).rows).research
    delete d.campaign.links[0].stillUrl; expect(byId(review(d), 'c0').status).toBe('changed')
  })
  it('needs-an-asset keeps a prospect out until it is approved again', () => {
    const d = campaign(2); const f = flagNeedsAsset(d.research, 'c0', { assets: ['logo', 'logo', 'photo'], note: 'Ask for a logo' }, { now: NOW })
    expect(f.research.c0.review).toMatchObject({ decision: 'needs-asset', assets: ['logo', 'photo'], note: 'Ask for a logo' })
    d.research = f.research; const r = review(d); expect(byId(r, 'c0').status).toBe('needs-asset'); expect(filterRows(r.rows, 'needs-asset')).toHaveLength(1)
    expect(approveAllReady(d.research, r.rows).approved).toEqual(['c1']) // c0 is not swept up by the bulk button
    expect(approveRow(d.research, byId(r, 'c0')).ok).toBe(true) // a person can clear the exception by approving
    expect(flagNeedsAsset(d.research, 'nobody', {}).ok).toBe(false)
  })
  it('waivers need a note, only apply to waivable missing checks, and reset a stale approval', () => {
    const d = campaign(2, { c0: ['thumb'] })
    expect(setWaiver(d.research, 'c0', 'thumbnail', '   ').reason).toMatch(/why/); expect(setWaiver(d.research, 'c0', 'profile', 'x').ok).toBe(false)
    d.research = setWaiver(d.research, 'c0', 'thumbnail', 'No thumbnail for this one').research
    d.research = approveAllReady(d.research, review(d).rows).research; expect(byId(review(d), 'c0').status).toBe('approved')
    const cleared = clearWaiver(d.research, 'c0', 'thumbnail'); expect(cleared.ok).toBe(true); expect(cleared.research.c0.review.decision).toBeUndefined()
    expect(byId(review({ ...d, research: cleared.research }), 'c0').status).toBe('missing')
    // a failed check is not waivable even with a stored waiver
    const f = campaign(1); f.campaign.links[0].lipsyncError = 'x'; f.research = setWaiver(f.research, 'c0', 'video', 'ok').research; expect(byId(review(f), 'c0').status).toBe('failed')
  })
  it('undo removes the decision and keeps waivers', () => {
    const d = campaign(1, { c0: ['thumb'] }); d.research = setWaiver(d.research, 'c0', 'thumbnail', 'n/a').research
    d.research = approveAllReady(d.research, review(d).rows).research
    const u = clearDecision(d.research, 'c0'); expect(u.research.c0.review.decision).toBeUndefined(); expect(u.research.c0.review.waived.thumbnail.note).toBe('n/a')
    expect(clearDecision(u.research, 'c0').ok).toBe(false)
  })
  it('a rescan of the same business keeps the decision (the fingerprint says if it still holds); a different website drops it', async () => {
    const { begin } = await import('../research/state.js')
    const d = campaign(1); d.research = approveAllReady(d.research, review(d).rows).research
    const same = begin(d.research, d.contacts[0], { jobId: 'j2', depth: 'quick' }).research
    expect(same.c0.review.decision).toBe('approved'); expect(same.c0.approved.businessName).toBe('Acme 0')
    const moved = begin(d.research, { ...d.contacts[0], website: 'https://another-business.test' }, { jobId: 'j3', depth: 'quick' }).research
    expect(moved.c0.review).toBeUndefined(); expect(moved.c0.approved).toEqual({}) // another business: nothing carries over
  })
})

describe('approvals reach the account through the existing revision rules', () => {
  // The same stand-in as cloudsync.test.ts, small: one table keyed by campaign and contact.
  function stub() {
    const rows: any[] = []
    const q = (table: string) => {
      const f: any[] = []; let op = 'select'; let patch: any = null
      const b: any = {
        select: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b },
        insert: (r: any) => { op = 'insert'; patch = r; return b }, update: (r: any) => { op = 'update'; patch = r; return b },
        maybeSingle: async () => ({ data: rows.find((r) => f.every(([k, v]) => r[k] === v)) || null, error: null }),
        then: (res: any) => {
          const hit = rows.filter((r) => f.every(([k, v]) => r[k] === v))
          if (op === 'insert') { if (rows.some((r) => r.campaign_id === patch.campaign_id && r.contact_id === patch.contact_id)) return res({ data: null, error: { code: '23505' } }); rows.push({ ...patch }); return res({ data: [{ revision: patch.revision }], error: null }) }
          if (op === 'update') { hit.forEach((r) => Object.assign(r, patch)); return res({ data: hit.map((r) => ({ revision: r.revision })), error: null }) }
          return res({ data: hit, error: null })
        },
      }
      void table; return b
    }
    return { rows, client: { from: (t: string) => q(t) } }
  }
  it('an approval is part of what syncs, and a second device with the same revision is not overwritten', async () => {
    const s = stub(); const sync = createCloudSync({ getClient: async () => s.client, getUserId: () => 'u1' })
    const d = campaign(2); d.research = approveAllReady(d.research, review(d).rows, { now: NOW }).research
    expect(syncRecord(d.research.c0)?.review?.decision).toBe('approved')
    const first = await sync.pushApprovals('camp1', { research: d.research, revisions: {} })
    expect(first.pushed).toBe(2); expect(s.rows.find((r) => r.contact_id === 'c0').record.review.decision).toBe('approved')
    // another device approves nothing, a stale device tries to flag c0: its write names revision 0 -> conflict, the account's copy is kept
    const stale = flagNeedsAsset(d.research, 'c0', { assets: ['logo'] }).research
    const lost = await sync.pushApprovals('camp1', { research: stale, revisions: {} })
    expect(lost.conflicts).toContain('c0'); expect(lost.taken.research.c0.review.decision).toBe('approved')
    // the device that holds the current revision can change it
    const ok = await sync.pushApprovals('camp1', { research: stale, revisions: first.revisions })
    expect(ok.pushed).toBe(1); expect(s.rows.find((r) => r.contact_id === 'c0').record.review.decision).toBe('needs-asset')
  })
  it('an approval on a failed scan stays on this device (the sync stores finished research only)', () => {
    const d = campaign(1); d.research.c0.status = 'failed'
    const f = flagNeedsAsset(d.research, 'c0', { assets: ['x'] }); expect(f.synced).toBe(false); expect(syncRecord(f.research.c0)).toBeNull()
  })
})

describe('export has approved rows only', () => {
  it('lists links and media references for approved prospects and nothing for the others', () => {
    const d = campaign(5, { c3: ['thumb'] }); d.contacts[1].lastName = 'O"Neil, Jr'
    d.research = approveAllReady(d.research, review(d).rows, { now: NOW }).research
    d.research = flagNeedsAsset(d.research, 'c4', { assets: ['logo'] }).research
    const r = review(d); expect(approvedRows(r).map((x: any) => x.id)).toEqual(['c0', 'c1', 'c2'])
    const t = exportTable(d, r); expect(t).toHaveLength(4); expect(t[0][0]).toBe('Contact ID'); expect(t.slice(1).map((x) => x[0])).toEqual(['c0', 'c1', 'c2'])
    for (const row of t.slice(1)) { expect(row[5]).toContain(`?c=${row[0]}`); expect(row[7]).toBe(`https://files.test/${row[0]}.gif`); expect(row[8]).toBe(`https://files.test/${row[0]}.jpg`) }
    const csv = exportCsv(d, r); expect(csv.split('\r\n').filter(Boolean)).toHaveLength(4); expect(csv).not.toContain('c3'); expect(csv).not.toContain('c4,'); expect(csv).toContain('"O""Neil, Jr"')
  })
  it('the CSV cannot run as a formula in a spreadsheet', () => {
    const d = campaign(1); d.contacts[0].company = '=HYPERLINK("http://evil.test")'; d.research = approveAllReady(d.research, review(d).rows).research
    const csv = exportCsv(d, review(d)); expect(csv).toContain(`"'=HYPERLINK(""http://evil.test"")"`)
  })
  it('an empty approval list still makes a header-only file and an honest README', () => {
    const d = campaign(2); const files = exportFiles(d, review(d), { now: NOW })
    expect(files.map((f) => f.name)).toEqual(['approved-links.csv', 'media-references.json', 'README.txt'])
    expect(String(files[0].data).trim().split('\r\n')).toHaveLength(1); expect(JSON.parse(String(files[1].data))).toMatchObject({ approved: 0, of: 2, prospects: [] }); expect(String(files[2].data)).toMatch(/0 of 2 prospects/)
  })
  it('the ZIP pack holds the same approved prospects in each file and builds with the existing zip helper', () => {
    const d = campaign(4); d.research = approveAllReady(d.research, review(d).rows, { now: NOW }).research; d.research = clearDecision(d.research, 'c2').research
    const files = exportFiles(d, review(d), { now: NOW }); const json = JSON.parse(String(files[1].data))
    expect(json.prospects.map((p: any) => p['Contact ID'])).toEqual(['c0', 'c1', 'c3']); expect(json.approved).toBe(3); expect(json.of).toBe(4)
    const zip = createZip(files); expect(zip[0]).toBe(0x50); expect(zip[1]).toBe(0x4b) // PK
    const text = new TextDecoder().decode(zip); for (const n of ['approved-links.csv', 'media-references.json', 'README.txt']) expect(text).toContain(n)
    expect(text).not.toContain('p2@acme') // the one not approved is nowhere in the pack
  })
})

describe('every output belongs to its own contact', () => {
  it('a clean campaign maps one to one', () => { expect(verifyContactMapping(campaign(30))).toEqual({ ok: true, problems: [], shared: [] }) })
  it('catches another contact’s id, email, company, link or thumbnail on a row', () => {
    const d = campaign(6)
    d.campaign.links[1].link = d.campaign.links[0].link                    // c1 carries c0's link
    d.campaign.links[2].email = 'someone@else.test'                         // c2 carries another email
    d.campaign.links[3].company = 'Not Acme'                                // c3 carries another company
    d.campaign.links[4].thumbnailUrl = d.campaign.links[5].thumbnailUrl    // c4 shows c5's thumbnail
    d.campaign.links.push({ ...d.campaign.links[0] })                       // c0 twice
    d.campaign.links.push({ contactId: 'ghost', link: `${WATCH}?c=ghost` }) // not in the list
    const msgs = verifyContactMapping(d).problems.map((p) => `${p.contactId}: ${p.problem}`).join('\n')
    expect(msgs).toMatch(/c1: the personal link names another contact/); expect(msgs).toMatch(/c2: the link carries another contact’s email/); expect(msgs).toMatch(/c3: .*company/)
    expect(msgs).toMatch(/c5: shares its animated thumbnail with c4/); expect(msgs).toMatch(/c0: this contact has two links/); expect(msgs).toMatch(/ghost: .*not in the list/)
  })
  it('an identical picture reused on purpose is reported as shared, not as a mix-up; a link is never shared', () => {
    const d = campaign(8); d.contacts[7] = { ...d.contacts[7], firstName: d.contacts[0].firstName, company: d.contacts[0].company } // c7 would get exactly c0's picture
    d.campaign.links[7].thumbnailUrl = d.campaign.links[0].thumbnailUrl; d.campaign.links[7].stillUrl = d.campaign.links[0].stillUrl
    const v = verifyContactMapping(d); expect(v.ok).toBe(true); expect(v.shared.map((x) => `${x.contactId}~${x.with}:${x.kind}`)).toEqual(['c7~c0:thumb', 'c7~c0:still'])
    d.campaign.links[7].link = d.campaign.links[0].link; expect(verifyContactMapping(d).ok).toBe(false)
  })
  it('the export never files a row under the wrong contact, even when links are listed in another order', () => {
    const d = campaign(10); d.campaign.links.reverse(); d.research = approveAllReady(d.research, review(d).rows).research
    for (const row of exportTable(d, review(d)).slice(1)) { expect(new URL(row[5]).searchParams.get('c')).toBe(row[0]); expect(row[4]).toBe(d.contacts.find((c: any) => c.id === row[0]).email); expect(row[7]).toContain(row[0]) }
  })
})

describe('running the review and the batch twice does not duplicate anything', () => {
  it('building the review twice from the same draft is identical (nothing accumulates)', () => {
    const d = campaign(30); expect(JSON.stringify(review(d))).toBe(JSON.stringify(review(d)))
  })
  it('approving everything twice leaves one decision per prospect and the same bytes', () => {
    const d = campaign(30); const once = approveAllReady(d.research, review(d).rows, { now: NOW }).research
    const twice = approveAllReady(once, review({ ...d, research: once }).rows, { now: NOW + 5000 }).research
    expect(twice).toEqual(once); expect(Object.keys(twice)).toHaveLength(30); expect(approvedRows(review({ ...d, research: twice }))).toHaveLength(30)
  })
  it('exporting twice gives the same files', () => {
    const d = campaign(30); d.research = approveAllReady(d.research, review(d).rows, { now: NOW }).research
    expect(exportFiles(d, review(d), { now: NOW })).toEqual(exportFiles(d, review(d), { now: NOW }))
  })
})
