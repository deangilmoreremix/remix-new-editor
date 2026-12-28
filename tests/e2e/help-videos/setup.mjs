/* global process, console, document */
// Creates the test data for the help videos on the QA account (smartvid.app) and writes <dir>/setup.json:
//   - ONE test video "Help Video Demo": a Timeline Editor project (the default video, 3 scenes, a List Builder email gate),
//     published with Retarget on, its 3 scenes mapped to interests;
//   - a small sample CSV of contacts imported into the test browser (kept in <dir>/world.json, never sent anywhere);
//   - 7 signed-out viewing sessions on the public /watch/ page that leave 3 sample leads (example.com addresses).
// It refuses to run again once setup.json says a stage is done (delete nothing by hand: run cleanup.mjs instead).
// Before any lead is submitted it re-checks that nothing can be e-mailed or sent to a third party (see "WHY IT IS SAFE").
//
// WHY IT IS SAFE (read from the code, then checked live before the first lead):
//   supabase/functions/lead-capture/index.ts sends e-mail only to addresses saved in the PUBLISHED project (notification e-mails,
//   auto-reply), forwards only to webhooks saved there, and pushes to Kit/MailerLite only with the owner's saved key. The List Builder
//   defaults are all off (emailEnabled, webhookEnabled, autoReplyEnabled false, espProvider ""), and this script asserts it on the
//   published copy. The owner alerts ("New lead captured") are in-app only because "Email alerts" and Push are off for the account
//   and it has no push device (asserted below). A CSV import only writes the browser's localStorage (src/lib/contactStore.js).
// Usage: node tests/e2e/help-videos/setup.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, dir, SITE, TITLE, PROJECT, VIDEO, CLIP_FILE, SECTIONS, CONTACTS, contactsCsv, VIEWERS } from './config.mjs';
import { sleep, skipWelcome, tab, captureRest, rest, readJson } from './lib.mjs';

fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(`${dir}/inputs`, { recursive: true });
const setupFile = `${dir}/setup.json`;
const setup = readJson(setupFile, { stages: {} });
const save = () => fs.writeFileSync(setupFile, JSON.stringify(setup, null, 1));
const say = (m) => console.log(m);
const stop = (m) => { console.log(`STOP: ${m}`); process.exit(2); };

if (!fs.existsSync(`${dir}/state.json`)) stop('no QA login at <dir>/state.json (sign in as the QA account; do not create accounts)');
if (!fs.existsSync(CLIP_FILE)) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0', '-t', '24', '-i', VIDEO, '-c:v', 'libx264', '-crf', '24', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', CLIP_FILE]);
}
fs.writeFileSync(`${dir}/sample-contacts.csv`, contactsCsv(CONTACTS));

const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, storageState: fs.existsSync(`${dir}/world.json`) && setup.stages.published ? `${dir}/world.json` : `${dir}/state.json` });
const page = await ctx.newPage();
page.on('dialog', (d) => d.dismiss().catch(() => {}));
const api = captureRest(page);
const open = async (url) => { await page.goto(url, { waitUntil: 'domcontentloaded' }); await sleep(6000); await skipWelcome(page); };

// ---- account checks: what the run must not change, and what would make a lead send something ----
await open(`${SITE}/timeline`);
const prefs = (await rest(api, 'GET', 'retarget_preferences?select=*'))?.[0] || null;
if (!prefs) stop('the account has no saved alert preferences row to restore later; open Alerts once and save, then run again');
if (prefs.email) stop('"Email alerts" is ON for the account: refusing to continue (no e-mail may be sent)');
if (prefs.push) stop('"Push" is ON for the account: refusing to continue');
let subs = null;
try { subs = (await rest(api, 'GET', 'owner_push_subscriptions?select=id')).length; } catch { /* table not readable: the push switch above is the guard */ }
if (subs) stop(`the account has ${subs} push device(s): refusing to continue`);
if (!fs.existsSync(`${dir}/prefs-before.json`)) fs.writeFileSync(`${dir}/prefs-before.json`, JSON.stringify(prefs));
say(`account checks ok: email alerts off, push off${subs === 0 ? ', 0 push devices' : ''}; preferences saved to prefs-before.json`);

