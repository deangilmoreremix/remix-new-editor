// @vitest-environment jsdom
// Task 05 (per-prospect video, VP-049): which videos a prospect's variant may carry, that an unapproved one never reaches the page, and that
// the existing player never keeps the previous prospect's video, state or error when the prospect changes. Vitest/jsdom only: not a browser.
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { PageContext } from '../editor/context.js';
import { VideoPlayer } from '../editor/components.jsx';
import { sanitizeVariant, sanitizeVariantVideo, applyVariantToPuck, stripUnapprovedAssets, unapprovedAssetUrls } from '../enhance/variants.js';

afterEach(() => { document.body.innerHTML = ''; });
const YT = 'abcDEF12345';

describe('which video a prospect variant may carry', () => {
  it('direct https files (mp4, webm, mov, m4v, m3u8) and YouTube / Vimeo / Wistia addresses are kept; providers are rewritten to the canonical watch address', () => {
    expect(sanitizeVariantVideo('https://cdn.test/a.mp4?x=1')).toBe('https://cdn.test/a.mp4?x=1');
    expect(sanitizeVariantVideo('https://cdn.test/live/a.m3u8')).toMatch(/\.m3u8$/);
    expect(sanitizeVariantVideo(`https://youtu.be/${YT}?t=3`)).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(sanitizeVariantVideo('https://player.vimeo.com/video/123456789')).toContain('vimeo.com/123456789');
    expect(sanitizeVariantVideo('https://acme.wistia.com/medias/abc123xyz9')).toContain('abc123xyz9');
  });
  it('refuses plain http, javascript:, data:, credentials, a provider address that is not a video, a picture and a web page', () => {
    for (const u of ['http://cdn.test/a.mp4', 'javascript:alert(1)', 'data:video/mp4;base64,AAAA', 'https://user:pw@cdn.test/a.mp4', 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv', 'https://vimeo.com/user', 'https://cdn.test/a.png', 'https://example.com/page', 'https://youtube.com.evil.com/watch?v=' + YT, '']) {
      expect(sanitizeVariantVideo(u), u).toBe('');
    }
  });
  it('sanitizeVariant keeps the embed and drops the rest; the page gets it in the hero video slot', () => {
    const v = sanitizeVariant({ headline: 'Hey Sarah', video: `https://youtu.be/${YT}` });
    expect(v.video).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(sanitizeVariant({ video: 'https://user:pw@cdn.test/a.mp4' }).video).toBeUndefined();
    const data = { root: { props: {} }, content: [{ type: 'Hero', props: { id: 'h', slotVideo: '' } }], zones: {} };
    const out = applyVariantToPuck(data, v);
    expect(out.data.content[0].props.slotVideo).toBe(v.video);
    expect(data.content[0].props.slotVideo).toBe('');   // the saved page is not rewritten
  });
  it('a video the business profile does not approve is excluded, whatever way it was typed (youtu.be = watch?v=)', () => {
    const config = { businessProfile: { assets: [{ url: `https://www.youtube.com/watch?v=${YT}`, approved: false, rights: 'unknown' }, { url: 'https://cdn.test/ok.mp4', approved: true, rights: 'owned' }, { url: 'https://cdn.test/no.mp4', approved: true, rights: 'unknown' }] } };
    const blocked = unapprovedAssetUrls(config);
    expect(stripUnapprovedAssets({ video: `https://youtu.be/${YT}` }, blocked).video).toBeUndefined();
    expect(stripUnapprovedAssets({ video: 'https://cdn.test/no.mp4' }, blocked).video).toBeUndefined();
    expect(stripUnapprovedAssets({ video: 'https://cdn.test/ok.mp4' }, blocked).video).toBe('https://cdn.test/ok.mp4');
  });
});

const ctx = (page, extra = {}) => ({ page, handlers: {}, preview: false, tokens: {}, ...extra });
async function mount(node) {
  const host = document.createElement('div'); document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(node); });
  return { host, render: (n) => act(async () => { root.render(n); }) };
}

