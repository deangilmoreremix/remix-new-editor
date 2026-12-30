// @vitest-environment jsdom
// Task 04: personalised messaging for one prospect (VP-015/016/045/046/047/048/053). Pure checks; the browser proof is e2e/video-pages/tp26-personalise.spec.js.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { fillTokens, safeUrl } from '../templates.js';
import { personalCopy, applyVariantToPuck, sanitizeVariant } from '../enhance/variants.js';
import { prepareVariants, profilesByBusinessKey } from '../enhance/campaign.js';
import { sweepNode, watchTokens } from '../tokenSweep.js';
import { buildProspectPreview, publicTokensOf } from '../prospectPreview.js';
import { resolvePublicContact } from '../server/contactVariant.js';
import { handle } from '../../../../netlify/functions/landing-pages-server.js';
import edge, { previewFacts } from '../../../../netlify/edge-functions/page-meta.js';

const HERO = { type: 'Hero', props: { id: 'Hero-1', headline: 'Welcome', subhead: 'Old', buttons: [{ label: 'Book a call', url: 'https://cal.com/sender/30min' }] } };
const puck = () => ({ root: { props: { accent: '#111111', background: '#ffffff' } }, content: [{ type: 'NavBar', props: { id: 'Nav-1', logo: '', ctaLabel: 'Talk' } }, JSON.parse(JSON.stringify(HERO)), { type: 'Video', props: { id: 'Video-1', slotVideo: 'https://cdn.test/own.mp4' } }] });

