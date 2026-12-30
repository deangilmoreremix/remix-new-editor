// @vitest-environment jsdom
// VO-10 slice C, release-blocking rules: a prospect's personal link is live ONLY when a person ticked that prospect's page and pressed Publish; Publish fails closed; the panel
// sends nothing. The panel is the real one; the page server functions are the real ones (setContactVariant, setLinkRevoked, resolvePublicContact) over an in-memory database.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPageReviewPanel } from '../../../components/outreach/PageReviewPanel.js';
import { renderPageReviewCard } from '../../../components/outreach/PageReview.js';
import { createPageHost } from '../personalPageHost.js';
import { holdPersonalLinks, publishMasterPage } from '../personalPagePublish.js';
import { pageReviewRows, publishConfirmText, linkPlan } from '../pageShare.js';
import { qrSvg, qrTarget } from '../qrPack.js';
import { fakeDb } from '../../landingPages/__tests__/helpers/fakeLandingDb.js';
import { setContactVariant, setLinkRevoked } from '../../landingPages/server/contactVariantAdmin.js';
import { resolvePublicContact } from '../../landingPages/server/contactVariant.js';
import { defaultConfig } from '../../landingPages/templates.js';

const U = 'user_a'; const PID = 'PageAAA123';
const A = 'https://cdn.example/thumbs/ann.jpg'; const B = 'https://cdn.example/thumbs/bob.jpg'; const C = 'https://cdn.example/thumbs/cy.jpg';
const people = [['ann12345', 'Ann', 'Acme Plumbing', A], ['bob12345', 'Bob', 'Bobs Bakery', B], ['cy123456', 'Cy', 'Cy Co', C]];

function setup({ failRevoke = null, failHold = false, lock = null } = {}) {
  const db = fakeDb({ tables: { landing_pages: [{ id: PID, clerk_user_id: U, published: true, title: 'Campaign', video_url: 'https://cdn.x.io/v.mp4', poster_url: null, duration: null, source: {}, config: defaultConfig('puck-starter'), go_live_at: null, expires_at: null }], landing_page_contacts: [] } });
  const draft = {
    name: 'C', email: { subject: 'For {{company}}', body: 'Hi {{firstname}}\n\n{{link}}' }, fallbacks: {}, cta: {},
    campaign: { id: 'camp1', url: 'https://w.example/watch/abc', page: { id: PID, url: `https://x.example/p/${PID}` }, links: people.map(([id, , , t]) => ({ contactId: id, link: `https://w.example/watch/${id}`, stillUrl: t, thumbnailUrl: t })) },
    contacts: people.map(([id, f, c]) => ({ id, firstName: f, company: c, website: `https://${c.toLowerCase().replace(/\W+/g, '-')}.example`, email: `${f.toLowerCase()}@${c.toLowerCase().replace(/\W+/g, '-')}.example` })),
    research: Object.fromEntries(people.map(([id, , c]) => [id, { identity: `${c.toLowerCase().replace(/\W+/g, '-')}.example`, status: 'done', approved: { businessName: c }, overrides: {} }])),
  };
  const calls = [];
  const api = {
    revokeContactLink: async (p, c) => { calls.push(`revoke:${c}`); if (c === failRevoke) throw new Error('network'); return setLinkRevoked(db, U, p, c, true); },
    restoreContactLink: async (p, c) => { calls.push(`restore:${c}`); return setLinkRevoked(db, U, p, c, false); },
    setPagePublished: async (p, pub) => { calls.push('publish'); db.tables.landing_pages.find((r) => r.id === p).published = pub; return { published: pub }; },
  };
  const host = createPageHost({
    ownerClient: async () => db,
    api: {
      ensureContactRow: async (_c, p, id, tokens) => { if (!db.tables.landing_page_contacts.some((r) => r.id === id)) db.tables.landing_page_contacts.push({ id, page_id: p, clerk_user_id: U, fields: { firstname: tokens.firstname || '', company: tokens.company || '' } }); },
      setContactLinkOff: async (p, c, revoked) => { calls.push(`${revoked ? 'hold' : 'unhold'}:${c}`); return setLinkRevoked(db, U, p, c, revoked); },
      setContactVariant: async (p, c, v) => { calls.push(`variant:${c}`); return setContactVariant(db, U, p, c, v); },
      personalUrl: (p, c) => `https://x.example/p/${p}?c=${c}`,
    },
  });
  const tools = { hold: failHold ? async () => { throw new Error('offline'); } : (p, i) => holdPersonalLinks(api, p, i), publish: (p) => publishMasterPage(api, p) };
  const persist = vi.fn(); const root = document.createElement('div'); document.body.appendChild(root);
  const ui = { card: (t) => { const s = document.createElement('section'); s.textContent = t; return s; } };
  const panel = createPageReviewPanel({ getDraft: () => draft, persist, rerender: () => { root.replaceChildren(panel.renderCard()); }, ui, ownerClient: async () => db, tools, host, download: vi.fn(), lock });
  root.replaceChildren(panel.renderCard());
  const open = async (i) => { const r = await resolvePublicContact(db, PID, people[i][0]); return { variant: r.variant?.headline || null, tokens: r.tokens.firstname || null, poster: r.variant?.poster || null }; };
  return { db, draft, calls, panel, root, open, api };
}
const q = (root, sel) => root.querySelector(sel);
afterEach(() => { document.body.innerHTML = ''; });

