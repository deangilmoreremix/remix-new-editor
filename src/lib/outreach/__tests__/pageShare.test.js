// @vitest-environment jsdom
// VO-10 slice C: thumbnail -> that prospect's page, the review rows, human approval, share outputs. Test contacts only (*.example); nothing is sent.
import { describe, it, expect, vi } from 'vitest';
import { createPageMaker, createPersonalPage } from '../personalPage.js';
import { buildProspectVariant } from '../prospectVariant.js';
import { createPageHost } from '../personalPageHost.js';
import { pageReviewRows, setApproval, markPublished, shareRows, shareCsv, copyAllText, emailDraftFor, allEmailsText, previewLinkFor, reviewEntryAfterBuild, reviewSummary, linkPlan, publishConfirmText, cleanPersonalPages, shareImageFor } from '../pageShare.js';
import { variantThumbnail, sanitizeVariant } from '../../landingPages/enhance/variants.js';
import { buildMetadata } from '../../landingPages/enhance/publishing.js';
import { previewFacts, thumbnailOf } from '../../../../netlify/edge-functions/page-meta.js';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const A_THUMB = 'https://cdn.example/thumbs/ann.jpg'; const B_THUMB = 'https://cdn.example/thumbs/bob.jpg';
const PAGE = 'abcdefgh12';
const mkDraft = () => ({
  name: 'Campaign', cta: { label: 'Book a call', url: 'https://cal.example/x' }, video: { url: 'https://cdn.example/v.mp4' }, campaign: {
    id: 'c1', url: 'https://w.example/watch/abc', page: { id: PAGE, url: `https://x.example/p/${PAGE}` },
    links: [
      { contactId: 'ann12345', link: 'https://w.example/watch/a', thumbnailUrl: 'https://cdn.example/thumbs/ann.gif', stillUrl: A_THUMB },
      { contactId: 'bob12345', link: 'https://w.example/watch/b', thumbnailUrl: B_THUMB },
      { contactId: 'cy123456', link: 'https://w.example/watch/c' },
    ] },
  email: { subject: 'A video for {{company}}', body: 'Hi {{firstname}},\n\nI made this for you:\n\n{{link}}\n\nThanks' }, fallbacks: {},
  contacts: [
    { id: 'ann12345', firstName: 'Ann', lastName: 'Lee', company: 'Acme Plumbing', website: 'https://acme-plumbing.example', email: 'ann@acme-plumbing.example' },
    { id: 'bob12345', firstName: 'Bob', lastName: 'Ray', company: 'Bobs Bakery', website: 'https://bobs-bakery.example', email: 'bob@bobs-bakery.example' },
    { id: 'cy123456', firstName: 'Cy', lastName: 'Fox', company: 'Cy Co', website: 'https://cy-co.example' },
  ],
  research: Object.fromEntries([['ann12345', 'acme-plumbing.example', 'Acme Plumbing'], ['bob12345', 'bobs-bakery.example', 'Bobs Bakery'], ['cy123456', 'cy-co.example', 'Cy Co']].map(([id, identity, n]) => [id, { identity, status: 'done', approved: { businessName: n }, overrides: {} }])),
  personalPages: undefined,
});
const hostFor = (calls) => vi.fn(async (input) => { calls.push(input); return { pageId: input.masterPageId, contactId: input.contactId, url: `https://x.example/p/${input.masterPageId}?c=${input.contactId}`, held: input.hold }; });
const maker = (draft, host) => createPageMaker({ getDraft: () => draft, recOf: (c) => draft.research[String(c.id)], profileOf: () => null, host: () => host, persist: () => {}, now: () => NOW });
const approve = (draft, ids, on = true) => { const r = setApproval(draft, ids, on, { now: NOW }); draft.personalPages = r.personalPages; return r; };