// ---- stage 1: the project, the video, 3 scenes, the List Builder gate, publish ----
if (!setup.stages.published) {
  await open(`${SITE}/timeline`);
  await page.locator('.pm-bottombar__btn', { hasText: 'New Project' }).click();
  const name = page.getByPlaceholder('Project name...');
  await name.waitFor({ timeout: 15000 });
  await name.pressSequentially(PROJECT, { delay: 30 });
  await name.press('Enter');
  await page.waitForURL(/project=/, { timeout: 20000 });
  setup.project = { title: PROJECT, url: page.url(), id: new URL(page.url()).searchParams.get('project') };
  save();
  await sleep(4000);
  await tab(page, 'Edit').click(); await sleep(2000);
  await page.locator("button[title='Add video (upload, drag and drop, or link)']").click(); await sleep(1000);
  await page.locator('[data-testid="add-video-file"]').setInputFiles(CLIP_FILE);
  await page.getByText(/file added to the media pool/i).first().waitFor({ timeout: 60000 });
  await sleep(1500);
  await page.locator('button.element-modal__close').click(); await sleep(1500);
  const rows = page.locator('.track-row[data-track-id]');
  await page.locator('.mp__asset-item[data-asset-id]').first().dragTo(rows.nth(1).locator('.track-row__clips').first(), { targetPosition: { x: 5, y: 10 }, timeout: 20000 });
  await sleep(3000);
  const box = await rows.nth(1).locator('.clip-card').first().boundingBox();
  if (!box) throw new Error('the video did not land on the timeline');
  await page.keyboard.press('b'); await sleep(900);
  for (const f of [0.66, 0.33]) {
    await page.mouse.move(box.x + box.width * f, box.y + box.height / 2, { steps: 24 }); await sleep(500);
    await page.mouse.click(box.x + box.width * f, box.y + box.height / 2); await sleep(1200);
  }
  await page.keyboard.press('v'); await sleep(1500);
  if ((await rows.nth(1).locator('.clip-card').count()) < 3) throw new Error('expected 3 scenes on V1 after two cuts');
  await page.locator('[data-testid="overlay-lane"] button[aria-label="Add to timeline"]').click(); await sleep(900);
  await page.locator('[role=dialog] [role=tab], [role=tablist][aria-label="Categories"] [role=tab]').filter({ hasText: 'Overlays & forms' }).first().click(); await sleep(900);
  await page.locator('[data-testid="add-list-builder"]').click(); await sleep(2500);
  await tab(page, 'Publish').click(); await sleep(2500);
  const title = page.locator('[data-help="leads publish title"]');
  await title.fill(TITLE);
  await page.locator('[data-testid="publish-btn"]').click();
  await page.locator('[data-testid="retarget-status"]').waitFor({ timeout: 90000 });
  await sleep(3000);
  const link = await page.locator('[data-help="leads share link"]').inputValue();
  const id = new URL(link).pathname.split('/').filter(Boolean).pop();
  setup.video = { id, title: TITLE, link };
  setup.stages.published = true;
  save();
  say(`published ${link}`);
  // Retarget: map the 3 scenes to interests.
  await page.locator('[data-testid="open-retarget"]').click();
  await page.getByText('Map sections to interests', { exact: true }).first().waitFor({ timeout: 30000 });
  await sleep(1500);
  for (const [i, sec] of SECTIONS.entries()) {
    const inp = page.locator(`input[data-label="${i}"]`);
    await inp.scrollIntoViewIfNeeded().catch(() => {});
    await inp.fill(sec.label);
    await page.locator(`select[data-type="${i}"]`).selectOption(sec.type);
  }
  await page.locator('[data-save-map]').click();
  await sleep(2500);
  setup.stages.mapped = true; save();
  await ctx.storageState({ path: `${dir}/world.json`, indexedDB: true });
}