describe('the existing player after the prospect changes', () => {
  it('a new prospect gets their own video, a fresh player and no error left from the previous one', async () => {
    const a = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://cdn.test/sunshine.mp4" /></PageContext.Provider>;
    const b = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://cdn.test/dune.mp4" /></PageContext.Provider>;
    const m = await mount(a);
    expect(m.host.querySelector('video').getAttribute('src')).toBe('https://cdn.test/sunshine.mp4');
    // the first prospect's video fails to load: a clear message with a link to the video
    await act(async () => { m.host.querySelector('video').dispatchEvent(new Event('error')); });
    const err = m.host.querySelector('[data-video-error]');
    expect(err.textContent).toContain('could not be played');
    expect(err.querySelector('a').getAttribute('href')).toBe('https://cdn.test/sunshine.mp4');
    await m.render(b);   // a different prospect: nothing of the first one stays
    expect(m.host.querySelector('video').getAttribute('src')).toBe('https://cdn.test/dune.mp4');
    expect(m.host.querySelector('[data-video-error]')).toBeNull();
    expect(m.host.innerHTML).not.toContain('sunshine');
  });
  it('an embed for one prospect is replaced by another prospect\'s embed, never kept', async () => {
    const yt = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo={`https://www.youtube.com/watch?v=${YT}`} /></PageContext.Provider>;
    const vm = <PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://vimeo.com/123456789" /></PageContext.Provider>;
    const m = await mount(yt);
    expect(m.host.querySelector('[data-embed="youtube"]')).not.toBeNull();
    await m.render(vm);
    expect(m.host.querySelector('[data-embed="youtube"]')).toBeNull();
    expect(m.host.querySelector('[data-embed="vimeo"]')).not.toBeNull();
    await m.render(<PageContext.Provider value={ctx({ video_url: '' })}><VideoPlayer slotVideo="https://cdn.test/dune.mp4" /></PageContext.Provider>);
    expect(m.host.querySelector('[data-embed]')).toBeNull();
    expect(m.host.querySelector('video').getAttribute('src')).toBe('https://cdn.test/dune.mp4');
  });
});

// ---------------------------------------------------------------------------------------------- server: per-prospect video and offers
import { fakeDb } from './helpers/fakeLandingDb.js';
import { getContactVariant, resolvePublicContact } from '../server/contactVariant.js';
import { setContactVariant } from '../server/contactVariantAdmin.js';

describe('server: each prospect link resolves only its own video and live offer', () => {
  const PID = 'Page12345A';
  const row = (id, extra) => ({ id, page_id: PID, clerk_user_id: 'user_a', fields: { firstname: 'X' }, ...extra });
  it('two prospects, two videos, no leakage between them; an ended offer is not sent; a profile-unapproved video is not sent', async () => {
    const cfg = { businessProfile: { assets: [{ url: 'https://cdn.test/unapproved.mp4', approved: false, rights: 'owned' }] } };
    const db = fakeDb({ tables: {
      landing_pages: [{ id: PID, clerk_user_id: 'user_a', published: true, title: 'T', video_url: 'https://cdn.test/generic.mp4', poster_url: null, duration: null, source: {}, config: cfg, go_live_at: null, expires_at: null }],
      landing_page_contacts: [row('contactAAA1', { fields: { firstname: 'Sarah' } }), row('contactBBB1', { fields: { firstname: 'Omar' } }), row('contactCCC1', { fields: { firstname: 'Cy' } })] } });
    await setContactVariant(db, 'user_a', PID, 'contactAAA1', { headline: 'Hey Sarah', video: `https://youtu.be/${YT}`, offer: { name: 'Free whitening', endsAt: new Date(Date.now() - 1000).toISOString() } });
    await setContactVariant(db, 'user_a', PID, 'contactBBB1', { headline: 'Hey Omar', video: 'https://cdn.test/omar.mp4', offer: { name: 'Free cold brew', endsAt: new Date(Date.now() + 864e5).toISOString() } });
    await setContactVariant(db, 'user_a', PID, 'contactCCC1', { headline: 'Hey Cy', video: 'https://cdn.test/unapproved.mp4' });
    const a = await getContactVariant(db, PID, 'contactAAA1'); const b = await getContactVariant(db, PID, 'contactBBB1'); const c = await getContactVariant(db, PID, 'contactCCC1');
    expect(a.video).toBe(`https://www.youtube.com/watch?v=${YT}`); expect(a.offer).toBeUndefined();
    expect(b.video).toBe('https://cdn.test/omar.mp4'); expect(b.offer.name).toBe('Free cold brew');
    expect(JSON.stringify(a)).not.toContain('omar'); expect(JSON.stringify(b)).not.toContain('youtube');
    expect(c.video).toBeUndefined(); expect(c.headline).toBe('Hey Cy');
    const r = await resolvePublicContact(db, PID, 'contactBBB1');
    expect(JSON.stringify(r)).not.toMatch(/Sarah|youtube|unapproved/);
  });
});

// ---------------------------------------------------------------------------------------------- Task 06: buttons, links, booking
import { buildCta, CTA_KIND_LIST } from '../enhance/ctaKinds.js';
import { safeUrl, ctaHref } from '../templates.js';
import { resolveAfterSubmit } from '../afterSubmit.js';