describe('the thumbnail goes to that prospect\u2019s page only', () => {
  it('the variant carries the https still; an animated GIF, http, a long address, credentials and a secret in the address are refused with a reason', () => {
    const p = { id: 'a', firstName: 'Ann', company: 'Acme Plumbing', website: 'https://acme-plumbing.example' };
    const prof = { website: 'https://acme-plumbing.example', approvedFields: ['business.name'], business: { name: { value: 'Acme Plumbing' } }, assets: [], services: [], products: [], offers: [] };
    const ok = buildProspectVariant(p, prof, { thumbnail: A_THUMB });
    expect(ok.variant.poster).toBe(A_THUMB); expect(ok.transfer.included).toContain('thumbnail');
    for (const bad of ['https://cdn.example/t.gif', 'http://cdn.example/t.jpg', `https://cdn.example/${'a'.repeat(2100)}.jpg`, 'https://u:p@cdn.example/t.jpg', 'https://cdn.example/t.jpg?token=abc', '']) {
      const r = buildProspectVariant(p, prof, { thumbnail: bad }); expect(r.variant.poster, bad.slice(0, 40)).toBeUndefined(); expect(r.transfer.omitted.some((o) => o.what === 'thumbnail')).toBe(true);
    }
    // the same rules on the server side
    expect(sanitizeVariant({ poster: A_THUMB }).poster).toBe(A_THUMB);
    for (const bad of ['https://cdn.example/t.gif', 'http://x.example/t.jpg', `https://cdn.example/${'a'.repeat(2100)}.jpg`, 'https://u:p@cdn.example/t.jpg']) expect(sanitizeVariant({ poster: bad }).poster).toBeUndefined();
    expect(variantThumbnail(`https://cdn.example/${'a'.repeat(2000)}.jpg`)).toBe(`https://cdn.example/${'a'.repeat(2000)}.jpg`); // 2048 or fewer is kept whole
  });

  it('a credential parameter is refused however its name is spelled (percent-encoded, in the query or the fragment), on the page side and the preview side', () => {
    const bad = ['https://cdn.example/a.jpg?%74oken=x', 'https://cdn.example/a.jpg?size=600&%6Bey=x', 'https://cdn.example/a.jpg?a=1#%73ecret=x', 'https://cdn.example/a.jpg?API%4Bey=x'.replace('API%4Bey', 'api%6Bey'), 'https://cdn.example/a.jpg?token=x'];
    for (const u of bad) { expect(variantThumbnail(u), u).toBe(''); expect(thumbnailOf(u), u).toBe(''); }
    for (const u of ['https://cdn.example/a.jpg?size=600', 'https://cdn.example/a.jpg?monkey=1&tokens=2']) { expect(variantThumbnail(u), u).toBe(u); expect(thumbnailOf(u), u).toBe(u); }
  });

  it('each prospect\u2019s page is asked for with their own thumbnail: Ann\u2019s still (not the GIF), Bob\u2019s, and none for Cy; Ann\u2019s never reaches Bob', async () => {
    const draft = mkDraft(); const calls = []; const m = maker(draft, hostFor(calls));
    for (const c of draft.contacts) expect((await m.make(c)).ok).toBe(true);
    const by = Object.fromEntries(calls.map((x) => [x.contact.company.split(' ')[0], x.variant]));
    expect(by.Acme.poster).toBe(A_THUMB); expect(by.Bobs.poster).toBe(B_THUMB); expect(by.Cy.poster).toBeUndefined();
    expect(JSON.stringify(by.Bobs)).not.toContain('ann.'); expect(JSON.stringify(by.Acme)).not.toContain('thumbs/bob'); expect(JSON.stringify(by.Cy)).not.toMatch(/thumbs\//);
    expect(shareImageFor(draft.campaign.links[0])).toBe(A_THUMB); expect(shareImageFor(draft.campaign.links[2])).toBe('');
  });

  it('a thumbnail made after the page shows as "not on the page yet" and the page needs an update', async () => {
    const draft = mkDraft(); draft.campaign.links[0] = { contactId: 'ann12345', link: 'https://w.example/watch/a' };
    await maker(draft, hostFor([])).make(draft.contacts[0]);
    expect(pageReviewRows(draft)[0]).toMatchObject({ thumbnailPresent: false, needsUpdate: false });
    draft.campaign.links[0] = { ...draft.campaign.links[0], stillUrl: A_THUMB };
    expect(pageReviewRows(draft)[0]).toMatchObject({ thumbnailPresent: true, thumbnailOnPage: false, needsUpdate: true, approved: false });
  });

  it('createPersonalPage never publishes: the result is a plain page link and carries the variant for the review', async () => {
    const host = vi.fn(async (i) => ({ pageId: i.masterPageId, contactId: i.contactId, url: `https://x.example/p/${i.masterPageId}?c=${i.contactId}`, published: true }));
    const d = mkDraft(); const r = await createPersonalPage({ prospect: d.contacts[0], rec: d.research.ann12345, factsStatus: 'approved', host, masterPageId: PAGE, contactId: 'ann12345', extras: { thumbnail: A_THUMB }, now: NOW });
    expect(r.page.status).toBeUndefined(); expect(r.variant.poster).toBe(A_THUMB);
    // a host that answers for another page or another contact is refused
    const wrong = await createPersonalPage({ prospect: d.contacts[0], rec: d.research.ann12345, factsStatus: 'approved', host: async () => ({ pageId: 'zzzzzzzz99', contactId: 'ann12345', url: 'https://x.example/p/zzzzzzzz99?c=ann12345' }), masterPageId: PAGE, contactId: 'ann12345', now: NOW });
    expect(wrong.ok).toBe(false);
  });

  it('on a personal link only, the link-preview picture is that contact\u2019s own thumbnail; title and text stay the page\u2019s', () => {
    const page = { id: PAGE, title: 'Campaign', poster_url: 'https://cdn.example/page.jpg', config: {} };
    expect(buildMetadata(page, { personal: true, personalImage: A_THUMB }).openGraph.images).toEqual([A_THUMB]);
    expect(buildMetadata(page, { personal: true, personalImage: A_THUMB }).twitter.images).toEqual([A_THUMB]);
    expect(buildMetadata(page, { personal: false, personalImage: A_THUMB }).openGraph.images).toEqual(['https://cdn.example/page.jpg']); // a public link never takes it
    expect(buildMetadata(page, { personal: true, personalImage: 'https://cdn.example/x.gif' }).openGraph.images).toEqual(['https://cdn.example/page.jpg']);
    expect(buildMetadata(page, { personal: true, personalImage: A_THUMB }).title).toBe('Campaign');
    const f = previewFacts({ id: PAGE, title: 'Campaign', poster_url: 'https://cdn.example/page.jpg', config: {} }, { personal: true, personalImage: A_THUMB });
    expect(f.image).toBe(A_THUMB); expect(f.title).toBe('Campaign'); expect(f.noindex).toBe(true);
    expect(previewFacts({ id: PAGE, title: 'Campaign', poster_url: 'https://cdn.example/page.jpg', config: {} }, { personal: false, personalImage: A_THUMB }).image).toBe('https://cdn.example/page.jpg');
    for (const bad of ['https://cdn.example/a.gif', 'http://cdn.example/a.jpg', `https://cdn.example/${'a'.repeat(2100)}.jpg`, 'https://u:p@cdn.example/a.jpg', 'https://cdn.example/a.jpg?token=1']) expect(thumbnailOf(bad), bad.slice(0, 30)).toBe('');
  });
});

async function madeDraft() {
  const draft = mkDraft(); const calls = []; const m = maker(draft, hostFor(calls));
  for (const c of draft.contacts) await m.make(c);
  return { draft, calls };
}

describe('the review rows', () => {
  it('show per prospect: the link, whether a thumbnail is present and on the page, the approved facts used, and a plain status', async () => {
    const { draft } = await madeDraft(); const rows = pageReviewRows(draft);
    expect(rows.map((r) => r.name)).toEqual(['Ann Lee', 'Bob Ray', 'Cy Fox']);
    expect(rows[0]).toMatchObject({ pageUrl: `https://x.example/p/${PAGE}?c=ann12345`, thumbnailUrl: A_THUMB, thumbnailPresent: true, thumbnailOnPage: true, approved: false, status: 'Draft, needs your review' });
    expect(rows[0].facts).toEqual(expect.arrayContaining(['business name', 'thumbnail']));
    expect(rows[2]).toMatchObject({ thumbnailPresent: false, thumbnailOnPage: false }); expect(rows[2].omitted.some((o) => o.what === 'thumbnail')).toBe(true);
    expect(pageReviewRows(mkDraft())[0]).toMatchObject({ pageUrl: '', status: 'No page yet' });
  });

  it('nothing is shareable until a person approves, and only the approved rows are', async () => {
    const { draft } = await madeDraft();
    expect(shareRows(draft)).toEqual([]);
    const r = approve(draft, ['ann12345', 'cy123456']);
    expect(r.changed).toBe(2); expect(draft.personalPages.byId.ann12345.status).toBe('approved'); expect(draft.personalPages.byId.bob12345.status).toBe('draft');
    expect(shareRows(draft).map((x) => x.id)).toEqual(['ann12345', 'cy123456']);
    const off = setApproval(draft, ['ann12345'], false); expect(off.personalPages.byId.ann12345.status).toBe('draft'); expect(off.personalPages.review.ann12345.approvedAt).toBeUndefined();
  });

  it('a page that needs an update, or that does not exist, cannot be approved; a page made for another campaign page is out of date', async () => {
    const { draft } = await madeDraft(); draft.campaign.links[1] = { ...draft.campaign.links[1], thumbnailUrl: 'https://cdn.example/thumbs/bob-2.jpg' };
    const r = setApproval({ ...draft, contacts: [...draft.contacts, { id: 'zed12345', firstName: 'No', company: 'Page' }] }, ['bob12345', 'zed12345'], true);
    expect(r.changed).toBe(0); expect(r.personalPages.review.bob12345.approvedAt).toBeUndefined();
    const moved = { ...draft, campaign: { ...draft.campaign, page: { id: 'otherpage99', url: 'https://x.example/p/otherpage99' } } };
    expect(pageReviewRows(moved)[0]).toMatchObject({ needsUpdate: true, status: 'Update needed (the campaign page changed)' });
  });

  it('making the page again with the same facts keeps the approval and the link on; a new thumbnail or new facts need a new look', async () => {
    const { draft } = await madeDraft(); approve(draft, ['ann12345']);
    const rev = draft.personalPages.review.ann12345;
    expect(reviewEntryAfterBuild(rev, { transfer: { included: rev.included, omitted: rev.omitted }, thumbnailUrl: A_THUMB, contentKey: rev.contentKey, now: NOW + 1 }).approvedAt).toBeTruthy();
    expect(reviewEntryAfterBuild(rev, { transfer: { included: rev.included, omitted: rev.omitted }, thumbnailUrl: 'https://cdn.example/thumbs/ann-2.jpg', contentKey: rev.contentKey, now: NOW }).approvedAt).toBeUndefined();
    expect(reviewEntryAfterBuild(rev, { transfer: { included: rev.included, omitted: rev.omitted }, thumbnailUrl: A_THUMB, contentKey: 'different', now: NOW }).approvedAt).toBeUndefined();
    expect(reviewEntryAfterBuild(rev, { transfer: { included: ['business name', 'price'], omitted: [] }, thumbnailUrl: A_THUMB, contentKey: rev.contentKey, now: NOW }).approvedAt).toBeUndefined();
    const calls = []; await maker(draft, hostFor(calls)).make(draft.contacts[0]);
    expect(draft.personalPages.byId.ann12345.url).toBe(`https://x.example/p/${PAGE}?c=ann12345`);   // the same personal link: links already shared keep working
    expect(calls[0].hold).toBe(false); expect(draft.personalPages.review.ann12345.approvedAt).toBeTruthy(); expect(draft.personalPages.byId.ann12345.status).toBe('approved');
  });

  it('"Update personal page" on a LIVE page holds that link until it is ticked again when anything changed', async () => {
    const { draft } = await madeDraft(); approve(draft, ['ann12345']);
    draft.personalPages = markPublished(draft).personalPages; delete draft.personalPages.held.ann12345;
    expect(draft.personalPages.byId.ann12345.status).toBe('published');
    draft.campaign.links[0] = { ...draft.campaign.links[0], stillUrl: 'https://cdn.example/thumbs/ann-new.jpg' };   // a new thumbnail was made
    const calls = []; await maker(draft, hostFor(calls)).make(draft.contacts[0]);
    expect(calls[0].hold).toBe(true);                                         // the host switches the link off BEFORE storing the new page
    expect(draft.personalPages.byId.ann12345.status).toBe('draft'); expect(draft.personalPages.held.ann12345).toBe(true);
    expect(pageReviewRows(draft)[0].approved).toBe(false); expect(shareRows(draft)).toEqual([]);
  });

  it('changed page CONTENT (same fact labels, same thumbnail) holds the link and needs a new tick', async () => {
    for (const change of [(d) => { d.cta.url = 'https://cal.example/other'; }, (d) => { d.cta.label = 'Book now'; }, (d) => { d.research.ann12345.approved = { businessName: 'Acme Plumbing and Heating' }; }]) {
      const { draft } = await madeDraft(); approve(draft, ['ann12345']);
      change(draft);
      const calls = []; await maker(draft, hostFor(calls)).make(draft.contacts[0]);
      expect(calls[0].hold, String(change)).toBe(true);
      expect(draft.personalPages.review.ann12345.approvedAt).toBeUndefined(); expect(draft.personalPages.byId.ann12345.status).toBe('draft');
      expect(pageReviewRows(draft)[0].approved).toBe(false);
    }
  });

  it('the personal page link keeps the campaign link\u2019s player parameters (name, website background) and its own contact id', async () => {
    const { draft } = await madeDraft();
    draft.campaign.links[0] = { ...draft.campaign.links[0], pageLink: `https://x.example/p/${PAGE}?c=ann12345&firstName=Ann&company=Acme&websiteShotUrl=https%3A%2F%2Fcdn.example%2Fa.jpg&preview=1&consent=off` };
    await maker(draft, hostFor([])).make(draft.contacts[0]);
    const u = new URL(draft.personalPages.byId.ann12345.url);
    expect(u.pathname).toBe(`/p/${PAGE}`); expect(u.searchParams.get('c')).toBe('ann12345');
    expect(u.searchParams.get('firstName')).toBe('Ann'); expect(u.searchParams.get('websiteShotUrl')).toBe('https://cdn.example/a.jpg');
    expect(u.searchParams.get('preview')).toBeNull(); expect(u.searchParams.get('consent')).toBeNull();
    expect(draft.personalPages.byId.bob12345?.url ?? `https://x.example/p/${PAGE}?c=bob12345`).toMatch(/\?c=bob12345$/);
  });

  it('a switch-off whose answer is lost is recorded as UNKNOWN (not "still live"), the old tick is dropped, and Publish would switch it off again', async () => {
    const { draft } = await madeDraft(); approve(draft, ['ann12345']);
    draft.campaign.links[0] = { ...draft.campaign.links[0], stillUrl: 'https://cdn.example/thumbs/ann-new.jpg' };
    const host = createPageHost({ ownerClient: async () => ({}), api: { ensureContactRow: async () => {}, setContactLinkOff: async () => { throw new Error('response lost'); }, setContactVariant: async () => {}, personalUrl: () => '' } });
    const r = await maker(draft, host).make(draft.contacts[0]);
    expect(r.ok).toBe(false); expect(r.held).toBe('unknown');
    expect(draft.personalPages.held.ann12345).toBe('unknown'); expect(draft.personalPages.review.ann12345.approvedAt).toBeUndefined();
    expect(linkPlan(draft, PAGE).revoke.map((x) => x.contactId)).toContain('ann12345');
    expect(cleanPersonalPages(draft.personalPages).held.ann12345).toBe('unknown');   // survives saving
  });

  it('a result that comes back after another campaign was opened is not written into it', async () => {
    const draft = mkDraft(); let current = true; const persist = vi.fn();
    const m = createPageMaker({ getDraft: () => draft, recOf: (c) => draft.research[String(c.id)], profileOf: () => null, host: () => hostFor([]), persist, now: () => NOW, isCurrent: () => current });
    const host = vi.fn(async (input) => { current = false; return { pageId: input.masterPageId, contactId: input.contactId, url: `https://x.example/p/${input.masterPageId}?c=${input.contactId}`, held: input.hold }; });
    const m2 = createPageMaker({ getDraft: () => draft, recOf: (c) => draft.research[String(c.id)], profileOf: () => null, host: () => host, persist, now: () => NOW, isCurrent: () => current });
    void m; const r = await m2.make(draft.contacts[0]);
    expect(r.ok).toBe(true); expect(host).toHaveBeenCalled();           // the server stored it for its own campaign
    expect(draft.personalPages).toBeUndefined(); expect(persist).not.toHaveBeenCalled();
  });

  it('a failure after the link was switched off keeps it off and drops the old tick', async () => {
    const { draft } = await madeDraft(); approve(draft, ['ann12345']);
    draft.campaign.links[0] = { ...draft.campaign.links[0], stillUrl: 'https://cdn.example/thumbs/ann-new.jpg' };
    const failing = vi.fn(async () => { const e = new Error('offline'); e.held = true; throw e; });
    const r = await maker(draft, failing).make(draft.contacts[0]);
    expect(r.ok).toBe(false); expect(draft.personalPages.held.ann12345).toBe(true); expect(draft.personalPages.review.ann12345.approvedAt).toBeUndefined();
  });

  it('publishing marks only approved pages as published', async () => {
    const { draft } = await madeDraft(); approve(draft, ['ann12345', 'bob12345']);
    const m = markPublished(draft); expect(m.published).toBe(2);
    expect(['ann12345', 'bob12345', 'cy123456'].map((id) => m.personalPages.byId[id].status)).toEqual(['published', 'published', 'draft']);
    expect(reviewSummary(pageReviewRows({ ...draft, personalPages: m.personalPages }))).toMatchObject({ total: 3, withPage: 3, approved: 2, published: 2, withThumbnail: 2 });
  });

  it('the saved state is cleaned: only ids, https links and known statuses survive', () => {
    const c = cleanPersonalPages({ masterPageId: 'bad id', byId: { a: { pageId: PAGE, contactId: 'ann12345', url: 'javascript:alert(1)', status: 'draft' }, b: { pageId: PAGE, contactId: 'bob12345', url: 'https://x.example/p', status: 'live!' } }, held: { bob12345: true, 'not valid': true } });
    expect(c.masterPageId).toBe(''); expect(Object.keys(c.byId)).toEqual(['b']); expect(c.byId.b.status).toBe('draft'); expect(c.held).toEqual({ bob12345: true });
  });
});

describe('the page host switches the link off first, and stores nothing if it cannot', () => {
  const api = (log, fail = {}) => ({
    ensureContactRow: vi.fn(async () => { log.push('row'); if (fail.row) throw new Error('belongs to another page'); }),
    setContactLinkOff: vi.fn(async (_p, c, revoked) => { log.push(`off:${revoked}`); if (fail.off) throw new Error('no'); return revoked; }),
    setContactVariant: vi.fn(async () => { log.push('variant'); if (fail.variant) throw new Error('could not save'); }),
    personalUrl: (p, c) => `https://x.example/p/${p}?c=${c}`,
  });
  const input = { masterPageId: PAGE, contactId: 'ann12345', hold: true, contact: { firstname: 'Ann' }, variant: { headline: 'Hi' } };
  it('row, then link off, then variant', async () => {
    const log = []; const out = await createPageHost({ ownerClient: async () => ({}), api: api(log) })(input);
    expect(log).toEqual(['row', 'off:true', 'variant']); expect(out).toMatchObject({ pageId: PAGE, contactId: 'ann12345', held: true });
  });
  it('fails closed: if the link cannot be switched off nothing is stored', async () => {
    const log = []; await expect(createPageHost({ ownerClient: async () => ({}), api: api(log, { off: true }) })(input)).rejects.toThrow();
    expect(log).toEqual(['row', 'off:true']);
  });
  it('a variant that cannot be stored reports that the link is already off; a contact on another page stops everything', async () => {
    await expect(createPageHost({ ownerClient: async () => ({}), api: api([], { variant: true }) })(input)).rejects.toMatchObject({ held: true });
    const log = []; await expect(createPageHost({ ownerClient: async () => ({}), api: api(log, { row: true }) })(input)).rejects.toThrow();
    expect(log).toEqual(['row']);
  });
  it('a page made again with exactly what was ticked leaves the link alone', async () => {
    const log = []; await createPageHost({ ownerClient: async () => ({}), api: api(log) })({ ...input, hold: false });
    expect(log).toEqual(['row', 'variant']);
  });
});

describe('share outputs', () => {
  async function approved() { const { draft } = await madeDraft(); approve(draft, ['ann12345', 'bob12345']); return draft; }
  it('the CSV has prospect, personal link, thumbnail URL and status, only for approved rows, without email unless asked', async () => {
    const d = await approved(); const rows = shareRows(d); const csv = shareCsv(rows).trim().split('\r\n');
    expect(csv[0]).toBe('Prospect,Company,Personal link,Thumbnail URL,Status'); expect(csv).toHaveLength(3);
    expect(csv[1]).toBe(`Ann Lee,Acme Plumbing,https://x.example/p/${PAGE}?c=ann12345,${A_THUMB},"Approved, not published"`);
    expect(csv.join()).not.toMatch(/Cy Fox|@/); expect(shareCsv(rows, { includeEmail: true })).toContain('ann@acme-plumbing.example');
  });
  it('a name that looks like a formula cannot run in a spreadsheet', async () => {
    const d = await approved(); d.contacts[0].firstName = '=HYPERLINK("x")';
    expect(shareCsv(shareRows(d))).toContain("'=HYPERLINK");
  });
  it('copy-all text, the email (subject and body with the link and the thumbnail) and the preview link', async () => {
    const d = await approved(); const rows = shareRows(d);
    expect(copyAllText(rows)).toBe(`Ann Lee: https://x.example/p/${PAGE}?c=ann12345\nBob Ray: https://x.example/p/${PAGE}?c=bob12345`);
    const m = emailDraftFor(d, rows[0]);
    expect(m.subject).toBe('A video for Acme Plumbing'); expect(m.text).toContain(`https://x.example/p/${PAGE}?c=ann12345`); expect(m.text).toContain('Hi Ann,'); expect(m.html).toContain(A_THUMB);
    expect(allEmailsText(d, rows)).toContain('To: bob@bobs-bakery.example');
    expect(previewLinkFor(rows[0]).href).toBe(`${rows[0].pageUrl}&preview=1`); expect(rows[0].pageUrl).not.toContain('preview'); expect(previewLinkFor(rows[0]).note).toMatch(/not counted as a visit/);
  });
  it('every share output (rows, CSV, copy-all, email) carries the contact\u2019s player parameters and never email or an unknown Url parameter', async () => {
    const d = await approved();
    d.campaign.links[0] = { ...d.campaign.links[0], link: 'https://w.example/watch/a?c=ann12345&firstName=Ann&company=Acme&websiteShotUrl=https%3A%2F%2Fcdn.example%2Fa.jpg&websiteShotUrl__f=50%2C20&email=ann%40acme-plumbing.example&returnUrl=https%3A%2F%2Fevil.example&nextUrl=x' };
    const rows = shareRows(d);
    const want = `https://x.example/p/${PAGE}?c=ann12345&firstName=Ann&company=Acme&websiteShotUrl=https%3A%2F%2Fcdn.example%2Fa.jpg&websiteShotUrl__f=50%2C20`;
    expect(rows[0].pageUrl).toBe(want);
    expect(shareCsv(rows)).toContain(want);
    expect(copyAllText(rows)).toContain(`Ann Lee: ${want}`);
    expect(emailDraftFor(d, rows[0]).text).toContain(want);
    expect(rows[1].pageUrl).toBe(`https://x.example/p/${PAGE}?c=bob12345`);
    const all = shareCsv(rows) + copyAllText(rows) + emailDraftFor(d, rows[0]).text;
    expect(all).not.toMatch(/returnUrl|nextUrl|evil\.example/);
    expect(shareCsv(rows) + copyAllText(rows)).not.toContain('ann%40');   // email only ever where it was asked for
  });
  it('never mixes prospects: every output line for Ann holds only Ann\u2019s link and thumbnail', async () => {
    const d = await approved(); const rows = shareRows(d);
    const a = emailDraftFor(d, rows[0]); expect(a.text + a.html).not.toMatch(/bob12345|bob@|Bobs/i);
    const b = emailDraftFor(d, rows[1]); expect(b.text + b.html).not.toMatch(/ann12345|ann@|Acme/i);
  });
});

describe('the Publish confirm says exactly how many links go live', () => {
  it('counts the ticked pages and the ones that stay off', async () => {
    const { draft } = await madeDraft(); approve(draft, ['ann12345', 'bob12345']);
    const plan = linkPlan(draft, PAGE); expect(plan).toMatchObject({ live: 2, held: 1 });
    expect(plan.restore.map((x) => x.contactId).sort()).toEqual(['ann12345', 'bob12345']);   // both were switched off when their drafts were made
    expect(plan.revoke).toEqual([]);                                                        // the third was already switched off: no needless call
    expect(publishConfirmText(plan)).toBe('Publish the campaign page now? 2 personal links (the pages you ticked) will go live for anyone who has them. 1 other personal link with a draft page stays switched off and shows the generic page. Nothing is sent.');
  });
});
