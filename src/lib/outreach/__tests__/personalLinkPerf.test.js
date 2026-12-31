// The published personal link is resolved ONCE per batch (one review, one export), not once per prospect, and gives the same answers as the old per-call logic.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../personalPagesState.js', async () => {
  const actual = await vi.importActual('../personalPagesState.js');
  return { ...actual, cleanPersonalPages: vi.fn(actual.cleanPersonalPages) };
});

import { cleanPersonalPages } from '../personalPagesState.js';
import { publishedPageUrl, publishedLinkLookup, pageReviewRows, setApproval, markPublished } from '../pageShare.js';
import { buildReview, linkOfProspect } from '../campaignReview.js';

const PAGE = 'abcdefgh12';
const STILL = 'https://proj.example/storage/v1/object/public/uploads/s.jpg';
const cid = (i) => `c${String(i).padStart(7, '0')}`;
const pageUrl = (i) => `https://site.example/p/${PAGE}?c=${cid(i)}`;

const campaign = (n, personalPages) => ({
  name: 'Big',
  contacts: Array.from({ length: n }, (_, i) => ({ id: cid(i), firstName: `P${i}`, company: `Co${i}`, email: `p${i}@co${i}.example` })),
  campaign: { id: 'c1', url: 'https://site.example/watch/vid12345', page: { id: PAGE, url: `https://site.example/p/${PAGE}` },
    links: Array.from({ length: n }, (_, i) => ({ contactId: cid(i), link: `https://site.example/watch/vid12345?c=${cid(i)}`, stillUrl: STILL })) },
  personalPages,
});
const entry = (i, status = 'draft', over = {}) => ({ pageId: PAGE, contactId: cid(i), url: pageUrl(i), status, updatedAt: '2026-12-01T00:00:00Z', ...over });
const reviewOf = (extra = {}) => ({ at: '2026-12-01T00:00:00Z', included: ['name'], omitted: [], thumbnailUrl: STILL, approvedAt: '2026-12-01T01:00:00Z', ...extra });

// The previous logic, row by row: used as the oracle.
function oldUrl(draft, link) {
  const id = String(link?.contactId ?? '');
  if (!id) return '';
  const r = pageReviewRows(draft).find((x) => x.id === id);
  if (!r || !r.approved || r.pageStatus !== 'published' || !r.pageUrl || !r.contactId) return '';
  if (draft.personalPages?.held?.[r.contactId]) return '';
  return /^https:\/\//i.test(r.pageUrl) ? r.pageUrl : '';
}

beforeEach(() => { cleanPersonalPages.mockClear(); });

describe('one lookup per batch', () => {
  it('buildReview builds the lookup once for 500 prospects with a published page', () => {
    const n = 500;
    const byId = {}; const review = {};
    for (let i = 0; i < n; i += 1) { byId[cid(i)] = entry(i, 'published'); review[cid(i)] = reviewOf(); }
    const d = campaign(n, { masterPageId: PAGE, byId, review, held: {} });
    cleanPersonalPages.mockClear();
    const rows = buildReview(d, { now: 1 }).rows;
    expect(rows).toHaveLength(n);
    expect(rows[0].pageLink).toBe(pageUrl(0));
    expect(rows[n - 1].pageLink).toBe(pageUrl(n - 1));
    const afterReview = cleanPersonalPages.mock.calls.length;
    // The personal-pages state is cleaned a fixed small number of times, never once per prospect.
    expect(afterReview).toBeGreaterThan(0);   // the spy really sees the state builder
    expect(afterReview).toBeLessThanOrEqual(2);
  });

  it('a campaign with NO personal pages resolves 500 prospects without building any state', () => {
    const d = campaign(500, undefined);
    cleanPersonalPages.mockClear();
    const rows = buildReview(d, { now: 1 }).rows;
    expect(rows).toHaveLength(500);
    expect(rows[3].pageLink).toBe(`https://site.example/watch/vid12345?c=${cid(3)}`);
    expect(cleanPersonalPages).not.toHaveBeenCalled();
    for (const l of d.campaign.links) expect(publishedPageUrl(d, l)).toBe('');
    expect(cleanPersonalPages).not.toHaveBeenCalled();
  });

  it('pages that exist but none is published also exit before any work', () => {
    const d = campaign(500, { masterPageId: PAGE, byId: { [cid(0)]: entry(0, 'approved') }, review: { [cid(0)]: reviewOf() }, held: {} });
    cleanPersonalPages.mockClear();
    for (const l of d.campaign.links) expect(publishedPageUrl(d, l)).toBe('');
    expect(cleanPersonalPages).not.toHaveBeenCalled();
  });

  it('with a passed lookup, per-prospect resolution does no state work at all', () => {
    const n = 200; const byId = {}; const review = {};
    for (let i = 0; i < n; i += 1) { byId[cid(i)] = entry(i, 'published'); review[cid(i)] = reviewOf(); }
    const d = campaign(n, { masterPageId: PAGE, byId, review, held: {} });
    const lookup = publishedLinkLookup(d);
    cleanPersonalPages.mockClear();
    for (const l of d.campaign.links) expect(linkOfProspect(d, l, lookup)).toBe(pageUrl(Number(l.contactId.slice(1))));
    expect(cleanPersonalPages).not.toHaveBeenCalled();
  });

  it('the lookup is never kept between calls: unpublishing is seen at once', () => {
    const d = campaign(3, { masterPageId: PAGE, byId: { [cid(1)]: entry(1, 'published') }, review: { [cid(1)]: reviewOf() }, held: {} });
    expect(publishedPageUrl(d, d.campaign.links[1])).toBe(pageUrl(1));
    d.personalPages.byId[cid(1)].status = 'approved';
    expect(publishedPageUrl(d, d.campaign.links[1])).toBe('');
    d.personalPages.byId[cid(1)].status = 'published';
    d.personalPages.held[cid(1)] = true;
    expect(publishedPageUrl(d, d.campaign.links[1])).toBe('');
  });
});