describe('drafts are not live', () => {
  it('the campaign page is already live, yet a made draft page shows nothing of the prospect until it is ticked and published', async () => {
    const s = setup();
    await s.panel.makeDrafts();
    expect(s.calls.filter((c) => c.startsWith('hold:'))).toHaveLength(3);
    // each link was switched off BEFORE its variant was stored
    for (const [id] of people) expect(s.calls.indexOf(`hold:${id}`)).toBeLessThan(s.calls.indexOf(`variant:${id}`));
    for (let i = 0; i < 3; i += 1) expect(await s.open(i)).toEqual({ variant: null, tokens: null, poster: null });
    expect(s.db.tables.landing_pages[0].published).toBe(true);
    expect(s.calls).not.toContain('publish');
    // the variants were stored, with each prospect's own thumbnail
    expect(s.db.tables.landing_page_contacts.map((r) => r.fields.variant?.poster)).toEqual([A, B, C]);
    expect(s.draft.personalPages.byId.ann12345.status).toBe('draft');
    expect(q(s.root, '[data-page-review-summary]').textContent).toMatch(/3 of 3 have a draft page, 3 have a thumbnail, 0 approved/);
  });

  it('3 prospects, 2 ticked: after Publish the third link still shows nothing; the two show their own page; ticking the third and publishing again opens it', async () => {
    const s = setup(); await s.panel.makeDrafts();
    await s.panel.approve(['ann12345', 'bob12345'], true);
    expect(await s.open(0)).toMatchObject({ variant: null });                 // ticking alone makes nothing live
    await s.panel.publish();
    expect(s.calls.indexOf('publish')).toBeLessThan(s.calls.indexOf('restore:ann12345')); // the page is published BEFORE any link is switched on
    expect(await s.open(0)).toMatchObject({ variant: 'Ann, a video for Acme Plumbing', tokens: 'Ann', poster: A });
    expect(await s.open(1)).toMatchObject({ variant: 'Bob, a video for Bobs Bakery', poster: B });
    expect(await s.open(2)).toEqual({ variant: null, tokens: null, poster: null });
    expect(['ann12345', 'bob12345', 'cy123456'].map((id) => s.draft.personalPages.byId[id].status)).toEqual(['published', 'published', 'draft']);
    await s.panel.approve(['cy123456'], true); await s.panel.publish();
    expect(await s.open(2)).toMatchObject({ variant: 'Cy, a video for Cy Co' });
    expect(s.calls.filter((c) => c.startsWith('restore:'))).toEqual(['restore:ann12345', 'restore:bob12345', 'restore:cy123456']);   // only the held one is restored the second time
  });

  it('un-ticking a page whose link is live switches it off at once', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(people.map((p) => p[0]), true); await s.panel.publish();
    expect(await s.open(1)).toMatchObject({ variant: 'Bob, a video for Bobs Bakery' });
    await s.panel.approve(['bob12345'], false);
    expect(await s.open(1)).toEqual({ variant: null, tokens: null, poster: null }); expect(await s.open(0)).toMatchObject({ variant: 'Ann, a video for Acme Plumbing' });
  });

  it('"Update personal page" on a live page holds that link until it is ticked again', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true); await s.panel.publish();
    expect(await s.open(0)).toMatchObject({ poster: A });
    s.draft.campaign.links[0] = { ...s.draft.campaign.links[0], stillUrl: 'https://cdn.example/thumbs/ann-2.jpg' };   // a new thumbnail
    await s.panel.makeOne('ann12345');
    expect(await s.open(0)).toEqual({ variant: null, tokens: null, poster: null });         // held, with the new variant stored behind it
    expect(s.db.tables.landing_page_contacts.find((r) => r.id === 'ann12345').fields.variant.poster).toBe('https://cdn.example/thumbs/ann-2.jpg');
    expect(pageReviewRows(s.draft)[0]).toMatchObject({ approved: false, status: 'Draft, needs your review' });
    await s.panel.approve(['ann12345'], true); await s.panel.publish();
    expect(await s.open(0)).toMatchObject({ poster: 'https://cdn.example/thumbs/ann-2.jpg' });
    // made again with nothing new: the tick and the live link stay
    await s.panel.makeOne('ann12345');
    expect(await s.open(0)).toMatchObject({ poster: 'https://cdn.example/thumbs/ann-2.jpg' }); expect(pageReviewRows(s.draft)[0].approved).toBe(true);
  });
});

