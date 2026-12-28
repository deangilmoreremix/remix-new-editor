/* global fetch, window, sessionStorage, Navigator */
// Task 08 (Video Page analytics): controlled visitors on the REAL public page -> what the stand-in database STORED -> what the owner's
// Analytics tab SHOWS must equal it. Also: a forged "lead" is refused, repeated event ids are stored once, Do Not Track collects
// nothing, booking and purchase clicks are kept apart from button clicks, and the owner read refuses anyone who is not the owner.
// Stand-ins only (e2e/video-pages/support/backend.js). NOT production verification: no real Postgres, Clerk, RLS or deployed function.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'analytics01'; const CONTACT = 'miaContact1';
const BUTTONS = [{ label: 'Learn more', url: 'https://example.com/learn', style: 'primary' }, { label: 'Book a call', url: 'https://calendly.com/me/30min', style: 'secondary' }, { label: 'Buy now', url: 'https://buy.stripe.com/test_t08', style: 'secondary' }];

function seed() {
  const row = seedPage(backend, { id: PAGE, owner: 'user_A', title: 'Analytics page', published: true });
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  hero.props.buttons = BUTTONS;
  backend.tables.landing_page_contacts.push({ id: CONTACT, page_id: PAGE, clerk_user_id: 'user_A', created_at: new Date().toISOString(), external: null, fields: { firstname: 'Mia', company: 'Brightline' } });
}