// ---- stage 2: sample contacts (browser-only) ----
if (!setup.stages.contacts) {
  await open(setup.project.url);
  await tab(page, 'Publish').click(); await sleep(2500);
  await page.locator('button', { hasText: 'Contacts' }).filter({ visible: true }).first().click(); await sleep(2000);
  const chooser = page.waitForEvent('filechooser', { timeout: 10000 });
  await page.getByRole('button', { name: 'Import CSV' }).click();
  await (await chooser).setFiles(`${dir}/sample-contacts.csv`);
  await sleep(2000);
  const shown = await page.locator('body').innerText();
  const n = CONTACTS.filter((c) => shown.includes(c[1])).length;
  if (n !== CONTACTS.length) throw new Error(`only ${n} of ${CONTACTS.length} sample contacts show after the import`);
  setup.contacts = CONTACTS.map((c) => c[1]);
  setup.stages.contacts = true; save();
  await ctx.storageState({ path: `${dir}/world.json`, indexedDB: true });
  say(`imported ${n} sample contacts into the test browser`);
}
await browser.close();

// ---- stage 3: viewers (signed out). Safety gate first, from the PUBLISHED copy. ----
if (!setup.stages.viewers) {
  const b2 = await chromium.launch({ args: ['--no-sandbox'] });
  const c2 = await b2.newContext({ storageState: `${dir}/state.json` });
  const p2 = await c2.newPage();
  const api2 = captureRest(p2);
  await p2.goto(`${SITE}/timeline`, { waitUntil: 'domcontentloaded' }); await sleep(6000);
  const row = (await rest(api2, 'GET', `published_videos?id=eq.${encodeURIComponent(setup.video.id)}&select=published,project`))?.[0];
  await b2.close();
  const lb = row?.project?.listBuilder || {};
  const tracks = JSON.stringify(row?.project?.tracks || []);
  const unsafe = [];
  if (!row?.published) unsafe.push('video is not published');
  if (!lb.enabled) unsafe.push('no List Builder gate');
  if (lb.emailEnabled) unsafe.push('notification e-mail is on');
  if (lb.webhookEnabled || lb.webhook || lb.webhook2 || lb.webhook3) unsafe.push('a webhook is set');
  if (lb.autoReplyEnabled) unsafe.push('auto-reply is on');
  if (lb.espProvider || lb.espListId) unsafe.push('an e-mail list (Kit/MailerLite) is set');
  if (/"lead-form"|webhookUrl"\s*:\s*"https|notificationEmail"\s*:\s*"[^"]+@/.test(tracks)) unsafe.push('a lead form clip with delivery settings is present');
  if (unsafe.length) stop(`NOT submitting any lead: ${unsafe.join('; ')}`);
  say('safety gate passed: no e-mail, webhook, auto-reply or e-mail list on the published copy');

  const b3 = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const url = `${SITE}/watch/${setup.video.id}`;
  const session = async (v, k) => {
    const c = await b3.newContext(v.device);
    const p = await c.newPage();
    const log = [];
    p.on('response', (r) => { if (/lead-capture|video-events/.test(r.url())) log.push(`${r.url().split('/').pop()} ${r.status()}`); });
    await p.goto(url + v.q, { waitUntil: 'domcontentloaded' });
    await sleep(4000);
    await p.locator('input[placeholder^="Email"]').first().fill(v.email);
    await sleep(1800);
    await p.getByRole('button', { name: 'Play', exact: true }).first().click();
    await sleep((v.watch + 18) * 1000); // the tracker ships watch time and completion on its ~15 s flush
    await c.close();
    return { n: k + 1, email: v.email, log: log.join(', ') };
  };
  const results = [];
  for (const batch of [VIEWERS.slice(0, 4), VIEWERS.slice(4)]) results.push(...await Promise.all(batch.map((v, i) => session(v, results.length + i))));
  await b3.close();
  for (const r of results) say(`viewer ${r.n} ${r.email}: ${r.log}`);
  setup.viewers = results.length;
  setup.leads = [...new Set(VIEWERS.map((v) => v.email))];
  setup.stages.viewers = true; save();
}
say(`setup done: ${JSON.stringify(setup)}`);
