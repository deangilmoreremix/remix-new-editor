/* global process, console */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
const dir = process.argv[2] || process.env.RETARGET_DEMO_DIR || path.join(os.tmpdir(), 'retarget-demo');
fs.mkdirSync(dir, { recursive: true });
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
const n = await page.getByText('Retarget Demo', { exact: true }).count();
console.log('FOUND_CARDS', n);
if (n === 0) { await browser.close(); process.exit(0); }
await page.getByRole('button', { name: 'Details', exact: true }).first().click();
await page.waitForTimeout(2000);
console.log('BTNS', JSON.stringify(await page.locator('button').evaluateAll(els => els.filter(e => e.offsetParent).map(e => e.innerText.trim()).filter(Boolean))));
const del = page.locator('[data-act="delete"]:visible, button:visible:has-text("Delete")').first();
if (!(await del.count())) { console.log('NO_DELETE_BUTTON'); await page.screenshot({ path: `${dir}/c3-details.png` }); await browser.close(); process.exit(1); }
await del.click();
await page.waitForTimeout(4000);
console.log('TOAST/TEXT', (await page.locator('body').innerText()).split('\n').filter(l => /deleted|unpublished|no projects|no published/i.test(l)).join(' | '));
await page.screenshot({ path: `${dir}/c3-after.png` });
await ctx.storageState({ path: `${dir}/state.json` });
await browser.close();