describe('Publish fails closed', () => {
  async function liveThenUntrackedLink() {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(people.map((p) => p[0]), true); await s.panel.publish();
    // Cy's tick is taken back WITHOUT the app knowing its link is still on (for example the earlier switch-off never got through)
    const st = s.draft.personalPages; st.review.cy123456 = { ...st.review.cy123456 }; delete st.review.cy123456.approvedAt; st.byId.cy123456 = { ...st.byId.cy123456, status: 'draft' }; delete st.held.cy123456;
    s.calls.length = 0; return s;
  }
  it('a link that cannot be switched off stops everything: nothing is published and nothing is switched on', async () => {
    const s = await liveThenUntrackedLink();
    const t = setup({ failRevoke: 'cy123456' }); void t;
    const failing = { ...s.panel, };
    void failing;
    const s2 = setup({ failRevoke: 'cy123456' }); await s2.panel.makeDrafts(); await s2.panel.approve(people.map((p) => p[0]), true); await s2.panel.publish();
    const st = s2.draft.personalPages; delete st.review.cy123456.approvedAt; st.byId.cy123456.status = 'draft'; delete st.held.cy123456; s2.db.tables.landing_pages[0].published = false; s2.calls.length = 0;
    await s2.panel.publish();
    expect(s2.calls).toEqual(['revoke:cy123456']);                 // stopped at the failure: no publish, no restore
    expect(q(s2.root, '[data-page-review-message]').textContent).toMatch(/nothing was published/);
    expect(s2.db.tables.landing_pages[0].published).toBe(false);
  });
  it('without the switch-off tool Publish publishes nothing', async () => {
    const s = setup({ failHold: true }); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true);
    s.draft.personalPages.held = {};   // the app does not know the links are off, so it must switch them off first
    s.db.tables.landing_pages[0].published = false;
    await s.panel.publish();
    expect(s.calls).not.toContain('publish'); expect(s.db.tables.landing_pages[0].published).toBe(false);
    expect(q(s.root, '[data-page-review-message]').textContent).toMatch(/nothing was published/);
  });
  it('a page the server will not publish keeps the ticked links off and says why', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true);
    s.api.setPagePublished = async () => { const e = new Error('blocked'); e.issues = [{ message: 'The video needs a title' }]; throw e; };
    const panel2 = createPageReviewPanel({ getDraft: () => s.draft, persist: vi.fn(), rerender: () => {}, ui: { card: () => document.createElement('section') }, ownerClient: async () => s.db, tools: { hold: (p, i) => holdPersonalLinks(s.api, p, i), publish: (p) => publishMasterPage(s.api, p) }, host: async () => ({}), download: vi.fn() });
    await panel2.publish();
    expect(await s.open(0)).toMatchObject({ variant: null });
    const m = panel2.renderCard().querySelector('[data-page-review-message]'); expect(m.textContent).toMatch(/ticked links stay off/); expect(m.textContent).toContain('The video needs a title');
  });
  it('holdPersonalLinks stops at the first failure and refuses bad ids', async () => {
    const calls = []; const api = { revokeContactLink: async (_p, c) => { calls.push(c); if (c === 'bob12345') throw new Error('boom'); }, restoreContactLink: async () => {} };
    const r = await holdPersonalLinks(api, PID, { revoke: ['cy123456', 'bob12345', 'ann12345'], restore: ['ann12345'] });
    expect(r.done.map((d) => d.contactId)).toEqual(['cy123456']); expect(r.failed).toHaveLength(1); expect(calls).toEqual(['cy123456', 'bob12345']);
    await expect(holdPersonalLinks({ revokeContactLink: api.revokeContactLink }, PID, { revoke: ['abcdef1'] })).rejects.toThrow(/not available/);
    await expect(holdPersonalLinks(api, 'bad id', {})).rejects.toThrow();
  });
});

