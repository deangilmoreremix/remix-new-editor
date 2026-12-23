// Task 03 (VP-007 videos, VP-008 offers, VP-009 contacts): what the worker found -> the reviewed profile -> the page.
import { describe, it, expect } from 'vitest';
import {
  normalizeDiscovery, approveProfile, removeItem, mergeRefresh, mergeOwnerDecisions, diffProfiles, publishable, editBusinessField, validateBusinessField,
  editOffer, editVideo, addVideoByUrl, setVideoRights, addContact, editContact, confirmOwnAddress, addManualItem, PROFILE_LIMITS, needsOwnConfirmation,
} from '../enhance/businessProfile.js';
import { classifyVideoUrl, videoPlayerSource, validatePhone, validateEmail, offerStatus, contactDisplay } from '../enhance/factUtils.js';
import { sanitizeSavedProfile } from '../enhance/savedProfile.js';
import { approvedView } from '../enhance/approvedView.js';
import { approvedProfileVideos } from '../enhance/profileVideos.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { buildProposals, applyProposals, defaultSelection, componentsOf } from '../enhance/profilePatch.js';
import { defaultConfig, sanitizeConfig } from '../templates.js';

const S = 'https://acme.example/';
const NOW = '2026-12-01T10:00:00.000Z';
const NOW_MS = Date.parse(NOW);
const worker = (extra = {}) => ({
  discoveredAssets: [],
  business_profile: {
    website: S, name: 'Acme', about_text: 'We fix things.', extracted_at: NOW,
    phone: { value: '+1 555 010 2030', source_url: S + 'contact', method: 'json-ld', confidence: 0.9 },
    email: { value: 'info@acme.example', source_url: S + 'contact', method: 'mailto', confidence: 0.8 },
    video_items: [
      { url: S + 'media/tour.mp4', kind: 'file', title: 'Shop tour', thumbnail_url: S + 'p/poster.jpg', source_url: S + 'about', method: 'video-tag', confidence: 0.85 },
      { url: 'https://www.youtube.com/embed/abcDEF12345', kind: 'embed', provider: 'youtube', title: 'Our story', source_url: S, method: 'iframe', confidence: 0.85 },
      { url: 'https://www.youtube.com/watch?v=abcDEF12345', kind: 'embed', provider: 'youtube', title: 'Our story (watch page)', source_url: S + 'blog', method: 'link', confidence: 0.6 },
      { url: 'https://player.vimeo.com/video/123456789', kind: 'embed', provider: 'vimeo', source_url: S, method: 'iframe', confidence: 0.85 },
      { url: 'http://insecure.example/a.mp4', kind: 'file', source_url: S, method: 'link', confidence: 0.6 },
      { url: S + 'about', kind: 'file', source_url: S, method: 'link', confidence: 0.6 },
      { url: 'javascript:alert(1)', kind: 'file', source_url: S, method: 'link', confidence: 0.6 },
    ],
    offers: [
      { text: 'Winter tune-up: 20% off all heating checks', title: 'Winter tune-up', discount: '20% off', conditions: 'New customers only', valid_from: '2026-11-01', valid_until: '2026-12-31', limited: true, source_url: S + 'deals', method: 'json-ld', confidence: 0.8 },
      { text: 'Summer special 10% off', discount: '10% off', valid_until: '2026-06-30T23:59:00-05:00', source_url: S + 'deals', method: 'json-ld', confidence: 0.8 },
      { text: 'Free quote on every job', source_url: S, method: 'page-text', confidence: 0.5 },
      { text: 'free  quote on every job!', source_url: S + 'x', method: 'page-text', confidence: 0.5 },
    ],
    contact_points: [
      { kind: 'phone', value: '+15550109999', label: 'Service line', source_url: S, method: 'tel', confidence: 0.8 },
      { kind: 'phone', value: '+1 (555) 010-2030', source_url: S, method: 'tel', confidence: 0.8 },        // the main number again
      { kind: 'phone', value: '123', source_url: S, method: 'tel', confidence: 0.8 },                       // not a phone number
      { kind: 'email', value: 'sales@acme.example', source_url: S, method: 'mailto', confidence: 0.8 },
      { kind: 'email', value: 'joe.smith@gmail.com', source_url: S + 'team', method: 'mailto', confidence: 0.8 },
      { kind: 'email', value: 'logo@2x.png', source_url: S, method: 'mailto', confidence: 0.8 },
      { kind: 'contact_page', value: S + 'contact-us', label: 'Contact', source_url: S, method: 'link', confidence: 0.7 },
      { kind: 'contact_form', value: S + 'send', source_url: S + 'contact-us', method: 'form', confidence: 0.6 },
    ],
    ...extra,
  },
});
const profile = (extra, opts = {}) => normalizeDiscovery(worker(extra), { websiteUrl: S, now: NOW, ...opts });
const by = (list, f) => list.find(f);

