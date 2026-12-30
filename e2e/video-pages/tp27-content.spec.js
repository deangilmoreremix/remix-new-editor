/* global document */
// Task 05 (per-prospect video, thumbnails, content, save/reopen) in real Chromium against STAND-INS (support/backend.js: in-memory database,
// fake Clerk, no discovery worker, every external host answered locally or refused). NOT production verification: no real YouTube, Supabase RLS,
// Netlify edge function or hosted media. Prospect variants are written straight into the stand-in contacts table (the owner flow that writes them
// is covered by tp26).
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A'; const PAGE = 'videoPage01';
const YT = 'abcDEF12345';
const future = new Date(Date.now() + 7 * 864e5).toISOString(); const past = new Date(Date.now() - 864e5).toISOString();
const PEOPLE = {
  contactSUN1: { firstname: 'Sarah', company: 'Sunshine Dental', variant: { headline: 'Hey Sarah, SUNSHINE-HEAD', video: 'https://media.test/sunshine.mp4', offer: { name: 'SUNSHINE-EXPIRED-OFFER', endsAt: past }, services: [{ name: 'Teeth whitening', description: 'Brighter smiles' }] } },
  contactDUN1: { firstname: 'Omar', company: 'Dune Cafe', variant: { headline: 'Hey Omar, DUNE-HEAD', video: 'https://media.test/dune.mp4', offer: { name: 'DUNE-LIVE-OFFER', terms: 'Ends soon', endsAt: future } } },
  contactYTB1: { firstname: 'Yara', company: 'Yara Yoga', variant: { headline: 'Hey Yara, YARA-HEAD', video: `https://youtu.be/${YT}` } },
  contactUNA1: { firstname: 'Uma', company: 'Uma Bakery', variant: { headline: 'Hey Uma, UMA-HEAD', video: 'https://media.test/unapproved.mp4' } },
};

