/* global process, console, document */
// Leaves the QA account as it was found:
//   1. restores the account-wide "High-interest threshold" that record.mjs changed (saved in prefs-before.json, else 60),
//   2. deletes the test project, which also unpublishes the video so its public link stops working.
// If step 1 cannot be confirmed, nothing is deleted (the setting is only reachable through a project) and the exit code is 3.
import fs from 'node:fs';
import { chromium, workDir, TITLE } from './config.mjs';

const dir = workDir(process.argv[2]);
fs.mkdirSync(dir, { recursive: true });
const prefsFile = `${dir}/prefs-before.json`;
const changed = fs.existsSync(prefsFile);
const prior = changed ? Number(JSON.parse(fs.readFileSync(prefsFile, 'utf8')).interest_threshold) || 60 : 60;

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, storageState: `${dir}/state.json` });
const page = await ctx.newPage();
// Only the QA test video created by this session is touched; accept the app's own confirm() prompts.
page.on('dialog', d => { console.log('DIALOG', d.type(), d.message().slice(0, 90)); d.accept().catch(() => {}); });
await page.goto('https://smartvid.app/timeline', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
const skip = page.getByRole('button', { name: /skip for now/i });
if (await skip.isVisible().catch(() => false)) await skip.click();
await page.getByText('Published & analytics', { exact: true }).first().click();
await page.waitForTimeout(3000);
const n = await page.getByText(TITLE, { exact: true }).count();
console.log('FOUND_CARDS', n);
if (n === 0) {
  if (changed) console.log(`WARNING: no test project found, so the alert threshold cannot be restored here. It was ${prior} before the demo; set it back in Notifications > Preferences.`);
  await browser.close();
  process.exit(changed ? 3 : 0);
}

// 1. Restore the threshold through the project's Notifications tab, then confirm by re-reading it from the server.
const readThreshold = async () => {
  await page.getByText('Retarget', { exact: true }).filter({ visible: true }).first().click();
  await page.waitForTimeout(1500);
  await page.getByText('Notifications', { exact: true }).filter({ visible: true }).first().click();
  const form = page.locator('form[data-prefs]');
  await form.waitFor({ timeout: 20000 });
  return { form, value: Number(await form.locator('input[name=threshold]').inputValue()) };
};
try {
  await page.locator('button.prj-primary').filter({ visible: true }).first().click();
  await page.waitForTimeout(3000);
  await page.getByText('Notifications', { exact: true }).filter({ visible: true }).first().click();
  const form = page.locator('form[data-prefs]');
  await form.waitFor({ timeout: 20000 });
  const current = Number(await form.locator('input[name=threshold]').inputValue());
  console.log('THRESHOLD_NOW', current, 'RESTORE_TO', prior);
  if (current !== prior) {
    await form.locator('input[name=threshold]').fill(String(prior));
    await form.locator('button[type=submit]').click();
    await page.waitForFunction(() => /saved/i.test(document.querySelector('[data-prefs-msg]')?.textContent || ''), null, { timeout: 20000 });
  }
  const again = await readThreshold();
  if (again.value !== prior) throw new Error(`threshold reads ${again.value} after saving, expected ${prior}`);
  console.log('THRESHOLD_RESTORED', again.value);
  if (changed) fs.unlinkSync(prefsFile);
} catch (e) {
  console.log(`WARNING: could not confirm the alert threshold is back at ${prior} (${String(e).slice(0, 160)}). The test project was NOT deleted.`);
  await page.screenshot({ path: `${dir}/c-restore-error.png` }).catch(() => {});
  await browser.close();
  process.exit(3);
}

// 2. Delete the test project (also unpublishes the video).
await page.getByText('← Projects', { exact: true }).filter({ visible: true }).first().click();
await page.waitForTimeout(2000);
await page.getByRole('button', { name: 'Details', exact: true }).filter({ visible: true }).first().click();
await page.waitForTimeout(2000);
const del = page.locator('[data-act="delete"]:visible, button:visible:has-text("Delete")').first();
if (!(await del.count())) { console.log('NO_DELETE_BUTTON'); await page.screenshot({ path: `${dir}/c3-details.png` }); await browser.close(); process.exit(1); }
await del.click();
await page.waitForTimeout(4000);
console.log('TOAST/TEXT', (await page.locator('body').innerText()).split('\n').filter(l => /deleted|unpublished|no projects|no published/i.test(l)).join(' | '));
await page.screenshot({ path: `${dir}/c3-after.png` });
await ctx.storageState({ path: `${dir}/state.json` });
await browser.close();
