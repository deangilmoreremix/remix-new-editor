/* global process, console */
// Leaves the QA account as the help-video run found it. Safe to run any number of times, also after a failed run.
//   1. restores every alert preference that was saved before the run changed it (prefs-before.json; they are account-wide),
//   2. removes the personal links, leads, notifications and analytics of the test video,
//   3. deletes the test project (this also unpublishes the video, so its public link stops working),
//   4. confirms each of those (database read + the public page) and deletes the local contacts and login copy of the test browser.
// Exit code 0 only when everything is confirmed. Usage: node tests/e2e/help-videos/cleanup.mjs
import fs from 'node:fs';
import { chromium, dir, SITE, TITLE } from './config.mjs';
import { sleep, skipWelcome, captureRest, rest, rpc, readJson } from './lib.mjs';

const setup = readJson(`${dir}/setup.json`, null);
const prefsFile = `${dir}/prefs-before.json`;
const before = readJson(prefsFile, null);
const problems = [];
const say = (m) => console.log(m);
const fail = (m) => { problems.push(m); console.log(`PROBLEM: ${m}`); };

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, storageState: `${dir}/state.json` });
const page = await ctx.newPage();
page.on('dialog', (d) => { say(`dialog: ${d.message().slice(0, 80)}`); d.accept().catch(() => {}); });
const api = captureRest(page);
await page.goto(`${SITE}/timeline`, { waitUntil: 'domcontentloaded' });
await sleep(6000);
await skipWelcome(page);

const ids = [...new Set([setup?.video?.id, ...(setup?.extraVideoIds || [])].filter(Boolean))];
say(`test video ids: ${ids.join(', ') || '(none recorded)'}`);

// 1. Alert preferences (account-wide) back to what they were.
if (before) {
  try {
    await rest(api, 'POST', 'retarget_preferences?on_conflict=clerk_user_id', before, 'resolution=merge-duplicates,return=minimal');
    const now = (await rest(api, 'GET', 'retarget_preferences?select=*'))?.[0] || {};
    const diff = Object.keys(before).filter((k) => k !== 'updated_at' && JSON.stringify(before[k]) !== JSON.stringify(now[k]));
    if (diff.length) fail(`alert preferences differ after restoring: ${diff.join(', ')}`);
    else { say('alert preferences restored and confirmed'); fs.unlinkSync(prefsFile); }
  } catch (e) { fail(`could not restore the alert preferences: ${e.message}`); }
} else say('no saved alert preferences (nothing was changed)');

// 2. Data of the test video.
for (const id of ids) {
  const q = encodeURIComponent(id);
  for (const [table, col] of [['video_personalizations', 'video_id'], ['video_leads', 'project_id'], ['owner_notifications', 'video_id']]) {
    try { await rest(api, 'DELETE', `${table}?${col}=eq.${q}`, undefined, 'return=minimal'); } catch (e) { fail(`${table}: ${e.message}`); }
  }
  try { await rpc(api, 'delete_video_analytics', { p_video_id: id }); } catch (e) { fail(`analytics: ${e.message}`); }
}

// 3. Delete the project card (this also unpublishes the video).
await page.getByText('Published & analytics', { exact: true }).first().click();
await sleep(3500);
const cardTitle = `${setup?.project?.title || TITLE} — Timeline 1`;
for (let i = 0; i < 4; i += 1) {
  const card = page.locator('.prj-card, [class*="prj-card"]').filter({ hasText: cardTitle }).first();
  if (!(await page.getByText(cardTitle, { exact: true }).count())) break;
  await page.getByText(cardTitle, { exact: true }).first().scrollIntoViewIfNeeded().catch(() => {});
  const details = (await card.count()) ? card.getByRole('button', { name: 'Details', exact: true }) : page.getByRole('button', { name: 'Details', exact: true });
  await details.filter({ visible: true }).first().click().catch(() => {});
  await sleep(2000);
  const del = page.locator('[data-act="delete"]:visible, button:visible:has-text("Delete")').first();
  if (!(await del.count())) { fail('no Delete button on the project details'); await page.screenshot({ path: `${dir}/cleanup-details.png` }); break; }
  await del.click();
  await sleep(4000);
  await page.getByText('Published & analytics', { exact: true }).first().click().catch(() => {});
  await sleep(2500);
}
const still = await page.getByText(cardTitle, { exact: true }).count();
if (still) fail(`the project card "${cardTitle}" is still listed`);
else say('project card deleted (confirmed in the list)');

// 4. Confirm: database + public page.
for (const id of ids) {
  const q = encodeURIComponent(id);
  try {
    const pub = await rest(api, 'GET', `published_videos?id=eq.${q}&select=id,published`);
    if (pub.length && pub[0].published) fail(`video ${id} is still published`); else say(`video ${id}: ${pub.length ? 'unpublished' : 'gone'}`);
    for (const [table, col] of [['video_leads', 'project_id'], ['video_personalizations', 'video_id'], ['owner_notifications', 'video_id']]) {
      const n = (await rest(api, 'GET', `${table}?${col}=eq.${q}&select=id`)).length;
      if (n) fail(`${n} row(s) left in ${table}`);
    }
  } catch (e) { fail(`could not confirm ${id}: ${e.message}`); }
  const pg = await browser.newContext();
  const p2 = await pg.newPage();
  await p2.goto(`${SITE}/watch/${id}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await sleep(5000);
  const playable = await p2.locator('video').count();
  const text = ((await p2.locator('body').innerText().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 120);
  if (playable) fail(`the public page ${id} still plays`); else say(`public page ${id} is off: "${text}"`);
  await pg.close();
}
if (!ids.length) say('nothing to confirm (setup.json lists no video)');

await browser.close();
// Local leftovers: the test browser copy (project + imported contacts live in it) goes with the run.
if (!problems.length) {
  for (const f of ['world.json', 'setup.json']) fs.rmSync(`${dir}/${f}`, { force: true });
  say('local test browser copy and setup.json removed');
}
console.log(problems.length ? `CLEANUP INCOMPLETE (${problems.length} problem(s))` : 'CLEANUP OK: the account is as it was found');
process.exit(problems.length ? 3 : 0);