function seed() {
  const row = seedPage(backend, { id: PAGE, owner: OWNER, title: 'Video for {{company|you}}', published: true });
  const ed = row.config.editor;
  ed.content.find((c) => c.type === 'Hero').props.showForm = 'no';
  ed.content.push({ type: 'CtaBar', props: { id: 'cta-1', text: '', label: 'Book a call', url: '#lead', label2: '', url2: '', icon: 'calendar', icons: [] } });
  row.config.businessProfile = { assets: [{ url: 'https://media.test/unapproved.mp4', approved: false, rights: 'unknown' }, { url: 'https://media.test/sunshine.mp4', approved: true, rights: 'owned' }] };
  for (const [id, fields] of Object.entries(PEOPLE)) backend.tables.landing_page_contacts.push({ id, page_id: PAGE, clerk_user_id: OWNER, fields, created_at: new Date().toISOString() });
  return row;
}
async function open(browser, contact, { mobile = false } = {}) {
  const ctx = await visitorContext(browser, backend, { mobile });
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  await p.goto(`${BASE}/p/${PAGE}${contact ? `?c=${contact}` : ''}`);
  await expect(p.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
  p.ctx = ctx;
  return p;
}

test('TP27a each prospect gets their own video; the previous prospect never shows; play/pause/volume/controls work; ended and unapproved things are absent', async ({ browser }) => {
  seed();
  const a = await open(browser, 'contactSUN1');
  await expect(a.locator('.pk-page h1').first()).toContainText('SUNSHINE-HEAD');
  const va = a.locator('.pk-page video').first();
  await expect(va).toHaveAttribute('src', /sunshine\.mp4/);
  expect(await va.getAttribute('controls')).not.toBeNull();   // the browser's own play, pause, volume and fullscreen controls
  await va.evaluate(async (el) => { el.muted = true; await el.play(); });
  await expect.poll(() => va.evaluate((el) => el.currentTime), { timeout: 20_000 }).toBeGreaterThan(0.05);
  await va.evaluate((el) => { el.pause(); });
  expect(await va.evaluate((el) => el.paused)).toBe(true);
  await va.evaluate((el) => { el.muted = false; el.volume = 0.4; });
  expect(await va.evaluate((el) => Math.round(el.volume * 10))).toBe(4);
  expect(await va.evaluate((el) => document.fullscreenEnabled && typeof el.requestFullscreen === 'function')).toBe(true);
  const htmlA = await a.content();
  expect(htmlA).not.toContain('SUNSHINE-EXPIRED-OFFER');   // an ended offer's words are not in the page
  expect(htmlA).not.toMatch(/DUNE-|YARA-|UMA-HEAD|dune\.mp4|Dune Cafe/);
  // the same browser tab opens the next prospect's link: nothing of the first one is left
  await a.goto(`${BASE}/p/${PAGE}?c=contactDUN1`);
  await expect(a.locator('.pk-page h1').first()).toContainText('DUNE-HEAD', { timeout: 60_000 });
  await expect(a.locator('.pk-page video').first()).toHaveAttribute('src', /dune\.mp4/);
  const htmlB = await a.content();
  expect(htmlB).not.toMatch(/SUNSHINE|sunshine\.mp4|Sunshine Dental/);
  expect(htmlB).toContain('DUNE-LIVE-OFFER');
  expect(a.errs).toEqual([]);
  await a.ctx.close();

  // a video the business profile does not approve is dropped: that prospect sees the page's own video
  const u = await open(browser, 'contactUNA1');
  await expect(u.locator('.pk-page h1').first()).toContainText('UMA-HEAD');
  await expect(u.locator('.pk-page video').first()).not.toHaveAttribute('src', /unapproved/);
  expect(await u.content()).not.toContain('unapproved.mp4');
  await u.ctx.close();
});

test('TP27b a YouTube video shows a picture and play button, requests nothing until pressed, and a blocked player gives a clear message with a link to the video', async ({ browser }) => {
  seed();
  const p = await open(browser, 'contactYTB1');
  const requests = []; p.on('request', (r) => requests.push(r.url()));
  const embed = p.locator('[data-embed="youtube"]');
  await expect(embed).toBeVisible({ timeout: 30_000 });
  await expect(embed).toHaveAttribute('data-embed-state', 'facade');
  await expect(p.locator('.pk-page video')).toHaveCount(0);
  expect(requests.filter((u) => /youtube|ytimg/.test(u))).toEqual([]);   // nothing from the provider before the visitor asks
  await p.screenshot({ path: 'docs/video-pages/browser-results/tp27-youtube-facade.png' });
  await embed.locator('button.pk-embed-facade').click();
  const err = p.locator('[data-embed-error]');
  await expect(err).toBeVisible({ timeout: 30_000 });   // the stand-in refuses the provider's player script, like a blocked or slow one
  await expect(err).toContainText("can't be played here");
  await expect(err.getByRole('link', { name: /Watch it on YouTube/ })).toHaveAttribute('href', `https://www.youtube.com/watch?v=${YT}`);
  await p.ctx.close();
});

test('TP27c 390px phone: the personal page, its video and buttons fit without sideways scrolling', async ({ browser }) => {
  seed();
  for (const id of ['contactSUN1', 'contactYTB1']) {
    const p = await open(browser, id, { mobile: true });
    const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vids: [...document.querySelectorAll('.pk-page video, .pk-page .pk-embed')].map((e) => Math.round(e.getBoundingClientRect().width)) }));
    expect(m.sw, `${id} sideways scroll`).toBeLessThanOrEqual(m.cw + 1);
    expect(m.vids.length).toBeGreaterThan(0);
    for (const w of m.vids) expect(w).toBeLessThanOrEqual(m.cw);
    await p.screenshot({ path: `docs/video-pages/browser-results/tp27-mobile-${id}.png` });
    await p.ctx.close();
  }
});

test('TP27d save, close and reopen: unsaved edits ask before leaving, Save stores the owner\'s page, reopening shows it', async ({ browser }) => {
  const row = seed();
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); return dialogs.length === 1 ? d.dismiss() : d.accept(); });
  let modal = await openMyPages(page);
  await cardOf(modal, 'Video for').getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  await modal.getByLabel('Page title').fill('Video for {{company|you}} (spring)');
  await modal.getByRole('button', { name: '← All pages' }).click();
  expect(dialogs[0]).toContain('Discard unsaved changes?');
  await expect(modal.getByLabel('Page title')).toBeVisible();   // dismissed: still editing
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.title, { timeout: 30_000 }).toContain('(spring)');
  expect(row.clerk_user_id).toBe(OWNER); expect(row.published).toBe(true);
  await modal.getByRole('button', { name: '← All pages' }).click();
  await expect(modal.getByLabel('Page title')).toHaveCount(0);
  expect(dialogs).toHaveLength(1);   // saved: leaving asks nothing
  await expect(cardOf(modal, '(spring)')).toBeVisible();
  await cardOf(modal, '(spring)').getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toHaveValue('Video for {{company|you}} (spring)');
  await ctx.close();
});