async function visitor(browser, { qs = '', dnt = false, play = false, complete = false, click = [], form = null, reload = false }) {
  const ctx = await visitorContext(browser, backend);
  // outbound link targets are stood in locally; nothing leaves the machine
  await ctx.route(/^https:\/\/(calendly\.com|buy\.stripe\.com|example\.com)\//, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>' }));
  if (dnt) await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' }); });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${BASE}/p/${PAGE}${qs}`);
  await expect(p.locator('.pk-page video').first()).toBeAttached({ timeout: 90_000 });
  await p.waitForTimeout(1500);
  if (reload) { await p.reload(); await expect(p.locator('.pk-page video').first()).toBeAttached({ timeout: 90_000 }); await p.waitForTimeout(1500); }
  if (play || complete) {
    await p.evaluate(() => { const v = document.querySelector('.pk-page video'); v.muted = true; return v.play(); });
    if (complete) await p.waitForFunction(() => { const v = document.querySelector('.pk-page video'); return v.ended || v.currentTime >= v.duration - 0.05; }, null, { timeout: 20_000 });
    else { await p.waitForFunction(() => document.querySelector('.pk-page video').currentTime > 0.7, null, { timeout: 20_000 }); await p.evaluate(() => document.querySelector('.pk-page video').pause()); }
  }
  for (const label of click) {
    const btn = p.locator('a.pk-btn', { hasText: label }).first();
    await btn.evaluate((a) => { a.addEventListener('click', (e) => e.preventDefault(), { once: true }); a.click(); });
    await p.waitForTimeout(200);
  }
  if (form) {
    const f = p.locator('.pk-page form').first(); await f.scrollIntoViewIfNeeded();
    const email = f.locator('input[type=email]').first(); await email.fill(form.email);
    const name = f.locator('input[type=text]').first(); if (await name.count()) await name.fill(form.name);
    await email.press('Enter');   // the form's own submit (the hero copy overlaps its button in this layout)
    await expect(p.locator('.pk-page')).toContainText(/Thanks|Check your inbox/i, { timeout: 15_000 });
  }
  await p.waitForTimeout(500);
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await p.waitForTimeout(1500);
  const sid = await p.evaluate((id) => sessionStorage.getItem(`vp-s-${id}`), PAGE);
  await ctx.close();
  return { sid, errs };
}

test('Task 08: the dashboard equals the stored events, forged leads are refused, repeats are stored once, Do Not Track stores nothing', async ({ browser }) => {
  seed();
  const out = {};
  out.v1 = await visitor(browser, { complete: true, click: ['Learn more'], form: { name: 'Vee One', email: 'v1@example.org' } });
  out.v2 = await visitor(browser, { play: true, click: ['Book a call', 'Buy now', 'Buy now'] });
  out.v3 = await visitor(browser, {});
  out.v4 = await visitor(browser, { reload: true });
  out.v5 = await visitor(browser, { dnt: true, play: true, click: ['Learn more'] });
  out.v6 = await visitor(browser, { qs: `?c=${CONTACT}`, play: true, form: { name: 'Mia Brightline', email: 'v6@example.org' } });
  for (const [k, v] of Object.entries(out)) expect(v.errs, `${k} page errors`).toEqual([]);

  // ---- what was STORED equals what the visitors did
  const rows = backend.tables.landing_page_interactions.filter((r) => r.page_id === PAGE);
  const count = (k, pred = () => true) => rows.filter((r) => r.kind === k && pred(r)).length;
  const sessions = (k, pred = () => true) => new Set(rows.filter((r) => r.kind === k && pred(r)).map((r) => r.session_id)).size;
  const purchase = (r) => String(r.detail?.componentId || '').startsWith('purchase-');
  expect(out.v5.sid, 'Do Not Track: no visit id was even created').toBeNull();
  expect(count('view'), 'six page views (five visitors, one of them reloaded)').toBe(6);
  expect(sessions('view'), 'five unique visitors: the reload is the same visit').toBe(5);
  expect(rows.some((r) => r.session_id === out.v5.sid) || rows.length === 0, 'DNT visitor stored nothing').toBe(false);
  expect(sessions('play'), 'v1, v2 and v6 pressed play').toBe(3);
  expect(sessions('complete'), 'only v1 finished the video').toBe(1);
  expect(count('cta_click', (r) => !purchase(r)), 'one button click (v1 Learn more)').toBe(1);
  expect(count('booking_click'), 'one booking link click, on its own kind').toBe(1);
  expect(count('cta_click', purchase), 'two purchase link clicks, as purchase-N, not button clicks').toBe(2);
  expect(count('lead'), 'only the server writes a lead event, after storing the lead: two leads, two events').toBe(2);
  expect(backend.tables.video_leads.filter((l) => l.project_id === PAGE), 'two leads stored by lead-capture').toHaveLength(2);

  // ---- the dashboard shows the same numbers
  const owner = await ownerContext(browser, backend, 'user_A');
  const op = await owner.newPage();
  const modal = await openMyPages(op);
  await cardOf(modal, 'Analytics page').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(modal.getByText('Unique visitors', { exact: true })).toBeVisible({ timeout: 20_000 });
  const card = async (label) => (await modal.locator('div.rounded-xl', { has: op.locator(`div:text-is("${label}")`) }).first().locator('div').nth(1).innerText()).trim();
  expect(await card('Views')).toBe('6');
  expect(await card('Unique visitors')).toBe('5');
  expect(await card('Plays')).toBe('3');
  expect(await card('Completed')).toBe('1');
  expect(await card('Completion rate'), '1 of 3 plays').toBe('33.3%');
  expect(await card('Button clicks')).toBe('1');
  expect(await card('Leads')).toBe('2');
  expect(await card('Lead conversion rate'), '2 leads / 5 visits').toBe('40%');
  expect(await card('People (personal links)')).toBe('1');
  const tableText = async (name) => modal.locator('table', { has: op.locator('caption', { hasText: name }) }).first().innerText();
  const clicks = await tableText('Clicks by kind');
  expect(clicks).toMatch(/Button clicks\s+1/); expect(clicks).toMatch(/Booking link clicks\s+1/); expect(clicks).toMatch(/Purchase link clicks\s+2/);
  const ms = await tableText('Video milestones');
  expect(ms).toMatch(new RegExp(`Finished \\(100%\\)\\s+1`)); expect(ms).toMatch(new RegExp(`25%\\s+${sessions('progress_25')}`));
  await expect(modal).toContainText('not counted until a connected calendar or checkout confirms');
  await op.screenshot({ path: 'docs/video-pages/browser-results/tp08-analytics-dashboard.png' });

  // ---- hostile and repeated input to the public events path
  // sent from a browser page (the stand-in answers the function's address inside the browser), exactly as a hostile page script would
  const post = (body, headers = {}) => op.evaluate(async ([b, h]) => { const r = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; }, [body, headers]);
  const before = backend.tables.landing_page_interactions.length;
  const f1 = await post({ action: 'events', pageId: PAGE, session: 'forged12345', events: [{ kind: 'lead', eventId: 'forgedlead01' }] });
  const f2 = await post({ action: 'events', pageId: PAGE, session: 'forged12345', events: [{ kind: 'booking_confirmed', eventId: 'forgedbook01' }, { kind: 'purchase_confirmed', eventId: 'forgedbuy001' }] });
  expect([f1.status, f2.status], 'forged lead / confirmations are refused').toEqual([400, 400]);
  expect(backend.tables.landing_page_interactions.length).toBe(before);
  const dup = { action: 'events', pageId: PAGE, session: 'dupSession001', events: [{ kind: 'view', eventId: 'dupEvent0001' }, { kind: 'scroll_25', eventId: 'dupEvent0002' }] };
  expect((await post(dup)).status).toBe(200); expect((await post(dup)).status).toBe(200);
  expect(backend.tables.landing_page_interactions.filter((r) => r.session_id === 'dupSession001'), 'a resend is stored once').toHaveLength(2);
  expect((await post({ action: 'interactions', pageId: PAGE })).status, 'owner read needs a sign-in').toBe(401);
  const other = await post({ action: 'interactions', pageId: PAGE }, { authorization: 'Bearer clerk-session:user_B' });
  expect(other.status, 'another owner cannot read this page').toBe(404);
  const mine = await post({ action: 'interactions', pageId: PAGE }, { authorization: 'Bearer clerk-session:user_A' });
  expect(mine.status).toBe(200);
  expect(mine.body.rows.length).toBeGreaterThan(10);
  await owner.close();
});

test('Task 08: a page with no visits shows dashes for rates, and no sales or bookings are claimed', async ({ browser }) => {
  seed();
  const owner = await ownerContext(browser, backend, 'user_A');
  const op = await owner.newPage();
  const modal = await openMyPages(op);
  await cardOf(modal, 'Analytics page').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(modal.getByText('Unique visitors', { exact: true })).toBeVisible({ timeout: 20_000 });
  const card = async (label) => (await modal.locator('div.rounded-xl', { has: op.locator(`div:text-is("${label}")`) }).first().locator('div').nth(1).innerText()).trim();
  expect(await card('Completion rate')).toBe('–');
  expect(await card('Lead conversion rate')).toBe('–');
  expect(await card('Views')).toBe('0');
  await expect(modal).not.toContainText('Confirmed by a connected service');
  await owner.close();
});
