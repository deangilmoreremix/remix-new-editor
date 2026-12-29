/* global document, fetch */
// Tasks 05/06 workflows A-E, each as one test made of named steps (test.step) so every step prints pass/fail. Real Chromium against the STAND-INS in
// support/backend.js (in-memory database, fake Clerk, no discovery, every external host answered locally). NOT production verification: no real
// Supabase RLS, hosted storage, YouTube, Calendly or Netlify edge runtime. The edge function (netlify/edge-functions/page-meta.js) is run in Node
// here against the stand-in page data with a stub of the `Netlify` global; Deno and the Netlify runtime itself are not available in this environment.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules, SUPABASE_URL, ANON_KEY } from './support/backend.js';
import { cardOf, canvas, fieldWith } from './support/flow.js';
import { OWNER, OWNER_BOOK, YT, seedBusinessPage, saveProfileOwner, prepareCampaign, openPublic, text, decodePicture, pixelDiff, byCompany } from './support/workflows.js';

test.describe.configure({ mode: 'serial', retries: 1 });   // the first run on a cold Vite server compiles the studio lazily and can miss the picker's 20 s wait
test.setTimeout(900_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'workflowP01';
const GONE = /not found|no longer|unavailable|doesn.t exist/i;
const discovery = [];
const step = (name, fn) => test.step(name, fn);

/** Run the real edge function (Node) against the stand-in database. */
async function runEdge(id, search = '') {
  const mod = await import('../../netlify/edge-functions/page-meta.js');
  const realFetch = globalThis.fetch;
  globalThis.Netlify = { env: { get: (k) => ({ VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: ANON_KEY })[k] } };
  globalThis.fetch = async (u, init = {}) => {
    if (!String(u).startsWith(SUPABASE_URL)) return realFetch(u, init);
    const r = backend.rest('GET', String(u), Object.fromEntries(new globalThis.Headers(init.headers).entries()), null);
    return new globalThis.Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers });
  };
  try {
    const next = async () => new globalThis.Response('<html><head><title>App</title></head><body><div id="root"></div></body></html>', { headers: { 'content-type': 'text/html' } });
    const res = await mod.default(new globalThis.Request(`https://smartvid.app/p/${id}${search}`), { next });
    return { html: await res.text(), headers: res.headers };
  } finally { globalThis.fetch = realFetch; delete globalThis.Netlify; }
}

