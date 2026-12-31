// Which address a prospect is sent: the /watch/ video page until their personal landing page is approved AND published, then that /p/ page; never a held or unpublished one.
import { describe, it, expect } from 'vitest';
import { publishedPageUrl, withPreviewThumb, setApproval, markPublished } from '../pageShare.js';
import { linkOfProspect, exportTable, exportCsv } from '../campaignReview.js';

const PAGE = 'abcdefgh12';
const STILL = 'https://proj.example/storage/v1/object/public/uploads/ann-still.jpg';
const WATCH = 'https://site.example/watch/vid12345?c=ann12345&firstName=Ann&company=Acme';
const PAGE_URL = `https://site.example/p/${PAGE}?c=ann12345`;

const mk = (over = {}) => ({
  name: 'Campaign',
  contacts: [{ id: 'ann12345', firstName: 'Ann', company: 'Acme', email: 'ann@acme.example' }, { id: 'bob12345', firstName: 'Bob', company: 'Bobs' }],
  campaign: { id: 'c1', url: 'https://site.example/watch/vid12345', page: { id: PAGE, url: `https://site.example/p/${PAGE}` }, links: [
    { contactId: 'ann12345', link: WATCH, stillUrl: STILL },
    { contactId: 'bob12345', link: 'https://site.example/watch/vid12345?c=bob12345' },
  ] },
  personalPages: {
    masterPageId: PAGE,
    byId: { ann12345: { pageId: PAGE, contactId: 'ann12345', url: PAGE_URL, status: 'draft', updatedAt: '2026-12-01T00:00:00Z' } },
    review: { ann12345: { at: '2026-12-01T00:00:00Z', included: ['name'], omitted: [], thumbnailUrl: STILL } },
    held: {},
  },
  ...over,
});
const ann = (d) => d.campaign.links[0];
const approve = (d) => { d.personalPages = setApproval(d, ['ann12345'], true).personalPages; return d; };
const publish = (d) => { d.personalPages = markPublished(d).personalPages; return d; };

describe('the personal link follows what the owner published', () => {
  it('before any page is made, the link stays the /watch/ page', () => {
    const d = mk({ personalPages: undefined });
    expect(publishedPageUrl(d, ann(d))).toBe('');
    expect(linkOfProspect(d, ann(d))).toBe(WATCH);
  });
  it('a draft page (not ticked, not published) is never used', () => {
    const d = mk();
    expect(publishedPageUrl(d, ann(d))).toBe('');
    expect(linkOfProspect(d, ann(d))).toBe(WATCH);
  });
  it('an approved page that is not published yet is never used', () => {
    const d = approve(mk());
    expect(d.personalPages.byId.ann12345.status).toBe('approved');
    expect(publishedPageUrl(d, ann(d))).toBe('');
  });
  it('after the owner ticks and publishes it, the link is that contact\u2019s /p/ page', () => {
    const d = publish(approve(mk()));
    expect(d.personalPages.byId.ann12345.status).toBe('published');
    expect(publishedPageUrl(d, ann(d))).toBe(PAGE_URL);
    expect(linkOfProspect(d, ann(d))).toBe(PAGE_URL);
  });
  it('only that prospect changes: a prospect with no page keeps the /watch/ link', () => {
    const d = publish(approve(mk()));
    expect(publishedPageUrl(d, d.campaign.links[1])).toBe('');
    expect(linkOfProspect(d, d.campaign.links[1])).toBe('https://site.example/watch/vid12345?c=bob12345');
  });
  it('a published page whose approval was taken back is not used', () => {
    const d = publish(approve(mk()));
    d.personalPages = setApproval(d, ['ann12345'], false).personalPages;
    expect(publishedPageUrl(d, ann(d))).toBe('');
  });
  it('a held link (switched off, or in an unknown state) is never handed out', () => {
    for (const held of [true, 'unknown']) {
      const d = publish(approve(mk()));
      d.personalPages.held = { ann12345: held };
      expect(publishedPageUrl(d, ann(d))).toBe('');
      expect(linkOfProspect(d, ann(d))).toBe(WATCH);
    }
  });
  it('a page that is out of date (new thumbnail since it was made, or another campaign page) is not used', () => {
    const d = publish(approve(mk()));
    d.campaign.links[0] = { ...ann(d), stillUrl: 'https://proj.example/storage/v1/object/public/uploads/new.jpg' };
    expect(publishedPageUrl(d, ann(d))).toBe('');
    const e = publish(approve(mk()));
    e.campaign.page = { id: 'zzzzzzzz99', url: 'https://site.example/p/zzzzzzzz99' };
    expect(publishedPageUrl(e, ann(e))).toBe('');
  });
  it('a stored page address that is not https is dropped', () => {
    const d = publish(approve(mk()));
    d.personalPages.byId.ann12345.url = 'http://site.example/p/abcdefgh12?c=ann12345';
    expect(publishedPageUrl(d, ann(d))).toBe('');
  });
  it('the CSV Page link column is filled with the published page, and empty again while only a draft exists', () => {
    const review = (d) => ({ rows: [{ id: 'ann12345', status: 'approved', link: WATCH, pageLink: linkOfProspect(d, ann(d)), thumbnailUrl: '', stillUrl: STILL, waivedKeys: [], decision: { at: '' } }] });
    const draft = mk();
    expect(exportTable(draft, review(draft))[1][6]).toBe('');
    const live = publish(approve(mk()));
    expect(exportTable(live, review(live))[1][6]).toBe(PAGE_URL);
    expect(exportCsv(live, review(live))).toContain(PAGE_URL);
    expect(exportCsv(draft, review(draft))).not.toContain('/p/');
  });
});

describe('a /watch/ link carries the prospect\u2019s own thumbnail for its social preview', () => {
  it('adds thumb only to a plain /watch/ link of a prospect that has a valid thumbnail', () => {
    const out = new URL(withPreviewThumb(WATCH, { stillUrl: STILL }));
    expect(out.searchParams.get('thumb')).toBe(STILL);
    expect(out.searchParams.get('c')).toBe('ann12345');
    expect(out.searchParams.get('firstName')).toBe('Ann');
  });
  it('leaves the link exactly as it was without a thumbnail, with an animated GIF, a plain http picture or a secret in the picture address', () => {
    expect(withPreviewThumb(WATCH, {})).toBe(WATCH);
    expect(withPreviewThumb(WATCH, { thumbnailUrl: 'https://proj.example/a.gif' })).toBe(WATCH);
    expect(withPreviewThumb(WATCH, { stillUrl: 'http://proj.example/a.jpg' })).toBe(WATCH);
    expect(withPreviewThumb(WATCH, { stillUrl: 'https://proj.example/a.jpg?token=abc' })).toBe(WATCH);
  });
  it('never touches a /p/ landing page link, another path, or a link that already has thumb', () => {
    expect(withPreviewThumb(PAGE_URL, { stillUrl: STILL })).toBe(PAGE_URL);
    expect(withPreviewThumb('https://site.example/v/biz/slug', { stillUrl: STILL })).toBe('https://site.example/v/biz/slug');
    const had = `${WATCH}&thumb=https%3A%2F%2Fx.example%2Fa.jpg`;
    expect(withPreviewThumb(had, { stillUrl: STILL })).toBe(had);
    expect(withPreviewThumb('not a url', { stillUrl: STILL })).toBe('not a url');
  });
});