describe('VP-007 videos', () => {
  it('lists the videos the site publishes with title, thumbnail, source page, kind and observed time; all unapproved', () => {
    const v = profile().videos;
    const tour = by(v, (x) => x.url.endsWith('tour.mp4'));
    expect(tour).toMatchObject({ title: 'Shop tour', thumbnail: S + 'p/poster.jpg', sourcePage: S + 'about', kind: 'file', provider: '', approved: false, rights: 'unreviewed' });
    expect(tour.provenance).toMatchObject({ sourceUrl: S + 'about', observedAt: NOW, kind: 'observed' });
    expect(by(v, (x) => x.provider === 'vimeo')).toMatchObject({ kind: 'embed', title: '', thumbnail: '' });
    expect(v.every((x) => x.approved === false && x.rights === 'unreviewed')).toBe(true);
  });
  it('keeps only https addresses of a video, and says how many were left out', () => {
    const p = profile();
    expect(p.videos.map((x) => x.url)).toEqual([S + 'media/tour.mp4', 'https://www.youtube.com/embed/abcDEF12345', 'https://player.vimeo.com/video/123456789']);
    expect(p.warnings.join(' ')).toMatch(/3 video addresses were left out/);
  });
  it('two addresses of the same YouTube video are one item', () => {
    expect(profile().videos.filter((x) => x.provider === 'youtube')).toHaveLength(1);
    expect(classifyVideoUrl('https://youtu.be/abcDEF12345?t=3').key).toBe(classifyVideoUrl('https://www.youtube.com/watch?v=abcDEF12345').key);
  });
  it('is bounded and says so', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ url: `${S}v/${i}.mp4`, kind: 'file', source_url: S }));
    const p = profile({ video_items: many });
    expect(p.videos).toHaveLength(PROFILE_LIMITS.videos);
    expect(p.warnings.join(' ')).toMatch(/16 more videos/);
  });
  it('still reads the plain address list an older worker sends', () => {
    const p = profile({ video_items: undefined, videos: [S + 'old.mp4', 'https://vimeo.com/123456789', 'not a url'] });
    expect(p.videos.map((v) => [v.kind, v.provider])).toEqual([['file', ''], ['embed', 'vimeo']]);
    expect(p.videos[0].title).toBe('');
  });
  it('classifies the three providers and files; anything else is not a video', () => {
    expect(classifyVideoUrl('https://fast.wistia.net/embed/iframe/abc123xyz9')).toMatchObject({ kind: 'embed', provider: 'wistia' });
    expect(classifyVideoUrl('https://cdn.example/live/index.m3u8')).toMatchObject({ kind: 'file', playableFile: true });
    expect(classifyVideoUrl('https://cdn.example/a.ogv')).toMatchObject({ kind: 'file', playableFile: false });
    ['https://example.com/page', 'ftp://x/a.mp4', 'data:video/mp4;base64,AAAA', 'javascript:alert(1)', 'https://user:pw@x.example/a.mp4', ''].forEach((u) => expect(classifyVideoUrl(u)).toBeNull());
  });
  it('only approved AND rights-cleared videos reach the page; third-party and rejected never', () => {
    let p = profile();
    const id = (n) => by(p.videos, (x) => x.url.includes(n)).id;
    expect(approvedView(p).videos).toEqual([]);
    p = approveProfile(p, [id('tour.mp4'), id('vimeo')]);
    expect(approvedView(p).videos).toEqual([]);                                   // approved, but no rights decision
    p = setVideoRights(p, id('tour.mp4'), 'owned');
    expect(approvedView(p).videos.map((v) => v.url)).toEqual([S + 'media/tour.mp4']);
    p = setVideoRights(p, id('tour.mp4'), 'third_party');
    expect(approvedView(p).videos).toEqual([]);
    p = setVideoRights(p, id('tour.mp4'), 'rejected');
    expect(by(p.videos, (x) => x.url.includes('tour.mp4'))).toMatchObject({ approved: false, rejected: true });
    expect(publishable(p).videos).toEqual([]);
  });
  it('approved videos are selectable in the video player: files play, and so do YouTube / Vimeo / Wistia embeds', () => {
    let p = profile();
    const ids = p.videos.map((v) => v.id);
    p = approveProfile(p, ids);
    ids.forEach((i) => { p = setVideoRights(p, i, 'licensed'); });
    const list = approvedProfileVideos(p);
    expect(list.map((v) => [v.kind, v.playable])).toEqual([['file', true], ['embed', true], ['embed', true]]);
    expect(list[0]).toMatchObject({ title: 'Shop tour', thumbnail: S + 'p/poster.jpg' });
    expect(videoPlayerSource(p.videos[0])).toBe(S + 'media/tour.mp4');
    expect(videoPlayerSource(p.videos[1])).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=abcDEF12345#vp=/);   // YouTube: the canonical address with the title and source page kept
    expect(list[1]).toMatchObject({ provider: 'youtube', playable: true, sourcePage: S });
    expect(approvedProfileVideos(profile())).toEqual([]);     // nothing unapproved is listed
  });
  it('an approved file goes to the video player only as an opt-in proposal, an approved embed becomes a footer link', () => {
    let p = profile();
    p = approveProfile(p, p.videos.map((v) => v.id));
    p.videos.forEach((v) => { p = setVideoRights(p, v.id, 'owned'); });
    const puck = defaultConfig('editable-pb-agent').editor;
    const { proposals } = buildProposals(approvedView(p), puck, { insert: true });
    const slot = proposals.find((x) => /#slotVideo$/.test(x.path));
    expect(slot).toMatchObject({ next: S + 'media/tour.mp4' });
    expect(slot.warnings.length).toBeGreaterThan(0);
    expect(defaultSelection(proposals)).not.toContain(slot.id);
    const links = proposals.find((x) => /#links$/.test(x.path));
    expect(JSON.stringify(links.next)).toMatch(/Watch: Our story/);
    expect(JSON.stringify(links.next)).not.toContain('tour.mp4');
    const { data } = applyProposals(puck, proposals, [slot.id, links.id]);
    expect(JSON.stringify(data)).toContain(S + 'media/tour.mp4');
  });
  it('an unapproved video reaches no page part', () => {
    const cfg = applySiteProfile(defaultConfig('editable-pb-agent'), profile());
    expect(JSON.stringify(cfg.editor)).not.toMatch(/tour\.mp4|youtube|vimeo/);
  });
  it('adds by address: https only, a video only, no duplicates; the new video is NOT approved', () => {
    const p = profile();
    expect(addVideoByUrl(p, '').error).toMatch(/Paste/);
    expect(addVideoByUrl(p, 'http://cdn.example/a.mp4').error).toMatch(/https/);
    expect(addVideoByUrl(p, 'javascript:alert(1)').error).toMatch(/normal web address/);
    expect(addVideoByUrl(p, 'https://example.com/about').error).toMatch(/not a video/);
    expect(addVideoByUrl(p, 'https://youtu.be/abcDEF12345').error).toMatch(/already/);
    const ok = addVideoByUrl(p, 'https://cdn.example/new.webm?x=1', { title: 'My film' });
    expect(ok.error).toBeUndefined();
    const v = by(ok.profile.videos, (x) => x.id === ok.id);
    expect(v).toMatchObject({ title: 'My film', kind: 'file', approved: false, rights: 'unreviewed' });
    expect(v.provenance.method).toBe('manual');
    expect(approvedView(ok.profile).videos).toEqual([]);
  });
  it('edits a title, removes (remembered in dismissed) and a refresh keeps the edits, the removal, a typed video, approvals and rights', () => {
    let p = profile();
    const tour = by(p.videos, (x) => x.url.endsWith('tour.mp4')).id;
    const vimeo = by(p.videos, (x) => x.provider === 'vimeo').id;
    p = approveProfile(p, [tour]); p = setVideoRights(p, tour, 'owned');
    p = editVideo(p, tour, { title: 'Our workshop' });
    p = removeItem(p, 'videos', vimeo);
    expect(p.dismissed[`videos.${vimeo}`]).toBe(true);
    p = addVideoByUrl(p, 'https://cdn.example/typed.mp4', { title: 'Typed' }).profile;
    const typed = by(p.videos, (x) => x.url.endsWith('typed.mp4')).id;
    // the website is read again: the title changed there, the vimeo video is still published, and a new video appeared
    const again = profile({ video_items: [...worker().business_profile.video_items, { url: S + 'new.mp4', kind: 'file', title: 'New', source_url: S, method: 'video-tag', confidence: 0.8 }].map((v) => (v.url.endsWith('tour.mp4') ? { ...v, title: 'Shop tour (renamed on the site)' } : v)) });
    const m = mergeRefresh(p, again);
    expect(by(m.videos, (v) => v.id === tour)).toMatchObject({ title: 'Our workshop', approved: true, rights: 'owned' });
    expect(m.videos.some((v) => v.id === vimeo)).toBe(false);
    expect(by(m.videos, (v) => v.id === typed)).toBeTruthy();
    expect(by(m.videos, (v) => v.url.endsWith('new.mp4'))).toMatchObject({ approved: false, rights: 'unreviewed' });
    expect(diffProfiles(p, again).some((c) => c.path === `videos.${vimeo}`)).toBe(false);   // a removed video is not offered back as new
    const m2 = mergeOwnerDecisions(p, again);
    expect(by(m2.videos, (v) => v.id === tour).title).toBe('Our workshop');
    expect(m2.videos.some((v) => v.id === vimeo)).toBe(false);
  });
  it('survives saving: the sanitized copy keeps every video field and drops unsafe addresses', () => {
    let p = profile();
    p = approveProfile(p, [p.videos[0].id]); p = setVideoRights(p, p.videos[0].id, 'owned');
    const s = sanitizeSavedProfile(p);
    expect(s.videos[0]).toMatchObject({ title: 'Shop tour', thumbnail: S + 'p/poster.jpg', sourcePage: S + 'about', kind: 'file', rights: 'owned', approved: true });
    expect(sanitizeSavedProfile(s)).toEqual(s);
    const hostile = sanitizeSavedProfile({ ...s, videos: [{ ...s.videos[0], url: 'http://x.example/a.mp4' }, { ...s.videos[0], id: 'v2', url: 'javascript:alert(1)' }, { ...s.videos[0], id: 'v3', url: S + 'page' }] });
    expect(hostile.videos).toEqual([]);
  });
});