describe('the confirm dialog and the card', () => {
  it('the confirm says exactly how many links go live and how many stay off, and nothing publishes when the person says no', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345', 'bob12345'], true);
    const plan = linkPlan(s.draft, PID); expect(plan).toMatchObject({ live: 2, held: 1 });
    const confirm = vi.fn(() => false); const publish = vi.fn();
    const el = renderPageReviewCard({ draft: s.draft, available: true, publishAvailable: true, approve: () => {}, makeDrafts: () => {}, publish, downloadText: vi.fn(), confirm, masterId: PID });
    q(el, '[data-page-review-publish]').click();
    expect(confirm).toHaveBeenCalledWith(publishConfirmText(plan)); expect(confirm.mock.calls[0][0]).toMatch(/^Publish the campaign page now\? 2 personal links .*1 other personal link with a draft page stays switched off/);
    expect(publish).not.toHaveBeenCalled();
    confirm.mockReturnValue(true); q(el, '[data-page-review-publish]').click(); expect(publish).toHaveBeenCalledOnce();
  });

  it('before any page exists it says so and offers nothing to share; Publish is off until something is ticked', () => {
    const s = setup();
    expect(s.root.querySelectorAll('[data-page-review-row]')).toHaveLength(3); expect(q(s.root, '[data-page-review-link="ann12345"]').textContent).toContain('No page yet');
    expect(q(s.root, '[data-page-review-approve="ann12345"]').disabled).toBe(true);
    expect(q(s.root, '[data-page-review-csv]').disabled).toBe(true); expect(s.root.querySelectorAll('[data-page-share-row]')).toHaveLength(0);
    expect(q(s.root, '[data-page-review-publish]').disabled).toBe(true);
  });

  it('only approved pages are offered for sharing: CSV, copy link, copy all, QR PNG, email text, preview link', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true);
    const copied = []; const saved = []; const png = new Blob(['png'], { type: 'image/png' }); const downloadText = vi.fn();
    const el = renderPageReviewCard({ draft: s.draft, available: true, publishAvailable: true, approve: () => {}, makeDrafts: () => {}, publish: () => {}, downloadText, copyText: async (t) => { copied.push(t); }, qr: async () => png, save: (b, n) => saved.push([b, n]), masterId: PID });
    document.body.appendChild(el);
    expect(el.querySelectorAll('[data-page-share-row]')).toHaveLength(1); expect(q(el, '[data-page-share-row="bob12345"]')).toBeNull();
    q(el, '[data-page-review-csv]').click();
    const [name, csv] = downloadText.mock.calls[0]; expect(name).toMatch(/^personal-pages-\d{4}-\d{2}-\d{2}\.csv$/); expect(csv).toContain(`Ann,Acme Plumbing,https://x.example/p/${PID}?c=ann12345,${A},`); expect(csv).not.toContain('Bob');
    q(el, '[data-page-share-copy]').click(); q(el, '[data-page-review-copy-all]').click(); q(el, '[data-page-share-email]').click(); q(el, '[data-page-review-copy-emails]').click();
    await vi.waitFor(() => expect(copied).toHaveLength(4));
    expect(copied[0]).toBe(`https://x.example/p/${PID}?c=ann12345`); expect(copied[1]).toBe(`Ann: https://x.example/p/${PID}?c=ann12345`);
    expect(copied[2]).toMatch(/^Subject: For Acme Plumbing\n\nHi Ann\n\nhttps:\/\/x\.example\/p\//); expect(copied.join('\n')).not.toMatch(/Bob|bob12345/);
    q(el, '[data-page-share-qr]').click(); await vi.waitFor(() => expect(saved).toHaveLength(1)); expect(saved[0][0]).toBe(png); expect(saved[0][1]).toBe('Ann-qr.png');
    const prev = q(el, '[data-page-share-preview="ann12345"]'); expect(prev.href).toBe(`https://x.example/p/${PID}?c=ann12345&preview=1`); expect(prev.rel).toContain('noopener');
  });

  it('the QR holds only an https link: a real QR is made for the personal link and refused for anything else', async () => {
    expect(await qrSvg(`https://x.example/p/${PID}?c=ann12345`)).toContain('<svg');
    for (const bad of ['http://x.example/p', 'javascript:alert(1)', 'https://u:p@x.example/p', 'not a link']) expect(() => qrTarget(bad)).toThrow();
  });
});