test('WF-A saved profile -> personalised page -> video + thumbnail -> products, services, offers -> save -> reopen', async ({ browser }) => {
  seedBusinessPage(backend, { id: PAGE });
  const ctx = await saveProfileOwner(browser, backend, discovery);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  let r;
  await step('A1 the saved businesses become personal pages; each gets a video and its own made thumbnail', async () => {
    r = await prepareCampaign(p, backend, PAGE, { videos: { sun: 'https://media.test/sunshine.mp4', dune: `https://youtu.be/${YT}` } });
    expect(r.madeSun).toMatch(/^https:\/\/fake-supabase\.test\/storage\/v1\/object\/public\/uploads\//);
    expect(r.madeSun).not.toBe(r.madeDune);
  });
  await step('A2 the saved record holds the prospect\'s own video, thumbnail, offer, product price and service, nothing of the other business', async () => {
    const sun = byCompany(backend, PAGE)['Sunshine Dental'].fields.variant; const dune = byCompany(backend, PAGE)['Dune Cafe'].fields.variant;
    expect(sun).toMatchObject({ video: 'https://media.test/sunshine.mp4', poster: r.madeSun });
    expect(dune).toMatchObject({ video: `https://www.youtube.com/watch?v=${YT}`, poster: r.madeDune });
    expect(sun.offer.by).toBe('Sunshine Dental'); expect(sun.products[0].price).toBe('$12');
    expect(sun.services.map((s) => s.name)).toContain('Teeth whitening');
    expect(JSON.stringify(sun)).not.toMatch(/Dune|DUNE/); expect(JSON.stringify(dune)).not.toMatch(/Sunshine|SUNSHINE/);
  });
  await step('A3 the public page of each prospect shows their own video, thumbnail, offer, product and services; the sender\'s own text stays', async () => {
    const v = await openPublic(browser, backend, `/p/${PAGE}?c=${r.sun}`);
    await expect(v.locator('.pk-page h1').first()).toContainText('Sunshine Dental', { timeout: 60_000 });
    await v.waitForTimeout(600);
    const t = await text(v); const html = await v.content();
    expect(t).toContain('Offer from Sunshine Dental'); expect(t).toContain('SUNSHINE-OFFER'); expect(t).toContain('GENERIC-SENDER-OFFER'); expect(t).toContain('$12');
    expect(html).toContain('sunshine.mp4'); expect(html).toContain(r.madeSun);
    expect(html).not.toMatch(/DUNE-OFFER|Dune Cafe|page-poster\.png/); expect(html).not.toMatch(/\{\{|\}\}/);
    expect(v.errs).toEqual([]); await v.ctx.close();
  });
  await step('A4 save and reopen: after a full reload the editor\'s "Show this prospect\'s own page" still equals the saved prospect page', async () => {
    await p.reload();
    const modal = await openMyPages(p);
    await cardOf(modal, 'Video for').getByRole('button', { name: 'Edit' }).click();
    await modal.getByRole('button', { name: 'Design', exact: true }).click();
    await expect.poll(() => !!canvas(p), { timeout: 30_000 }).toBe(true);
    await modal.locator('select[data-preview-as]').selectOption(r.sun);
    const toggle = modal.locator('[data-prospect-view-toggle] input');
    await expect(toggle).toBeEnabled({ timeout: 30_000 });
    await toggle.check();
    const view = modal.locator('[data-prospect-preview]');
    await expect(view.locator('video').first()).toBeVisible({ timeout: 30_000 });
    expect(await view.locator('video').first().getAttribute('src')).toBe('https://media.test/sunshine.mp4');
    expect(await view.locator('video').first().getAttribute('poster')).toBe(r.madeSun);
    await expect(view).toContainText('Offer from Sunshine Dental');
    await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
    expect(byCompany(backend, PAGE)['Dune Cafe'].fields.variant.poster).toBe(r.madeDune);   // still stored after the reload
    expect(p.errs).toEqual([]); expect(discovery).toEqual([]);
  });
  await ctx.close();
});

test('WF-B publish -> public route -> the right prospect\'s video plays -> 1280px and 390px; share tags carry no prospect data', async ({ browser }) => {
  seedBusinessPage(backend, { id: PAGE, published: false });
  const ctx = await saveProfileOwner(browser, backend, discovery);
  const p = await ctx.newPage(); p.on('dialog', (d) => d.accept());
  let r; let row;
  await step('B1 a draft is not public', async () => {
    const v = await openPublic(browser, backend, `/p/${PAGE}`);
    await expect(v.locator('body')).toContainText(GONE, { timeout: 30_000 }); await v.ctx.close();
  });
  await step('B2 prepare both prospects, then publish from the studio', async () => {
    r = await prepareCampaign(p, backend, PAGE, { videos: { sun: 'https://media.test/sunshine.mp4', dune: 'https://media.test/dune.mp4' } });
    row = backend.tables.landing_pages.find((x) => x.id === PAGE);
    await r.modal.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect.poll(() => row.published, { timeout: 30_000 }).toBe(true);
  });
  await step('B3 the public route plays the right prospect\'s own video (the other prospect\'s never loads)', async () => {
    const v = await openPublic(browser, backend, `/p/${PAGE}?c=${r.dune}`);
    await expect(v.locator('.pk-page h1').first()).toContainText('Dune Cafe', { timeout: 60_000 });
    const vid = v.locator('.pk-page video').first();
    await expect(vid).toHaveAttribute('src', /dune\.mp4/);
    await vid.evaluate(async (el) => { el.muted = true; await el.play(); });
    await expect.poll(() => vid.evaluate((el) => el.currentTime), { timeout: 20_000 }).toBeGreaterThan(0.05);
    expect(v.requested.join(' ')).not.toMatch(/sunshine/); expect(await v.content()).not.toMatch(/Sunshine|sunshine\.mp4/);
    expect(v.errs).toEqual([]); await v.ctx.close();
  });
  await step('B4 the same public route at 1280px and at 390px: no sideways scroll, the video and buttons fit', async () => {
    for (const [label, opts] of [['1280px', { width: 1280 }], ['390px', { mobile: true }]]) {
      const v = await openPublic(browser, backend, `/p/${PAGE}?c=${r.sun}`, opts);
      await expect(v.locator('.pk-page h1').first()).toContainText('Sunshine Dental', { timeout: 60_000 });
      const m = await v.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vw: Math.round(document.querySelector('.pk-page video').getBoundingClientRect().width) }));
      expect(m.sw, `${label} sideways scroll`).toBeLessThanOrEqual(m.cw + 1); expect(m.vw).toBeLessThanOrEqual(m.cw); expect(m.vw).toBeGreaterThan(200);
      await v.screenshot({ path: `docs/video-pages/browser-results/tp32-public-${label}.png` });
      await v.ctx.close();
    }
  });
  await step('B5 the page-meta edge function (run in Node on the stand-in data): share tags are generic, a ?c= response is private and never stored', async () => {
    const plain = await runEdge(PAGE);
    const personal = await runEdge(PAGE, `?c=${r.sun}`);
    for (const o of [plain, personal]) {
      expect(o.html).toContain('<meta property="og:title" content="Video for you">');   // {{company|you}} resolved to its own fallback, never a prospect's name
      expect(o.html).toContain('<meta property="og:image" content="https://img.test/page-poster.png">');   // the page's generic poster, not a prospect's thumbnail
      expect(o.html).not.toMatch(/Sunshine|Dune|Sarah|Omar|sunshine\.mp4|dune\.mp4|\{\{|fake-supabase\.test\/storage/);
      expect(o.html).not.toContain(r.sun); expect(o.html).not.toContain(r.dune);
    }
    expect(personal.headers.get('cache-control')).toBe('private, no-store');
    expect(personal.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(plain.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    expect(plain.html).toContain(`href="https://smartvid.app/p/${PAGE}"`);
  });
  await ctx.close();
});

const bookingSeed = () => {
  const a = seedPage(backend, { id: 'acmePage01', owner: OWNER, title: 'Acme video page', published: true });
  const ed = a.config.editor;
  ed.root.props = { ...ed.root.props, afterSubmitAction: 'calendar', afterSubmitUrl: OWNER_BOOK, afterSubmitButtonText: 'Book your call' };
  ed.content.find((c) => c.type === 'Hero').props.showForm = 'yes';
  seedPage(backend, { id: 'otherPage1', owner: 'user_B', title: 'Other video page', published: true });
  backend.tables.landing_page_contacts.push({ id: 'annContact1', page_id: 'acmePage01', clerk_user_id: OWNER, fields: { firstname: 'Ann', company: 'Ann Co' }, created_at: new Date().toISOString() });
  return a;
};
async function sendForm(v, { name, email, company }) {
  const form = v.locator('.pk-page form').first(); await form.scrollIntoViewIfNeeded();
  await form.locator('input[type=text]:near(:text("Name")), input[placeholder*="Name" i]').first().fill(name);
  await form.locator('input[type=email]').first().fill(email);
  const co = form.locator('input[placeholder*="Company" i]').first(); if (await co.count()) await co.fill(company);
  await form.locator('button[type=submit], button:not([type])').last().click();
}

test('WF-C lead form -> saved for the right owner -> confirmation -> the booking destination opens', async ({ browser }) => {
  bookingSeed();
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await step('C1 a visitor on a personal link fills the form; the lead is stored once for THIS page and ITS owner', async () => {
    await v.goto(`${BASE}/p/acmePage01?c=annContact1`);
    await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
    await sendForm(v, { name: 'Pat Visitor', email: 'pat@visitco.test', company: 'Visitco' });
    await expect.poll(() => backend.tables.video_leads.length, { timeout: 20_000 }).toBe(1);
    expect(backend.tables.video_leads[0]).toMatchObject({ project_id: 'acmePage01', clerk_user_id: OWNER, kind: 'lead-form' });
    expect(backend.tables.video_leads[0].source).toMatchObject({ contactId: 'annContact1' });
    expect(JSON.stringify(backend.tables.video_leads[0].data)).toContain('pat@visitco.test');
  });
  await step('C2 the visitor sees the confirmation and the owner\'s booking button', async () => {
    await expect(v.locator('.pk-page')).toContainText(/Thanks|Check your inbox/i, { timeout: 15_000 });
    const book = v.locator('a[data-lead-magnet="calendar"]');
    await expect(book).toHaveText('Book your call'); await expect(book).toHaveAttribute('href', OWNER_BOOK);
  });
  await step('C3 the booking destination opens in a new tab', async () => {
    const seen = []; visitor.on('request', (q) => seen.push(q.url()));
    const [popup] = await Promise.all([visitor.waitForEvent('page', { timeout: 15_000 }), v.locator('a[data-lead-magnet="calendar"]').click()]);
    await expect.poll(() => seen.some((u) => u.startsWith(OWNER_BOOK)), { timeout: 15_000 }).toBe(true);   // the owner's booking address is what opens (the stand-in refuses the real host, so the new tab shows an error page)
    await popup.close();
  });
  await step('C4 a lead on the other owner\'s page goes to the other owner, and the first owner sees only their own', async () => {
    await v.goto(`${BASE}/p/otherPage1`);
    await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
    await sendForm(v, { name: 'Pat Visitor', email: 'pat@visitco.test', company: 'Visitco' });
    await expect.poll(() => backend.tables.video_leads.length, { timeout: 20_000 }).toBe(2);
    expect(backend.tables.video_leads.map((l) => [l.project_id, l.clerk_user_id]).sort()).toEqual([['acmePage01', OWNER], ['otherPage1', 'user_B']]);
    const ctx = await ownerContext(browser, backend, OWNER);
    const op = await ctx.newPage(); const modal = await openMyPages(op);
    await cardOf(modal, 'Acme video page').getByRole('button', { name: 'Edit' }).click();
    await modal.getByRole('button', { name: 'Leads', exact: true }).click();
    await expect(modal).toContainText('pat@visitco.test', { timeout: 15_000 });
    await expect(modal).not.toContainText('Other video page');
    await ctx.close();
  });
  await visitor.close();
});

test('WF-D update a published page -> the change appears -> unpublish -> the public route is gone', async ({ browser }) => {
  const row = seedPage(backend, { id: 'updatePg01', owner: OWNER, title: 'Update me', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const p = await ctx.newPage(); p.on('dialog', (d) => d.accept());
  const NEW = 'UPDATED-HEADLINE-32';
  const v = await openPublic(browser, backend, '/p/updatePg01');
  let modal; let original;
  await step('D1 the published page is public with its first headline', async () => {
    await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
    original = (await v.locator('.pk-page h1').first().innerText()).trim();
    expect(original).not.toContain(NEW);
  });
  await step('D2 the owner edits the headline in the editor and saves', async () => {
    modal = await openMyPages(p);
    await cardOf(modal, 'Update me').getByRole('button', { name: 'Edit' }).click();
    await expect.poll(() => !!canvas(p), { timeout: 30_000 }).toBe(true);
    await canvas(p).locator('h1').first().click();
    await p.waitForTimeout(1000);
    const field = await fieldWith(p, /smarter way/i, '[data-my-video-pages]');
    if (!field) { const vals = await p.locator('[data-my-video-pages] textarea, [data-my-video-pages] input').evaluateAll((els) => els.map((e) => `${e.offsetParent ? 'V' : 'h'}:${e.value}`.slice(0, 60))); throw new Error(`no headline field; original=${original}; fields=${JSON.stringify(vals)}`); }
    await field.fill(NEW);
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => JSON.stringify(row.config.editor), { timeout: 30_000 }).toContain(NEW);
    expect(row.published).toBe(true);
  });
  await step('D3 the public page now shows the change', async () => {
    await v.reload();
    await expect(v.locator('.pk-page h1').first()).toContainText(NEW, { timeout: 30_000 });
  });
  await step('D4 unpublish: the public route says the page is gone and takes no leads; the owner keeps the page', async () => {
    await modal.getByRole('button', { name: 'Unpublish' }).click();
    await expect.poll(() => row.published, { timeout: 30_000 }).toBe(false);
    await v.reload();
    await expect(v.locator('body')).toContainText(GONE, { timeout: 30_000 });
    await expect(v.locator('body')).not.toContainText(NEW);
    const r = await v.evaluate(async () => { const x = await fetch('https://fake-supabase.test/functions/v1/lead-capture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pageId: 'updatePg01', data: { 'YOUR NAME': 'Late', 'YOUR EMAIL': 'late@x.test' } }) }); return x.status; });
    expect(r).toBe(404);
    expect(row.clerk_user_id).toBe(OWNER); expect(JSON.stringify(row.config.editor)).toContain(NEW);
    expect(v.errs).toEqual([]);
  });
  await v.ctx.close(); await ctx.close();
});

test('WF-E two prospects stay isolated: video, thumbnail picture (decoded, own name drawn), logo, business info and leads', async ({ browser }) => {
  seedBusinessPage(backend, { id: PAGE, published: false });
  const ctx = await saveProfileOwner(browser, backend, discovery);
  const p = await ctx.newPage(); p.on('dialog', (d) => d.accept());
  let r; let sun; let dune;
  await step('E1 prepare both prospects (own file video, made thumbnail) and publish', async () => {
    r = await prepareCampaign(p, backend, PAGE, { videos: { sun: 'https://media.test/sunshine.mp4', dune: 'https://media.test/dune.mp4' } });
    await r.modal.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect.poll(() => backend.tables.landing_pages.find((x) => x.id === PAGE).published, { timeout: 30_000 }).toBe(true);
  });
  await step('E2 each public page has only its own video, logo, name, offer and product; nothing of the other', async () => {
    sun = await openPublic(browser, backend, `/p/${PAGE}?c=${r.sun}`); dune = await openPublic(browser, backend, `/p/${PAGE}?c=${r.dune}`);
    for (const [v, mine, other, id] of [[sun, 'Sunshine', 'Dune', 'sunshine'], [dune, 'Dune', 'Sunshine', 'dune']]) {
      await expect(v.locator('.pk-page h1').first()).toContainText(`${mine}`, { timeout: 60_000 });
      await v.waitForTimeout(600);
      const html = await v.content(); const t = await text(v);
      expect(html).toContain(`${id}.mp4`); expect(t).toContain(`${id.toUpperCase()}-OFFER`);
      expect(html).not.toMatch(new RegExp(`${other}|${other.toUpperCase()}|${other.toLowerCase()}[.-](mp4|logo|pic|prod)`));
      expect(html).toContain(`img.test/${id}-logo`);   // their own logo
      expect(t).toContain(`${mine}`);
    }
  });
  await step('E3 the made thumbnails decode as 1280x720 pictures, differ from each other, and each is drawn for its own prospect', async () => {
    const a = await decodePicture(sun, r.madeSun); const b = await decodePicture(dune, r.madeDune);
    expect([a.w, a.h]).toEqual([1280, 720]); expect([b.w, b.h]).toEqual([1280, 720]);
    expect(await sun.locator('.pk-page video').first().getAttribute('poster')).toBe(r.madeSun);
    expect(await dune.locator('.pk-page video').first().getAttribute('poster')).toBe(r.madeDune);
    const diff = pixelDiff(a, b);
    expect(diff, 'two prospects\' thumbnails must differ in pixels (their own business name is drawn)').toBeGreaterThan(0.002);
    // the same picture decoded twice is identical (so the difference above is the prospect, not noise)
    expect(pixelDiff(a, await decodePicture(sun, r.madeSun))).toBe(0);
    // and a thumbnail is not a blank colour: the sample holds more than one colour
    expect(new Set(a.px.filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(3);
  });
  await step('E4 each prospect\'s lead is stored with their own contact id and never shows in the other prospect\'s record', async () => {
    for (const [v, , email] of [[sun, r.sun, 'sarah@sunshine.test'], [dune, r.dune, 'omar@dune.test']]) {
      const form = v.locator('.pk-page form').first(); await form.scrollIntoViewIfNeeded();
      await form.locator('input[type=text]:near(:text("Name")), input[placeholder*="Name" i]').first().fill(email.split('@')[0]);
      await form.locator('input[type=email]').first().fill(email);
      const co = form.locator('input[placeholder*="Company" i]').first(); if (await co.count()) await co.fill('Co');
      const consent = form.locator('input[type=checkbox]').first(); if (await consent.count()) await consent.check();
      await form.locator('button[type=submit], button:not([type])').last().click();
      await expect.poll(() => backend.tables.video_leads.some((l) => JSON.stringify(l.data).includes(email)), { timeout: 20_000 }).toBe(true);
    }
    const leads = backend.tables.video_leads;
    expect(leads).toHaveLength(2);
    const bySun = leads.find((l) => JSON.stringify(l.data).includes('sarah@sunshine.test')); const byDune = leads.find((l) => JSON.stringify(l.data).includes('omar@dune.test'));
    expect(bySun.source.contactId).toBe(r.sun); expect(byDune.source.contactId).toBe(r.dune);
    expect(JSON.stringify(bySun)).not.toContain('omar@dune.test'); expect(JSON.stringify(byDune)).not.toContain('sarah@sunshine.test');
    expect([bySun.clerk_user_id, byDune.clerk_user_id]).toEqual([OWNER, OWNER]); expect(bySun.project_id).toBe(PAGE);
    expect(sun.errs).toEqual([]); expect(dune.errs).toEqual([]);
  });
  await sun.ctx.close(); await dune.ctx.close(); await ctx.close();
});