describe('VP-008 offers', () => {
  it('carries the title, terms, discount and validity as published, with source and observed time', () => {
    const o = by(profile().offers, (x) => x.name === 'Winter tune-up');
    expect(o).toMatchObject({ terms: 'New customers only', discount: '20% off', startsAt: '2026-11-01', endsAt: '2026-12-31', limited: true, approved: false, validText: '2026-11-01 to 2026-12-31' });
    expect(o.description).toMatch(/20% off all heating checks/);
    expect(o.provenance).toMatchObject({ sourceUrl: S + 'deals', observedAt: NOW, kind: 'observed' });
  });
  it('never invents a discount, price, date or terms; a date keeps the day the site wrote', () => {
    const free = by(profile().offers, (x) => /Free quote/i.test(x.name));
    expect(free).toMatchObject({ terms: '', discount: '', promoCode: '', startsAt: '', endsAt: '', validity: 'unknown' });
    expect(by(profile().offers, (x) => /Summer/.test(x.name)).endsAt).toBe('2026-06-30');   // not moved to July 1 by the time zone
  });
  it('the same offer found twice is one', () => {
    expect(profile().offers.filter((o) => /free quote/i.test(o.name))).toHaveLength(1);
  });
  it('flags an expired offer (kept in the list, never hidden)', () => {
    const p = profile();
    const st = (n) => offerStatus(by(p.offers, (o) => o.name.includes(n)), NOW_MS);
    expect(st('Summer')).toBe('expired'); expect(st('Winter')).toBe('active'); expect(st('Free quote')).toBe('undated');
    expect(offerStatus({ startsAt: '2027-01-01', endsAt: '2027-02-01' }, NOW_MS)).toBe('upcoming');
    expect(offerStatus({ endsAt: '2026-12-01' }, NOW_MS)).toBe('active');   // the whole end day still counts
    expect(p.offers).toHaveLength(3);
  });
  it('edits terms and dates (a bad date is refused), approves, removes (remembered), adds by hand', () => {
    let p = profile();
    const id = by(p.offers, (o) => o.name === 'Winter tune-up').id;
    expect(editOffer(p, id, { endsAt: 'next friday' }).error).toMatch(/year-month-day/);
    p = editOffer(p, id, { terms: 'Existing customers too', endsAt: '2027-01-15', name: 'Winter tune-up 2027' }).profile;
    expect(by(p.offers, (o) => o.id === id)).toMatchObject({ terms: 'Existing customers too', endsAt: '2027-01-15', name: 'Winter tune-up 2027', validity: 'dated' });
    expect(p.manual[`offers.${id}`]).toBe(true);
    p = approveProfile(p, [id]);
    expect(by(p.offers, (o) => o.id === id).approved).toBe(true);
    const gone = by(p.offers, (o) => /Summer/.test(o.name)).id;
    p = removeItem(p, 'offers', gone);
    expect(p.offers.some((o) => o.id === gone)).toBe(false); expect(p.dismissed[`offers.${gone}`]).toBe(true);
    p = addManualItem(p, 'offers', 'Spring checkup');
    const mine = by(p.offers, (o) => o.name === 'Spring checkup');
    expect(mine).toMatchObject({ approved: true, terms: '', endsAt: '' });
    p = editOffer(p, mine.id, { terms: 'Book before April', endsAt: '2027-03-31' }).profile;
    // a refresh keeps the edit, the removal and the typed offer
    const m = mergeRefresh(p, profile());
    expect(by(m.offers, (o) => o.id === id)).toMatchObject({ terms: 'Existing customers too', endsAt: '2027-01-15', approved: true });
    expect(m.offers.some((o) => o.id === gone)).toBe(false);
    expect(by(m.offers, (o) => o.id === mine.id)).toMatchObject({ terms: 'Book before April', endsAt: '2027-03-31' });
  });
  it('approved offers feed the banner, the countdown and the packages offer clock; an unapproved offer feeds nothing', () => {
    const puck = defaultConfig('editable-pb-agent').editor;
    const bar = componentsOf(puck).find((c) => c.type === 'CtaBar');
    let p = profile();
    expect(buildProposals(approvedView(p), puck, { now: NOW_MS, insert: true }).proposals.some((x) => /Offer/.test(x.label))).toBe(false);
    p = approveProfile(p, [by(p.offers, (o) => o.name === 'Winter tune-up').id]);
    const { proposals } = buildProposals(approvedView(p), puck, { now: NOW_MS, insert: true });
    const banner = proposals.find((x) => x.path === `${bar.props.id}#text`);
    expect(banner).toMatchObject({ status: 'proposed' });
    expect(banner.next).toBe('Winter tune-up — 20% off — New customers only');
    expect(defaultSelection(proposals)).toContain(banner.id);
    expect(applyProposals(puck, proposals, [banner.id]).data.content.find((c) => c.props.id === bar.props.id).props.text).toBe(banner.next);
    // sections that already take an offer
    const withClock = { ...puck, content: [...puck.content, { type: 'Countdown', props: { id: 'cd1', label: 'Offer ends in', endsAt: '', expiredText: 'This offer has ended' } }, { type: 'PackagesCard', props: { id: 'pk1', title: 'Plans', plans: [], offerLabel: '', offerEndsAt: '' } }] };
    const more = buildProposals(approvedView(p), withClock, { now: NOW_MS }).proposals;
    expect(more.find((x) => x.path === 'cd1#endsAt').next).toBe('2026-12-31T23:59:00Z');
    expect(more.find((x) => x.path === 'pk1#offerEndsAt').next).toBe('2026-12-31T23:59:00Z');
    expect(more.find((x) => x.path === 'pk1#offerLabel').next).toBe('Winter tune-up');
  });
  it('an expired offer is blocked from the page', () => {
    const puck = defaultConfig('editable-pb-agent').editor;
    let p = profile();
    p = approveProfile(p, [by(p.offers, (o) => /Summer/.test(o.name)).id]);
    const { proposals } = buildProposals(approvedView(p), puck, { now: NOW_MS, insert: true });
    const banner = proposals.find((x) => /Offer banner/.test(x.label));
    expect(banner).toMatchObject({ status: 'blocked' }); expect(banner.reason).toMatch(/ended on 2026-06-30/);
    expect(applyProposals(puck, proposals, [banner.id]).applied).toHaveLength(0);
  });
  it('a design with no banner gets the live offers as a cards section; the saved page keeps it', () => {
    let p = profile();
    p = approveProfile(p, p.offers.map((o) => o.id));
    const lean = { content: componentsOf(defaultConfig('editable-pb-agent').editor).filter((c) => c.type === 'Hero' || c.type === 'Footer'), root: { props: {} } };
    const r = buildProposals(approvedView(p), lean, { now: NOW_MS, insert: true });
    const cards = r.proposals.find((x) => x.insert?.block.props.role === 'offers');
    expect(cards.next.map((c) => c.title)).toEqual(['Winter tune-up', 'Free quote on every job']);   // the expired summer offer is not shown
    const { data } = applyProposals(lean, r.proposals, [cards.id]);
    expect(sanitizeConfig({ editor: data }).editor.content.some((c) => c.type === 'ProfileCards' && c.props.role === 'offers')).toBe(true);
  });
  it('survives saving', () => {
    const s = sanitizeSavedProfile(profile());
    expect(by(s.offers, (o) => o.name === 'Winter tune-up')).toMatchObject({ terms: 'New customers only', discount: '20% off', startsAt: '2026-11-01', endsAt: '2026-12-31', limited: true });
    expect(sanitizeSavedProfile(s)).toEqual(s);
  });
});