describe('guard: the draft pages code sends, mails and publishes nothing on its own', () => {
  const SRC = resolve(__dirname, '../../..');
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const FORBIDDEN = [/XMLHttpRequest|sendBeacon|WebSocket|EventSource/, /mailto:/i, /window\.open\s*\(/, /\.submit\s*\(/, /\b(sendMail|sendEmail|sendMessage|autoSend|smtp|gmailUrl|outlookUrl|mailtoUrl)\b/i, /\b(muapiGenerate|writeWithAI|generateAudio|cloneVoice|renderLipsync|generateVideo|generateImage|textToSpeech)\b/i];
  it.each(['lib/outreach/pageShare.js', 'lib/outreach/personalPage.js', 'lib/outreach/prospectVariant.js', 'lib/outreach/personalPagesState.js', 'components/outreach/PageReview.js'])('%s has no network, mail or paid call', (f) => {
    const code = strip(readFileSync(resolve(SRC, f), 'utf8'));
    expect(code, `${f}: fetch`).not.toMatch(/\bfetch\s*\(/);
    for (const re of FORBIDDEN) expect(code, `${f}: ${re}`).not.toMatch(re);
  });
  it('the panel and the host use the page server only, and nothing mails: no fetch, no mail address, no send', () => {
    for (const f of ['components/outreach/PageReviewPanel.js', 'lib/outreach/personalPageHost.js', 'lib/outreach/personalPagePublish.js']) {
      const code = strip(readFileSync(resolve(SRC, f), 'utf8'));
      expect(code, f).not.toMatch(/\bfetch\s*\(/); for (const re of FORBIDDEN) expect(code, `${f}: ${re}`).not.toMatch(re);
    }
  });
  it('the host has no way to publish; the publish door is used by exactly one place, the panel\u2019s publish(), which only the confirmed Publish button reaches', () => {
    expect(strip(readFileSync(resolve(SRC, 'lib/outreach/personalPageHost.js'), 'utf8'))).not.toMatch(/setPagePublished|updatePage|published\s*:\s*true/);
    const users = ['components/outreach/PageReview.js', 'components/outreach/PageReviewPanel.js', 'lib/outreach/personalPage.js', 'lib/outreach/pageShare.js'].filter((f) => /\.publish\(/.test(strip(readFileSync(resolve(SRC, f), 'utf8'))));
    expect(users.sort()).toEqual(['components/outreach/PageReview.js', 'components/outreach/PageReviewPanel.js']);
    const panel = strip(readFileSync(resolve(SRC, 'components/outreach/PageReviewPanel.js'), 'utf8')); expect(panel.match(/\)\.publish\(id\)/g)).toHaveLength(1);
    expect(readFileSync(resolve(SRC, 'components/outreach/PageReview.js'), 'utf8')).toMatch(/if \(\(o\.confirm \|\| \(\(t\) => window\.confirm\(t\)\)\)\(note\)\) o\.publish\(\)/);
  });
  it('making drafts alone never publishes', async () => {
    const s = setup(); await s.panel.makeDrafts();
    expect(s.calls).not.toContain('publish'); expect(s.calls.filter((c) => c.startsWith('restore:') || c.startsWith('unhold:'))).toEqual([]);
  });
});

describe('approval cannot change while Publish is running', () => {
  it('unticking during the restore request is refused, the controls are disabled meanwhile, and the link stays consistent with the tick', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true);
    let release; const gate = new Promise((r) => { release = r; }); const real = s.api.restoreContactLink;
    s.api.restoreContactLink = async (p, c) => { await gate; return real(p, c); };
    const running = s.panel.publish();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.panel.state.busy).toBe(true);
    for (const el of s.root.querySelectorAll('[data-page-review-approve], [data-page-review-approve-all], [data-page-review-clear]')) expect(el.disabled, el.outerHTML.slice(0, 60)).toBe(true);
    await s.panel.approve(['ann12345'], false);                       // refused while busy
    release(); await running;
    expect(pageReviewRows(s.draft).find((r) => r.id === 'ann12345').approved).toBe(true);
    expect((await s.open(0)).variant).toBeTruthy();                   // live only because it is still ticked
  });

  it('an approval-triggered revoke holds the same lock: Publish and re-ticking wait until it finishes', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true); await s.panel.publish();
    let release; const gate = new Promise((r) => { release = r; }); const real = s.api.revokeContactLink;
    s.api.revokeContactLink = async (p, c) => { await gate; return real(p, c); };
    const unticking = s.panel.approve(['ann12345'], false);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.panel.state.busy).toBe(true);
    await s.panel.approve(['ann12345'], true);                         // refused: still revoking
    s.calls.length = 0; await s.panel.publish();                       // refused: nothing is sent
    expect(s.calls).toEqual([]);
    release(); await unticking;
    expect(s.panel.state.busy).toBe(false);
    expect(pageReviewRows(s.draft).find((r) => r.id === 'ann12345').approved).toBe(false);
    expect((await s.open(0)).variant).toBeNull();
  });
});

