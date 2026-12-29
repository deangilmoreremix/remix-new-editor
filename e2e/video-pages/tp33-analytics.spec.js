/* global window, sessionStorage, fetch */
// Task 07 analytics port: WORKFLOW C (watching) and WORKFLOW D (clicks and leads) on the REAL public page -> what the stand-in database STORED ->
// what the owner's Analytics tab SHOWS. Checks: play, 25/50/75/finish credited only for playback that walked over them; a seek credits nothing;
// a reload and a resend count once; the signed-in owner looking at their own live page is not a visitor; a button click, a booking click and a
// lead are separate things; a refused lead is never counted.
// Stand-ins only (e2e/video-pages/support/backend.js): in-memory Supabase, signed-out/fake Clerk, a generated clip. NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'analytics33';
const BUTTONS = [{ label: 'Learn more', url: 'https://example.com/learn', style: 'primary' }, { label: 'Book a call', url: 'https://calendly.com/me/30min', style: 'secondary' }];

function seed() {
  const row = seedPage(backend, { id: PAGE, owner: 'user_A', title: 'Analytics page', published: true });
  row.config.editor.content.find((c) => c.type === 'Hero').props.buttons = BUTTONS;
}
const rowsOf = (sid) => backend.tables.landing_page_interactions.filter((r) => r.page_id === PAGE && (!sid || r.session_id === sid));
const kindCount = (sid, kind) => rowsOf(sid).filter((r) => r.kind === kind).length;