describe('VP-009 contact details', () => {
  it('validates and tidies phone numbers without adding anything', () => {
    expect(validatePhone('(555) 234-5678')).toMatchObject({ ok: true, display: '(555) 234-5678', tel: '5552345678' });
    expect(validatePhone('555.234.5678').display).toBe('(555) 234-5678');
    expect(validatePhone('+1 555 234 5678')).toMatchObject({ ok: true, display: '+1 (555) 234-5678', tel: '+15552345678' });
    expect(validatePhone('+44 20 7946 0958')).toMatchObject({ ok: true, display: '+44 20 7946 0958', tel: '+442079460958' });
    expect(validatePhone('555 234 5678 ext 12')).toMatchObject({ ok: true, value: '555 234 5678 ext. 12' });
    ['', '123', 'call us any time', '555-CALL-NOW', '0000000000', '12345678901234567', '+0 555 234 5678', '555+234+5678'].forEach((x) => expect(validatePhone(x).ok).toBe(false));
  });
  it('validates emails and notices addresses that look like a private person', () => {
    expect(validateEmail('Info@Acme.Example')).toMatchObject({ ok: true, value: 'info@acme.example', personal: false });
    expect(validateEmail('mailto:sales@acme.example?subject=hi').value).toBe('sales@acme.example');
    expect(validateEmail('joe.smith@acme.example').personal).toBe(true);
    expect(validateEmail('joe@gmail.com').personal).toBe(true);
    expect(validateEmail('hello@acme.example').personal).toBe(false);
    ['', 'not-an-email', 'a@b', 'a b@c.com', 'logo@2x.png', 'a..b@c.com', '@c.com'].forEach((x) => expect(validateEmail(x).ok).toBe(false));
  });
  it('lists the extra phone numbers, emails, contact pages and forms with source and read time; invalid ones and repeats of the main ones are left out', () => {
    const p = profile();
    expect(p.contacts.map((c) => [c.kind, c.value])).toEqual([
      ['phone', '+15550109999'], ['email', 'sales@acme.example'], ['email', 'joe.smith@gmail.com'], ['contact_page', S + 'contact-us'], ['contact_form', S + 'send'],
    ]);
    expect(p.contacts[0]).toMatchObject({ label: 'Service line', approved: false, provenance: { sourceUrl: S, observedAt: NOW, method: 'page-text' } });
    expect(p.contacts[2].personal).toBe(true);
    expect(p.warnings.join(' ')).toMatch(/2 contact details found on the website did not look valid/);
    expect(p.business.phone.value).toBe('+1 555 010 2030');
  });
  it('an invalid main phone or email is not shown as a fact and the owner is told', () => {
    const p = profile({ phone: { value: 'call us any time', source_url: S }, email: { value: 'not-an-email', source_url: S } });
    expect(p.business.phone).toBeNull(); expect(p.business.email).toBeNull();
    expect(p.warnings.join(' ')).toMatch(/phone number found on the website did not look valid/);
    expect(p.warnings.join(' ')).toMatch(/email address found on the website did not look valid/);
  });
  it('typed phone and email are validated before they are stored', () => {
    const p = profile();
    expect(validateBusinessField('phone', 'abc').ok).toBe(false);
    expect(editBusinessField(p, 'phone', 'abc')).toBe(p);
    expect(editBusinessField(p, 'email', 'nope')).toBe(p);
    expect(editBusinessField(p, 'phone', '(555) 234-5678').business.phone).toMatchObject({ value: '(555) 234-5678', method: 'manual' });
    expect(editBusinessField(p, 'phone', '').business.phone).toBeNull();
  });
  it('contact details appear on the page only when approved', () => {
    const puck = defaultConfig('editable-pb-agent').editor;
    let p = profile();
    const footLinks = (v) => buildProposals(v, puck, { insert: true }).proposals;
    expect(JSON.stringify(footLinks(approvedView(p)).filter((x) => x.group === 'contact'))).not.toMatch(/555|@acme|contact-us|send/);   // nothing approved: no number, email or contact link (only the website name)
    p = approveProfile(p, ['business.phone', by(p.contacts, (c) => c.kind === 'contact_page').id, by(p.contacts, (c) => c.kind === 'phone').id, by(p.contacts, (c) => c.value === 'sales@acme.example').id]);
    const props = footLinks(approvedView(p));
    const footer = props.find((x) => /Footer contact line/.test(x.label));
    expect(footer.next).toMatch(/\+1 \(555\) 010-2030/);   // the page's own phone tidying (templates.cleanPhone), as before
    const band = props.find((x) => /Contact form text/.test(x.label));
    expect(band.next).toBe('+1 (555) 010-2030 / +1 (555) 010-9999 · sales@acme.example');
    expect(JSON.stringify(props.find((x) => /#links$/.test(x.path)).next)).toContain(S + 'contact-us');
    expect(band.next).not.toMatch(/info@acme/);   // the main email was never approved
    expect(JSON.stringify(props)).not.toMatch(/joe\.smith/);
  });
  it('an email that looks private is not approved by "approve", needs the owner to confirm it is the business\'s own, and is dropped from the page until then', () => {
    let p = profile();
    const joe = by(p.contacts, (c) => c.value === 'joe.smith@gmail.com');
    expect(needsOwnConfirmation(p, joe)).toBe(true);
    p = approveProfile(p, [joe.id]);
    expect(by(p.contacts, (c) => c.id === joe.id).approved).toBe(false);
    p = confirmOwnAddress(p, joe.id, true);
    p = approveProfile(p, [joe.id]);
    expect(approvedView(p).contacts.map((c) => c.value)).toEqual(['joe.smith@gmail.com']);
    p = confirmOwnAddress(p, joe.id, false);
    expect(approvedView(p).contacts).toEqual([]);
    // the main email too
    let q = profile({ email: { value: 'joe@gmail.com', source_url: S } });
    q = approveProfile(q, ['business.email']);
    expect(q.approvedFields).not.toContain('business.email');
    q = confirmOwnAddress(q, 'business.email', true); q = approveProfile(q, ['business.email']);
    expect(approvedView(q).business.email.value).toBe('joe@gmail.com');
    // a stale approval is still caught by the page view
    expect(approvedView({ ...q, ownConfirmed: [] }).business.email).toBeNull();
  });
  it('adds, edits and removes; invalid values are refused; duplicates are not added twice', () => {
    let p = profile();
    expect(addContact(p, 'phone', 'abc').error).toMatch(/digits/);
    expect(addContact(p, 'email', 'nope').error).toMatch(/email/);
    expect(addContact(p, 'contact_page', 'http://x.example/contact').error).toMatch(/https/);
    expect(addContact(p, 'phone', '+1 555 010 9999').error).toMatch(/already/);
    const r = addContact(p, 'phone', '(555) 234-5678', { label: 'Front desk' });
    expect(r.profile.contacts.at(-1)).toMatchObject({ kind: 'phone', value: '(555) 234-5678', approved: true, label: 'Front desk' });
    expect(contactDisplay(r.profile.contacts.at(-1))).toBe('(555) 234-5678');
    const priv = addContact(p, 'email', 'jane.doe@outlook.com');
    expect(priv.profile.contacts.at(-1)).toMatchObject({ personal: true, approved: false });
    const sales = by(p.contacts, (c) => c.value === 'sales@acme.example');
    expect(editContact(p, sales.id, { value: 'bad' }).error).toMatch(/email/);
    p = editContact(p, sales.id, { value: 'quotes@acme.example' }).profile;
    expect(p.contacts.some((c) => c.value === 'quotes@acme.example')).toBe(true);
    const page = by(p.contacts, (c) => c.kind === 'contact_page');
    p = removeItem(p, 'contacts', page.id);
    expect(p.dismissed[`contacts.${page.id}`]).toBe(true);
    const m = mergeRefresh({ ...p, contacts: [...p.contacts, r.profile.contacts.at(-1)], manual: { ...p.manual, ...r.profile.manual } }, profile());
    expect(m.contacts.some((c) => c.id === page.id)).toBe(false);
    expect(m.contacts.some((c) => c.value === '(555) 234-5678')).toBe(true);
    expect(m.contacts.some((c) => c.value === 'quotes@acme.example')).toBe(true);
    expect(m.contacts.some((c) => c.value === 'sales@acme.example')).toBe(false);   // the edited one replaced it; the website's old value does not come back as a second copy of the same entry
  });
  it('survives saving; a hand-edited invalid phone or email is dropped; approvals keep', () => {
    let p = profile();
    p = approveProfile(p, [by(p.contacts, (c) => c.kind === 'phone').id]);
    const s = sanitizeSavedProfile(p);
    expect(by(s.contacts, (c) => c.kind === 'phone')).toMatchObject({ approved: true, value: '+15550109999', label: 'Service line' });
    expect(sanitizeSavedProfile(s)).toEqual(s);
    const bad = sanitizeSavedProfile({ ...s, contacts: [{ ...s.contacts[0], id: 'x1', value: 'abc' }, { ...s.contacts[1], id: 'x2', kind: 'email', value: 'no' }, { ...s.contacts[0], id: 'x3', kind: 'contact_page', value: 'http://x.example/c' }], business: { ...s.business, phone: { value: 'call me', method: 'manual' }, email: { value: 'bad', method: 'manual' } } });
    expect(bad.contacts).toEqual([]); expect(bad.business.phone).toBeNull(); expect(bad.business.email).toBeNull();
  });
  it('is bounded', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ kind: 'phone', value: `+1 555 234 ${String(1000 + i)}`, source_url: S, method: 'tel' }));
    const p = profile({ contact_points: many });
    expect(p.contacts).toHaveLength(PROFILE_LIMITS.contacts);
    expect(p.warnings.join(' ')).toMatch(/more contact details/);
  });
});
