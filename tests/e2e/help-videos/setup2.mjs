/* global process, console */
// Batch 2 setup (Elements, Export, Settings, Workspace, Home clips): ONE small cloud project "Help Clips Demo" with the default video
// on the timeline. Nothing is published, nothing is sent. Writes <dir>/setup2.json. The project lives in the browser (world2.json, saved at the end, holds the login copy and the project); cleanup2.mjs removes it.
// Usage: node tests/e2e/help-videos/setup2.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium, dir, SITE, VIDEO, CLIP_FILE } from './config.mjs';
import { sleep, skipWelcome, tab, readJson } from './lib.mjs';

fs.mkdirSync(`${dir}/inputs`, { recursive: true });
const file = `${dir}/setup2.json`;
if (readJson(file, null)?.project) { console.log('setup2.json exists: run cleanup2.mjs first'); process.exit(2); }
if (!fs.existsSync(`${dir}/state.json`)) { console.log('STOP: no QA login at <dir>/state.json'); process.exit(2); }
if (!fs.existsSync(CLIP_FILE)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0', '-t', '24', '-i', VIDEO, '-c:v', 'libx264', '-crf', '24', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', CLIP_FILE]);
const NAME = 'Help Clips Demo';
const startedAt = new Date(Date.now() - 60000).toISOString(); // cleanup2.mjs removes what the QA account uploaded since then
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, storageState: `${dir}/state.json` });
const page = await ctx.newPage();
page.on('dialog', (d) => d.dismiss().catch(() => {}));
await page.goto(`${SITE}/timeline`, { waitUntil: 'domcontentloaded' }); await sleep(6000); await skipWelcome(page);
await page.locator('.pm-bottombar__btn', { hasText: 'New Project' }).click();
const name = page.getByPlaceholder('Project name...'); await name.waitFor({ timeout: 15000 });
await name.pressSequentially(NAME, { delay: 30 }); await name.press('Enter');
await page.waitForURL(/project=/, { timeout: 20000 });
const url = page.url(); await sleep(4000);
fs.writeFileSync(file, JSON.stringify({ startedAt, project: { title: NAME, url, id: new URL(url).searchParams.get('project') } }, null, 1));
await tab(page, 'Edit').click(); await sleep(2000);
await page.locator("button[title='Add video (upload, drag and drop, or link)']").click(); await sleep(1000);
await page.locator('[data-testid="add-video-file"]').setInputFiles(CLIP_FILE);
await page.getByText(/file added to the media pool/i).first().waitFor({ timeout: 60000 }); await sleep(1500);
await page.locator('button.element-modal__close').click(); await sleep(1500);
const rows = page.locator('.track-row[data-track-id]');
await page.locator('.mp__asset-item[data-asset-id]').first().dragTo(rows.nth(1).locator('.track-row__clips').first(), { targetPosition: { x: 5, y: 10 }, timeout: 20000 });
await sleep(4000);
if (!(await rows.nth(1).locator('.clip-card').count())) throw new Error('the video did not land on the timeline');
await sleep(3000);
await ctx.storageState({ path: `${dir}/world2.json`, indexedDB: true });
console.log('setup2 done', JSON.stringify(readJson(file)));
await browser.close();