describe('Task 06 button kinds and destination checks', () => {
  it('all eight kinds build a button with the owner\'s label (or the kind\'s name) and a validated destination', () => {
    expect(CTA_KIND_LIST.map((k) => k.label)).toEqual(['Book a call', 'Request a consultation', 'Get a quote', 'Contact us', 'Visit website', 'View offer', 'Call business', 'Send email']);
    expect(buildCta('book', { destination: 'https://calendly.com/acme/30min' })).toMatchObject({ ok: true, label: 'Book a call', url: 'https://calendly.com/acme/30min', external: true });
    expect(buildCta('book', { label: 'Pick a time', destination: 'https://cal.com/acme/intro' }).label).toBe('Pick a time');
    expect(buildCta('book', { destination: 'https://calendar.google.com/calendar/appointments/schedules/abc' }).ok).toBe(true);
    expect(buildCta('book', { destination: 'https://booking.acme.example/appointments' }).ok).toBe(true);   // any other https booking page
    expect(buildCta('consult', { destination: '#lead' })).toMatchObject({ ok: true, url: '#lead', external: false });
    expect(buildCta('quote', { destination: 'https://acme.example/quote' }).ok).toBe(true);
    expect(buildCta('contact', { destination: 'https://acme.example/contact' }).ok).toBe(true);
    expect(buildCta('website', { destination: 'https://acme.example' }).ok).toBe(true);
    expect(buildCta('offer', { destination: 'https://acme.example/offer' }).ok).toBe(true);
    expect(buildCta('call', { destination: '(555) 010-0100' })).toMatchObject({ ok: true, url: 'tel:5550100100' });
    expect(buildCta('call', { destination: '+44 20 7946 0958' }).url).toBe('tel:+442079460958');
    expect(buildCta('email', { destination: 'hello@acme.example' })).toMatchObject({ ok: true, url: 'mailto:hello@acme.example' });
  });
  it('unsafe or unusable destinations are refused with a sentence, never rendered', () => {
    for (const [k, d] of [['book', 'javascript:alert(1)'], ['book', 'data:text/html,x'], ['book', 'http://calendly.com/x'], ['book', 'https://u:p@calendly.com/x'], ['website', 'javascript:alert(1)'], ['website', 'https://u:p@acme.example'], ['website', 'tel:123456'], ['offer', 'vbscript:x'],
      ['call', 'javascript:1'], ['call', 'abc'], ['email', 'not-an-email'], ['email', 'a@b'], ['email', 'x@y.com<script>'], ['quote', ''], ['nope', 'https://a.test']]) {
      const r = buildCta(k, { destination: d }); expect(r.ok, `${k} ${d}`).toBe(false); expect(r.error.length).toBeGreaterThan(5);
    }
  });
  it('the page\'s own link checks reject credentials, scripts and data links (booking embed link, redirect, buttons)', () => {
    expect(safeUrl('https://user:pw@acme.example/x')).toBe('');
    expect(safeUrl('javascript:alert(1)')).toBe(''); expect(safeUrl('data:text/html,hi')).toBe('');
    expect(safeUrl('mailto:a@b.co')).toBe('mailto:a@b.co'); expect(safeUrl('tel:+15550100')).toBe('tel:+15550100');
    expect(ctaHref('calendar', 'https://u:p@calendly.com/x')).toBe(''); expect(ctaHref('calendar', 'http://calendly.com/x')).toBe('');
    expect(ctaHref('calendar', 'https://booking.acme.example/x')).toBe('https://booking.acme.example/x');
  });
  it('thank-you: message by default, a booking button only for a real https booking link, a redirect only to an http(s) link the owner saved', () => {
    expect(resolveAfterSubmit({}).action).toBe('message');
    expect(resolveAfterSubmit({ afterSubmitAction: 'calendar', afterSubmitUrl: 'https://calendly.com/a/b' })).toMatchObject({ action: 'button', calendar: true });
    expect(resolveAfterSubmit({ afterSubmitAction: 'calendar', afterSubmitUrl: 'javascript:x' }).action).toBe('message');
    expect(resolveAfterSubmit({ afterSubmitAction: 'redirect', afterSubmitUrl: 'https://acme.example/thanks' }).action).toBe('redirect');
    for (const u of ['javascript:alert(1)', 'data:text/html,x', '//evil.test', 'mailto:a@b.co', 'https://u:p@evil.test/x']) expect(resolveAfterSubmit({ afterSubmitAction: 'redirect', afterSubmitUrl: u }).action, u).toBe('message');
  });
});

describe('a prospect\'s own thumbnail', () => {
  it('beats the contact\'s general picture token as the cover before play, only when it is that prospect\'s saved thumbnail', async () => {
    const t = (page, tokens) => <PageContext.Provider value={ctx(page, { tokens })}><VideoPlayer slotImage="https://img.test/thumb.png" slotVideo="https://cdn.test/a.mp4" /></PageContext.Provider>;
    const own = await mount(t({ video_url: '', variantPoster: 'https://img.test/thumb.png' }, { image: 'https://img.test/token.png' }));
    expect(own.host.querySelector('video').getAttribute('poster')).toBe('https://img.test/thumb.png');
    const plain = await mount(t({ video_url: '' }, { image: 'https://img.test/token.png' }));
    expect(plain.host.querySelector('video').getAttribute('poster')).toBe('https://img.test/token.png');
  });
});