describe('headline, description and button words', () => {
  it('writes the sentence from first name, business, service and sender, with no token left', () => {
    const c = personalCopy({ firstname: 'Sarah', company: 'Sunshine Dental', industry: 'Dentist', service: 'Teeth whitening', sender: 'Bright Studio', cta: true });
    expect(c.headline).toBe('Hey Sarah, we created this video specifically for Sunshine Dental.');
    expect(c.subhead).toBe('Here is how Bright Studio can help Sunshine Dental with Teeth whitening.');
    expect(c.ctaLabel).toBe('Book a call about Sunshine Dental');
  });
  it('has safe fallbacks for every missing fact', () => {
    expect(personalCopy({ company: 'Sunshine Dental' }).headline).toBe('We created this video specifically for Sunshine Dental.');
    expect(personalCopy({ firstname: 'Sarah' }).headline).toBe('Hey Sarah, we created this video specifically for you.');
    expect(personalCopy({}).headline).toBe('We created this video specifically for you.');
    expect(personalCopy({ company: 'Sunshine Dental', industry: 'Dentist' }).subhead).toBe('Here is how we can help Sunshine Dental as a dentist business.');
    for (const c of [personalCopy({}), personalCopy({ firstname: '{{x}}', company: '[[Evil]]<b>', sender: '{{sender}}' })]) expect(JSON.stringify(c)).not.toMatch(/\{\{|\}\}|\[\[|<b>/);
  });
  it('a prospect with no business name or no first name still gets a safe headline (never empty, never a {{ }} token)', () => {
    const rows = prepareVariants([
      { id: 'n1', fields: { firstname: 'Sarah' } },
      { id: 'n2', fields: { company: 'Sunshine Dental' } },
      { id: 'n3', fields: {} },
      { id: 'n4', fields: { firstname: '{{firstname}}', company: '{{company}}' } },
    ], {}, { buttonText: true });
    expect(rows.slice(0, 3).map((r) => r.variant.headline)).toEqual([
      'Hey Sarah, we created this video specifically for you.',
      'We created this video specifically for Sunshine Dental.',
      'We created this video specifically for you.',
    ]);
    for (const r of rows) { expect(r.variant.headline).toBeTruthy(); expect(JSON.stringify(r.variant)).not.toMatch(/\{\{|\}\}/); }
    expect(rows[2].variant.ctaLabel).toBe('Book a call');
  });
  it('prepareVariants uses the approved service and the sender name, and never a service that is not approved', () => {
    const cust = { business: { name: 'Sunshine Dental' }, tokens: { company: 'Sunshine Dental' }, profile: { services: [{ name: 'Whitening' }] }, brand: {}, image: 'https://img.test/p.png' };
    const profiles = profilesByBusinessKey([cust]);
    const [row] = prepareVariants([{ id: 'c1', fields: { firstname: 'Sarah', company: 'Sunshine Dental' } }], profiles, { sender: 'Bright Studio', buttonText: true });
    expect(row.variant.headline).toBe('Hey Sarah, we created this video specifically for Sunshine Dental.');
    expect(row.variant.subhead).toContain('Bright Studio');
    expect(row.variant.subhead).toContain('Whitening');
    expect(row.variant.ctaLabel).toBe('Book a call about Sunshine Dental');
    const none = prepareVariants([{ id: 'c1', fields: { firstname: 'Sarah', company: 'Sunshine Dental' } }], profilesByBusinessKey([{ ...cust, profile: null }]), { sender: 'Bright Studio' })[0];
    expect(JSON.stringify(none.variant)).not.toMatch(/Whitening/);
    expect(none.variant.ctaLabel).toBeUndefined();
  });
});

describe('prospect values are plain words', () => {
  it('never lets braces, accent marks, control or bidi-override characters through, and keeps RTL, emoji and quotes', () => {
    const out = fillTokens('Hi {{firstname|there}} at {{company|your team}}', { firstname: '{{secret}}Sar\u202eah', company: 'مطعم الشمس 🌞 "Q" [[x]]' });
    expect(out).not.toMatch(/\{\{|\}\}|\[\[|\]\]|\u202e/);
    expect(out).toContain('مطعم الشمس 🌞 "Q"');
    expect(fillTokens('{{firstname|there}}', { firstname: '{{}}' })).toBe('there');
    expect(fillTokens('{{unknown}} x {{a|{b}}', {})).not.toMatch(/\{\{unknown/);
  });
});

describe('links', () => {
  it('safeUrl uses the URL parser: javascript:, data:, vbscript:, broken and control-character links are dropped', () => {
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>', 'vbscript:x', 'https://', 'http://', 'https://exa mple.com', 'https://a.com/\u0001', ' java\nscript:alert(1)']) expect(safeUrl(bad), bad).toBe('');
    for (const ok of ['https://cal.com/a/30min', 'http://example.com', 'mailto:a@b.co', 'tel:+15551234567']) expect(safeUrl(ok), ok).toBe(ok);
  });
  it('a variant button text changes the words only; the sender\'s link is never rewritten, and the video is kept', () => {
    const base = puck();
    const { data, applied } = applyVariantToPuck(base, { ctaLabel: 'Book a call about Sunshine Dental', headline: 'Hey Sarah' });
    const hero = data.content.find((c) => c.type === 'Hero');
    expect(applied).toContain('button text');
    expect(hero.props.buttons[0].label).toBe('Book a call about Sunshine Dental');
    expect(hero.props.buttons[0].url).toBe('https://cal.com/sender/30min');
    expect(data.content.find((c) => c.type === 'Video').props.slotVideo).toBe('https://cdn.test/own.mp4');
    expect(base.content[1].props.headline).toBe('Welcome');   // the saved page (manual edits) is untouched: a copy is written
    const withPurchase = applyVariantToPuck(base, { bookingUrl: 'https://evil.test/x', ctaLabel: 'Go' }).data.content[1].props.buttons[0].url;
    expect(withPurchase).toBe('https://cal.com/sender/30min');   // not a calendar host on the variant: ignored
    expect(sanitizeVariant({ bookingUrl: 'javascript:alert(1)', purchaseUrl: 'data:x' }).bookingUrl).toBeUndefined();
  });
});

describe('no raw token is ever left on the page', () => {
  it('sweeps text, alt, aria-label, title and placeholder, and keeps watching', async () => {
    const root = document.createElement('div');
    root.innerHTML = '<h1>Hi {{firstname|there}}</h1><img alt="Logo of {{company|your team}} {{x}}" src="https://i.test/a.png"><button aria-label="Book {{company}}">Go {{nope}}</button><input placeholder="{{firstname|Name}}"><textarea>{{keep}}</textarea>';
    const stop = watchTokens(root, { firstname: 'Sarah', company: 'Sunshine Dental' });
    expect(root.innerHTML.replace(/<textarea>.*<\/textarea>/, '')).not.toMatch(/\{\{/);
    expect(root.querySelector('h1').textContent).toBe('Hi Sarah');
    expect(root.querySelector('img').alt).toBe('Logo of Sunshine Dental');
    expect(root.querySelector('textarea').value).toBe('{{keep}}');   // what a person typed is theirs
    root.appendChild(Object.assign(document.createElement('p'), { textContent: 'Later {{company}} {{zzz}}' }));
    await Promise.resolve(); await new Promise((r) => setTimeout(r, 0));
    expect(root.lastChild.textContent.trim()).toBe('Later Sunshine Dental');
    stop();
    expect(sweepNode(null)).toBe(0);
  });
});

describe('prospect preview and public rendering', () => {
  const page = { id: 'P1', title: 'Video for {{company|you}}', config: { editor: puck(), sender: { name: 'Bright Studio' }, businessProfile: { assets: [{ url: 'https://img.test/private.png', approved: false, rights: 'unreviewed' }], secret: 'PRIVATE-DISCOVERY' } } };
  const fields = { firstname: 'Sarah', company: 'Sunshine Dental', email: 'sarah@sunshine.test', notes: 'SECRET-NOTE', variant: { headline: 'Hey Sarah, we created this video specifically for Sunshine Dental.', logo: 'https://img.test/private.png', heroImage: 'https://img.test/ok.png', ctaLabel: 'Book a call about Sunshine Dental' } };
  it('shows the prospect\'s own words, name and picture; drops an unapproved picture; never carries email, notes or the private profile', () => {
    const r = buildProspectPreview(page, fields);
    const blob = JSON.stringify(r);
    expect(r.title).toBe('Video for Sunshine Dental');
    expect(r.data.content.find((c) => c.type === 'Hero').props.headline).toContain('Sunshine Dental');
    expect(r.data.content.find((c) => c.type === 'Hero').props.slotImage).toBe('https://img.test/ok.png');
    expect(blob).not.toMatch(/private\.png|sarah@sunshine|SECRET-NOTE|PRIVATE-DISCOVERY/);
    expect(publicTokensOf(fields)).toEqual({ firstname: 'Sarah', company: 'Sunshine Dental' });
  });
  it('a second prospect\'s preview carries nothing of the first', () => {
    const b = buildProspectPreview(page, { firstname: 'Omar', company: 'Dune Cafe' });
    expect(JSON.stringify(b)).not.toMatch(/Sarah|Sunshine/);
    expect(b.title).toBe('Video for Dune Cafe');
    const none = buildProspectPreview(page, {});
    expect(none.title).toBe('Video for you');
    expect(buildProspectPreview({ ...page, config: {} }, fields).data).toBeNull();
  });
});

describe('server and edge: nothing of prospect A in prospect B\'s output', () => {
  const PID = 'Page12345A'; const A = 'contactAAA1'; const B = 'contactBBB1';
  const mk = () => fakeDb({ tables: { landing_pages: [{ id: PID, clerk_user_id: 'u', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, config: { businessProfile: { assets: [{ url: 'https://img.test/hidden.png', approved: false }] } } }],
    landing_page_contacts: [
      { id: A, page_id: PID, clerk_user_id: 'u', fields: { firstname: 'Sarah', company: 'Sunshine Dental', email: 'a@a.test', variant: { headline: 'For Sunshine Dental', logo: 'https://img.test/hidden.png', ctaLabel: 'Book A' } } },
      { id: B, page_id: PID, clerk_user_id: 'u', fields: { firstname: 'Omar', company: 'Dune Cafe', email: 'b@b.test' } }] } });
  it('B gets only B (no variant), A gets A without the unapproved logo; the answer is never cached', async () => {
    const db = mk();
    const b = await resolvePublicContact(db, PID, B);
    expect(JSON.stringify(b)).not.toMatch(/Sarah|Sunshine|a@a|Book A|For Sunshine/);
    expect(b.variant).toBeNull();
    const a = await resolvePublicContact(db, PID, A);
    expect(JSON.stringify(a)).not.toMatch(/Omar|Dune|b@b|hidden\.png|a@a\.test/);
    const res = await handle({ action: 'contact', pageId: PID, contactId: B }, { db });
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(JSON.parse(res.body).variant).toBeNull();
  });
});

describe('link preview head (edge function)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const row = { id: 'Page12345A', title: 'Hi {{firstname|there}}, a video for {{company}}', poster_url: 'https://img.test/poster.png', config: { subhead: 'Made for {{company|your team}} [[x]]', publish: { visibility: 'public' } } };
  async function run(search) {
    vi.stubGlobal('Netlify', { env: { get: (k) => (k === 'VITE_SUPABASE_URL' ? 'https://s.test' : k === 'VITE_SUPABASE_ANON_KEY' ? 'k' : '') } });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [row] })));
    const next = async () => new Response('<html><head><title>x</title></head><body></body></html>', { headers: { 'content-type': 'text/html' } });
    return edge(new Request(`https://smartvid.app/p/Page12345A${search}`), { next });
  }
  it('has no token in the title, description or social tags, for a public and a personal link', async () => {
    for (const s of ['', '?c=contactAAA1', '?firstname=Sarah&company=Sunshine']) {
      const res = await run(s); const html = await res.text();
      expect(html, s).not.toMatch(/\{\{|\}\}|\[\[|\]\]/);
      expect(html, s).not.toMatch(/Sarah|Sunshine/);   // generic copy only: no prospect value is ever written into a shared head
    }
  });
  it('a personal link is private and never stored by a shared cache; a plain link keeps its short cache', async () => {
    expect((await run('?c=contactAAA1')).headers.get('cache-control')).toBe('private, no-store');
    expect((await run('?firstname=Sarah')).headers.get('cache-control')).toBe('private, no-store');
    expect((await run('')).headers.get('cache-control')).toContain('s-maxage=60');
    expect(previewFacts(row, { personal: true }).noindex).toBe(true);
  });
});

describe('page link preview replaces the site defaults', () => {
  it('leaves exactly one set of preview tags, the page\'s own', async () => {
    const head = '<title>x</title><meta name="description" content="site"><meta property="og:title" content="Site"><meta property="og:image" content="https://smartvid.app/default.webp"><meta property="og:image:width" content="1200"><meta name="twitter:image" content="https://smartvid.app/default.webp"><link rel="canonical" href="https://smartvid.app/"><meta property="og:site_name" content="SmartVid">';
    const next = async () => new Response(`<html><head>${head}</head><body></body></html>`, { headers: { 'content-type': 'text/html' } });
    vi.stubGlobal('Netlify', { env: { get: (k) => (k === 'VITE_SUPABASE_URL' ? 'https://s.test' : k === 'VITE_SUPABASE_ANON_KEY' ? 'k' : '') } });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => [{ id: 'Page12345A', title: 'Hello', poster_url: 'https://cdn.example.com/p.png', config: { publish: { visibility: 'public' } }, slug: null }] })));
    try {
      const html = await (await edge(new Request('https://smartvid.app/p/Page12345A'), { next })).text();
      expect((html.match(/property="og:image"/g) || []).length).toBe(1);
      expect(html).toContain('https://cdn.example.com/p.png');
      expect(html).not.toContain('default.webp');
      expect((html.match(/rel="canonical"/g) || []).length).toBe(1);
      expect(html).not.toContain('og:image:width');
      expect(html).toContain('og:site_name');
    } finally { vi.unstubAllGlobals(); }
  });
});