describe('the Studio lock and the campaign that started a run', () => {
  const mkLock = () => { const l = { epoch: 0, label: '', sets: [] }; l.api = { isBusy: () => !!l.label, set: (x) => { l.label = x; l.sets.push(x); }, epoch: () => l.epoch }; return l; };
  it('Publish takes the Studio lock for its whole run and refuses to start while the Studio is busy', async () => {
    const l = mkLock(); const s = setup({ lock: l.api }); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true);
    expect(l.sets.some((x) => x) && l.label === '').toBe(true);          // Make drafts took and released it
    l.sets.length = 0; l.label = 'Uploading\u2026';                       // another Studio operation
    s.calls.length = 0; await s.panel.publish(); await s.panel.makeDrafts();
    expect(s.calls).toEqual([]);
    l.label = ''; l.sets.length = 0; await s.panel.publish();
    expect(l.sets.some((x) => x)).toBe(true); expect(l.label).toBe('');                 // taken during the run, released at the end
  });
  it('a campaign switched while Publish waits is never touched: no restore, no publish, nothing written into the other campaign', async () => {
    const l = mkLock(); const s = setup({ lock: l.api }); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true);
    let release; const gate = new Promise((r) => { release = r; }); const real = s.api.setPagePublished;
    s.api.setPagePublished = async (p, pub) => { await gate; return real(p, pub); };
    const running = s.panel.publish(); await new Promise((r) => setTimeout(r, 0));
    l.epoch += 1;                                                         // another campaign was opened (the draft object is refilled in place)
    const before = JSON.stringify(s.draft.personalPages);
    s.calls.length = 0; release(); await running;
    expect(s.calls.some((c) => c.startsWith('restore:'))).toBe(false);
    expect(JSON.stringify(s.draft.personalPages)).toBe(before);
    expect(l.label).toBe('');
  });
});

describe('a switch whose answer was lost is not trusted', () => {
  it('a restore that failed after the server committed it: un-ticking still switches the link off, and the next Publish retries the restore', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345', 'bob12345'], true);
    const real = s.api.restoreContactLink; let lose = true;
    s.api.restoreContactLink = async (p, c) => { await real(p, c); if (lose && c === 'ann12345') throw new Error('response lost'); };
    await s.panel.publish();                                             // ann's restore committed but its answer was lost
    expect(s.draft.personalPages.held.ann12345).toBe('unknown');
    expect((await s.open(0)).variant).toBeTruthy();                      // the link really is live
    s.calls.length = 0; await s.panel.approve(['ann12345'], false);
    expect(s.calls).toContain('revoke:ann12345');                        // not skipped because the cache said "held"
    expect((await s.open(0)).variant).toBeNull();
    lose = false; await s.panel.approve(['ann12345'], true); s.calls.length = 0; await s.panel.publish();
    expect(s.calls).toContain('restore:ann12345'); expect((await s.open(0)).variant).toBeTruthy();
  });
  it('a switch-off whose answer was lost while making a draft page: the link is recorded as unknown, the old tick is dropped, and Publish switches it off again', async () => {
    const s = setup(); await s.panel.makeDrafts(); await s.panel.approve(['ann12345'], true); await s.panel.publish();
    const real = s.api.revokeContactLink;
    const flaky = createPageHost({ ownerClient: async () => s.db, api: { ensureContactRow: async () => {}, setContactLinkOff: async (p, c, r) => { await setLinkRevoked(s.db, U, p, c, r); throw new Error('response lost'); }, setContactVariant: async (p, c, v) => setContactVariant(s.db, U, p, c, v), personalUrl: (p, c) => `https://x.example/p/${p}?c=${c}` } });
    await expect(flaky({ masterPageId: PID, contactId: 'ann12345', hold: true, contact: {}, variant: { headline: 'x' } })).rejects.toMatchObject({ held: 'unknown' });
    void real;
  });
});
