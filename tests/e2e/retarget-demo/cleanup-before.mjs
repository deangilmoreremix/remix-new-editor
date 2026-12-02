/* global process, console, URL */
// Removes what record-before.mjs created on the QA account:
//   1. the Video Page(s) (Delete this page: the public link stops working),
//   2. every test project, one cleanup.mjs run each (also restores the alert threshold, which this recording never changes),
//      repeated until its published card is gone.
// Uploaded files stay in storage (the app has no way to delete them) and notifications stay too. Exit code 1 if anything is left.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, workDir, BEFORE } from './config.mjs';

const dir = workDir(process.argv[2]);
fs.mkdirSync(dir, { recursive: true });

// 1. Video Pages
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, storageState: `${dir}/state.json` });
const page = await ctx.newPage();
page.on('dialog', (d) => { console.log('DIALOG', d.type(), d.message().slice(0, 80)); d.accept().catch(() => {}); });
let pagesDeleted = 0;
for (let i = 0; i < 5; i += 1) {
  await page.goto('https://smartvid.app/library', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  const skip = page.getByRole('button', { name: /skip for now/i });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.locator('[data-testid="library-video-pages"]').click();
  await page.waitForTimeout(6000);
  const edit = page.getByRole('button', { name: 'Edit', exact: true }).first();
  if (!(await edit.count())) break;
  await edit.click();
  await page.waitForTimeout(4000);
  const del = page.getByText('Delete this page', { exact: true }).first();
  if (!(await del.count())) { console.log('NO_DELETE_LINK'); break; }
  await del.click();
  await page.waitForTimeout(4000);
  pagesDeleted += 1;
}
console.log('PAGES_DELETED', pagesDeleted);
await browser.close();

// 2. Projects
const cleanup = fileURLToPath(new URL('./cleanup.mjs', import.meta.url));
let left = 0;
for (const title of [BEFORE.publishedCard, BEFORE.libraryPrompt, BEFORE.pageVideo]) {
  for (let i = 0; i < 4; i += 1) {
    const r = spawnSync(process.execPath, [cleanup, dir], { encoding: 'utf8', env: { ...process.env, RETARGET_DEMO_TITLE: title }, timeout: 180000 });
    const text = `${r.stdout || ''}${r.stderr || ''}`;
    if (/FOUND_CARDS 0/.test(text)) { console.log('CLEAN', title); break; }
    console.log('CLEANUP', title, 'exit', r.status);
    if (r.status && r.status !== 0) { left += 1; break; }
  }
}
process.exit(left ? 1 : 0);