describe('same answers as the old per-call logic', () => {
  it('a mixed campaign: published, draft, unticked, out of date, held, non-https, no page', () => {
    const d = campaign(8, {
      masterPageId: PAGE,
      byId: {
        [cid(0)]: entry(0, 'published'),                                   // live
        [cid(1)]: entry(1, 'draft'),                                       // draft
        [cid(2)]: entry(2, 'published'),                                   // published but not ticked
        [cid(3)]: entry(3, 'published'),                                   // out of date (new thumbnail)
        [cid(4)]: entry(4, 'published'),                                   // held
        [cid(5)]: entry(5, 'published', { url: 'http://site.example/p/x' }), // non-https (cleaned away)
        [cid(6)]: entry(6, 'published', { pageId: 'zzzzzzzz99' }),         // another campaign page
      },
      review: {
        [cid(0)]: reviewOf(), [cid(1)]: reviewOf({ approvedAt: undefined }), [cid(2)]: reviewOf({ approvedAt: undefined }),
        [cid(3)]: reviewOf({ thumbnailUrl: 'https://proj.example/old.jpg' }), [cid(4)]: reviewOf(), [cid(5)]: reviewOf(), [cid(6)]: reviewOf(),
      },
      held: { [cid(4)]: true },
    });
    const lookup = publishedLinkLookup(d);
    const expected = {};
    for (const l of d.campaign.links) expected[l.contactId] = oldUrl(d, l);
    expect(expected[cid(0)]).toBe(pageUrl(0));
    expect(Object.values(expected).filter(Boolean)).toHaveLength(1);
    for (const l of d.campaign.links) {
      expect(publishedPageUrl(d, l, lookup)).toBe(expected[l.contactId]);
      expect(publishedPageUrl(d, l)).toBe(expected[l.contactId]);
    }
    // an unknown-state hold is never handed out either
    d.personalPages.held[cid(0)] = 'unknown';
    expect(publishedPageUrl(d, d.campaign.links[0])).toBe(oldUrl(d, d.campaign.links[0]));
    expect(publishedPageUrl(d, d.campaign.links[0])).toBe('');
  });

  it('after ticking and publishing through the real helpers', () => {
    const d = campaign(4, { masterPageId: PAGE, byId: { [cid(0)]: entry(0), [cid(1)]: entry(1) }, review: { [cid(0)]: reviewOf({ approvedAt: undefined }), [cid(1)]: reviewOf({ approvedAt: undefined }) }, held: {} });
    d.personalPages = setApproval(d, [cid(0)], true).personalPages;
    d.personalPages = markPublished(d).personalPages;
    for (const l of d.campaign.links) expect(publishedPageUrl(d, l)).toBe(oldUrl(d, l));
    expect(publishedPageUrl(d, d.campaign.links[0])).toBe(pageUrl(0));
    expect(publishedPageUrl(d, d.campaign.links[1])).toBe('');
  });

  it('an unknown contact or a link without a contact id gets nothing', () => {
    const d = campaign(1, { masterPageId: PAGE, byId: { [cid(0)]: entry(0, 'published') }, review: { [cid(0)]: reviewOf() }, held: {} });
    expect(publishedPageUrl(d, { contactId: 'nobody' })).toBe('');
    expect(publishedPageUrl(d, {})).toBe('');
    expect(publishedPageUrl(d, null)).toBe('');
  });
});