async function open(ctx, qs = '') {
  await ctx.route(/^https:\/\/(calendly\.com|example\.com)\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${BASE}/p/${PAGE}${qs}`);
  await expect(p.locator('.pk-page video').first()).toBeAttached({ timeout: 90_000 });
  await p.waitForTimeout(1500);
  return { p, errs };
}
const video = (p) => p.locator('.pk-page video').first();
const playToEnd = async (p) => {
  await p.evaluate(() => { const v = document.querySelector('.pk-page video'); v.muted = true; return v.play(); });
  await p.waitForFunction(() => { const v = document.querySelector('.pk-page video'); return v.ended; }, null, { timeout: 30_000 });
  await p.waitForTimeout(800);   // the finish event is sent before anything else happens on the page
};
const playUntilFraction = async (p, f) => {
  await p.evaluate(() => { const v = document.querySelector('.pk-page video'); v.muted = true; return v.play(); });
  await p.waitForFunction((fr) => { const v = document.querySelector('.pk-page video'); return v.currentTime >= v.duration * fr; }, f, { timeout: 30_000 });
  await video(p).evaluate((v) => v.pause());
};
const click = async (p, label) => {
  const btn = p.locator('a.pk-btn', { hasText: label }).first();
  await btn.evaluate((a) => { a.addEventListener('click', (e) => e.preventDefault(), { once: true }); a.click(); });
  await p.waitForTimeout(200);
};
const sendForm = async (p, email, name = 'Vee Visitor') => {
  const f = p.locator('.pk-page form').first(); await f.scrollIntoViewIfNeeded();
  const e = f.locator('input[type=email]').first(); await e.fill(email);
  const n = f.locator('input[type=text]').first(); if (await n.count()) await n.fill(name);
  await e.press('Enter');
};
const finish = async (p, ctx) => {
  await p.waitForTimeout(500);
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await p.waitForTimeout(1500);
  const sid = await p.evaluate((id) => sessionStorage.getItem(`vp-s-${id}`), PAGE);
  await ctx.close();
  return sid;
};
async function dashboard(browser) {
  const owner = await ownerContext(browser, backend, 'user_A');
  const op = await owner.newPage();
  const modal = await openMyPages(op);
  await cardOf(modal, 'Analytics page').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(modal.getByText('Unique visitors', { exact: true })).toBeVisible({ timeout: 20_000 });
  const card = async (label) => (await modal.locator('div.rounded-xl', { has: op.locator(`div:text-is("${label}")`) }).first().locator('div').nth(1).innerText()).trim();
  const table = async (name) => modal.locator('table', { has: op.locator('caption', { hasText: name }) }).first().innerText();
  return { owner, op, modal, card, table };
}

test('Workflow C: watching is counted from playback; seek, reload, resend and the owner are not', async ({ browser }) => {
  seed();
  const sids = {};
  // 1. a visitor who watches it all
  { const ctx = await visitorContext(browser, backend); const { p, errs } = await open(ctx); await playToEnd(p); sids.full = await finish(p, ctx); expect(errs).toEqual([]); }
  // 2. a visitor who plays a moment, then drags to near the end and lets it finish: nothing between was watched
  { const ctx = await visitorContext(browser, backend); const { p } = await open(ctx);
    await p.evaluate(() => { const v = document.querySelector('.pk-page video'); v.muted = true; return v.play(); });
    await p.waitForFunction(() => document.querySelector('.pk-page video').currentTime > 0.15, null, { timeout: 20_000 });
    await video(p).evaluate((v) => { v.currentTime = Math.max(0, v.duration - 0.4); });
    await p.waitForFunction(() => { const v = document.querySelector('.pk-page video'); return v.ended; }, null, { timeout: 20_000 });
    sids.seek = await finish(p, ctx); }
  // 3. a visitor who watches past half, reloads the page, and watches on to the end
  { const ctx = await visitorContext(browser, backend); const { p } = await open(ctx);
    await playUntilFraction(p, 0.55);
    await p.waitForTimeout(600);
    await p.reload(); await expect(video(p)).toBeAttached({ timeout: 90_000 }); await p.waitForTimeout(1500);
    await playToEnd(p);
    sids.reload = await finish(p, ctx); }
  // 4. the signed-in owner looking at their own LIVE page, playing it to the end: not a visitor
  const before = { rows: backend.tables.landing_page_interactions.length, coarse: backend.tables.page_events.length, views: backend.tables.landing_pages.find((x) => x.id === PAGE).view_count };
  { const ctx = await ownerContext(browser, backend, 'user_A'); const { p, errs } = await open(ctx); await playToEnd(p); const sid = await finish(p, ctx); expect(sid, 'the owner gets no visit id').toBeNull(); expect(errs).toEqual([]); }
  expect(backend.tables.landing_page_interactions.length, 'owner: no stored events').toBe(before.rows);
  expect(backend.tables.page_events.length, 'owner: no coarse totals').toBe(before.coarse);
  expect(backend.tables.landing_pages.find((x) => x.id === PAGE).view_count, 'owner: view count unchanged').toBe(before.views);

  // ---- what was STORED
  for (const k of ['view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete']) expect(kindCount(sids.full, k), `full watcher: ${k} once`).toBe(1);
  expect(kindCount(sids.seek, 'view')).toBe(1); expect(kindCount(sids.seek, 'play'), 'the seeker did press play').toBe(1);
  for (const k of ['progress_25', 'progress_50', 'progress_75', 'complete']) expect(kindCount(sids.seek, k), `a seek credits no ${k}`).toBe(0);
  expect(kindCount(sids.reload, 'view'), 'the reload is a second page view in the same visit').toBe(2);
  for (const k of ['play', 'progress_25', 'progress_50', 'progress_75', 'complete']) expect(kindCount(sids.reload, k), `reload: ${k} once`).toBe(1);
  expect(new Set(rowsOf().map((r) => r.session_id)).size, 'three visits, the owner is not one of them').toBe(3);
  // coarse totals (landing_page_events) follow the same rules
  const coarse = (k) => backend.tables.page_events.filter((e) => e.page_id === PAGE && e.kind === k).length;
  expect(coarse('play'), 'coarse plays: one per visit that played').toBe(3); expect(coarse('complete')).toBe(2);

  // ---- the dashboard equals the stored events
  const d = await dashboard(browser);
  expect(await d.card('Views')).toBe('4');
  expect(await d.card('Unique visitors')).toBe('3');
  expect(await d.card('Plays')).toBe('3');
  expect(await d.card('Completed')).toBe('2');
  expect(await d.card('Completion rate'), '2 of 3 plays').toBe('66.7%');
  const ms = await d.table('Video milestones');
  expect(ms).toMatch(/25%\s+2/); expect(ms).toMatch(/50%\s+2/); expect(ms).toMatch(/75%\s+2/); expect(ms).toMatch(/Finished \(100%\)\s+2/);
  expect(await d.table('Video by player')).toMatch(/Video file\s+3 plays/);
  await d.op.screenshot({ path: 'docs/video-pages/browser-results/tp33-analytics-watching.png' });

  // ---- a resend of the same events is stored once
  const post = (body) => d.op.evaluate(async (b) => { const r = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return r.status; }, body);
  const dup = { action: 'events', pageId: PAGE, session: 'dupSession33', events: [{ kind: 'view', eventId: 'dupEvent3301' }, { kind: 'play', eventId: 'dupEvent3302' }] };
  expect(await post(dup)).toBe(200); expect(await post(dup)).toBe(200);
  expect(rowsOf('dupSession33'), 'a resend is stored once').toHaveLength(2);
  await d.owner.close();
});

test('Workflow D: a button click, a booking click and a lead are different things; a refused lead is not counted', async ({ browser }) => {
  seed();
  const sids = {};
  // 1. clicks a button and the booking link, sends no form
  { const ctx = await visitorContext(browser, backend); const { p } = await open(ctx); await click(p, 'Learn more'); await click(p, 'Book a call'); sids.clicks = await finish(p, ctx); }
  // 2. watches to the end, clicks the button, sends a valid lead
  { const ctx = await visitorContext(browser, backend); const { p } = await open(ctx); await playToEnd(p); await click(p, 'Learn more');
    await sendForm(p, 'vee@example.org');
    await expect(p.locator('.pk-page')).toContainText(/Thanks|Check your inbox/i, { timeout: 15_000 });
    sids.lead = await finish(p, ctx); }
  // 3. tries to send an address the server refuses
  { const ctx = await visitorContext(browser, backend); const { p } = await open(ctx);
    await sendForm(p, 'visitor@nowhere');
    await expect(p.locator('.pk-page .pk-status[role=status]').filter({ hasText: /\S/ }).first()).toContainText('Please enter a valid email address.', { timeout: 15_000 });
    sids.refused = await finish(p, ctx); }

  // ---- what was STORED
  expect(backend.tables.video_leads.filter((l) => l.project_id === PAGE), 'one lead stored by the server').toHaveLength(1);
  expect(kindCount(sids.lead, 'lead'), 'the server wrote the lead event for the visit that sent it').toBe(1);
  expect(kindCount(sids.refused, 'lead') + kindCount(sids.clicks, 'lead'), 'no lead event for the refused or the clicking visit').toBe(0);
  const coarse = (k) => backend.tables.page_events.filter((e) => e.page_id === PAGE && e.kind === k).length;
  expect(coarse('lead'), 'the coarse lead total counts the stored lead only').toBe(1);
  expect(rowsOf().filter((r) => r.kind === 'cta_click').length, 'two button clicks').toBe(2);
  expect(rowsOf().filter((r) => r.kind === 'booking_click').length, 'one booking click, its own kind').toBe(1);
  expect(kindCount(sids.clicks, 'booking_click')).toBe(1);

  // ---- the dashboard equals them
  const d = await dashboard(browser);
  expect(await d.card('Unique visitors')).toBe('3');
  expect(await d.card('Button clicks')).toBe('2');
  expect(await d.card('Leads')).toBe('1');
  expect(await d.card('Lead conversion rate'), '1 lead in 3 visits').toBe('33.3%');
  const clicks = await d.table('Clicks by kind');
  expect(clicks).toMatch(/Button clicks\s+2/); expect(clicks).toMatch(/Booking link clicks\s+1/);
  const fun = await d.table('Visit funnel');
  expect(fun).toMatch(/Viewed the page\s+3/); expect(fun).toMatch(/Clicked a button or booking link\s+1/); expect(fun).toMatch(/Submitted the form\s+1/);
  await d.op.screenshot({ path: 'docs/video-pages/browser-results/tp33-analytics-clicks-leads.png' });
  await d.owner.close();
});

test('Workflow C2: a muted autoplayed video is not a play until the visitor interacts with it', async ({ browser }) => {
  seed();
  backend.tables.landing_pages.find((x) => x.id === PAGE).config.editor.content.find((c) => c.type === 'Hero').props.viewerAutoplay = 'yes';
  const ctx = await visitorContext(browser, backend); const { p } = await open(ctx);
  // the video starts by itself and runs; nothing about it is stored (the page view is)
  await p.waitForFunction(() => { const v = document.querySelector('.pk-page video'); return v && !v.paused && v.currentTime > 0.3; }, null, { timeout: 30_000 });
  await p.waitForTimeout(800);
  const kinds = () => rowsOf().map((r) => r.kind);
  expect(kinds().filter((k) => k !== 'view'), 'autoplay alone records nothing').toEqual([]);
  expect(backend.tables.page_events.filter((e) => e.page_id === PAGE && e.kind === 'play'), 'no coarse play either').toHaveLength(0);
  // the visitor's first press on the player is the play
  await video(p).click({ position: { x: 20, y: 20 }, force: true });
  await p.waitForTimeout(1200);
  expect(kinds().filter((k) => k === 'play'), 'one play after the visitor touched the player').toHaveLength(1);
  await video(p).click({ position: { x: 20, y: 20 }, force: true });
  await p.waitForTimeout(800);
  expect(kinds().filter((k) => k === 'play'), 'still one play per visit').toHaveLength(1);
  await ctx.close();
});
