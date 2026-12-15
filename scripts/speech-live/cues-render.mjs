// Drives the REAL app (no mocks) end to end for the visual-cue check, then inspects the downloaded MP4:
//   Personalization Modal -> Smart Speech (target + fit panel) -> real Piper voice -> Verify timing (real Whisper, asks first) -> Add
//   -> approve -> render -> download -> ffprobe + cue-check.mjs (Whisper word time of "Schedule" in the exported audio vs the frame
//   where the exported picture changes).
//   DEV_UI_PORT=3150 node scripts/dev-ui-check.mjs &
//   APP=http://127.0.0.1:3150 SS_OUT=<dir> [SS_PROFILE=<dir>] NODE_USE_ENV_PROXY=1 PW_CHROMIUM_PATH=... node scripts/speech-live/cues-render.mjs
// The dev server reloads open pages when a watched file changes: do not edit the repo while this runs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const D = process.env.SS_OUT; const APP = process.env.APP || 'http://127.0.0.1:3150'; const PROFILE = process.env.SS_PROFILE || path.join(D, 'profile');
fs.mkdirSync(D, { recursive: true });
const ctx = await chromium.launchPersistentContext(PROFILE, { executablePath: process.env.PW_CHROMIUM_PATH, headless: true, viewport: { width: 1500, height: 1000 }, args: ['--no-sandbox', '--disable-gpu'],
  proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined });
await ctx.addInitScript(() => { const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } }); for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v);
  document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.driver-overlay,.driver-popover{display:none!important}'; document.head.appendChild(s); }); });
const page = ctx.pages()[0] || await ctx.newPage();
page.on('crash', () => console.log('PAGE CRASH'));
page.on('pageerror', (e) => console.log('PAGEERR', String(e).slice(0,200)));
page.on('console', (m) => { if (!/popcorn|Content Security|Fetch API|vite/.test(m.text())) console.log('C', m.text().slice(0,160)); });
const T0 = Date.now(); const lg = (x) => console.log('T+' + Math.round((Date.now()-T0)/1000), x);
page.on('dialog', (d) => d.accept());
await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.btn-personalize', { timeout: 180000 });
await page.waitForTimeout(3000);
await page.locator('.btn-personalize').first().click();
await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 60000 });
const root = page.locator('#remix-personalization-root');
await root.locator('#guided-business-name-step1').fill('Acme Dental');
const btn = (re) => root.getByRole('button', { name: re }).first();
await btn(/^continue/i).click(); await btn(/^continue/i).waitFor({ timeout: 30000 }); await btn(/^continue/i).click();
await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
await root.locator('#guided-headline').fill('Schedule your appointment today');
console.log('T headline filled', Date.now());
await page.waitForTimeout(1500);
await root.locator('[data-testid="free-content-toggle"]').click();
await root.locator('[data-testid="fc-script"]').fill('Hi Sarah, welcome to Acme Dental. Schedule your appointment today.');
await root.locator('[data-testid="fc-speak-script"]').click();
const modal = page.locator('.speech-modal');
await modal.waitFor({ timeout: 30000 });
await modal.locator('[data-provider="piper"]').click();
lg('modal open'); await modal.locator('[data-act="preview"]').click(); lg('preview clicked');
await modal.locator('[data-fit-status]').waitFor({ timeout: 300000 });
lg('fit shown'); await page.screenshot({ path: path.join(D, 'cues-1-fit-panel.png') }); await modal.locator('[data-act="verify"]').click(); lg('verify clicked');
await modal.locator('[data-timing-label][data-verified="true"]').waitFor({ timeout: 300000 });
lg('verified'); await modal.locator('[data-act="add"]').click(); lg('add clicked');
await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
const status = await root.locator('[data-testid="fc-speak-status"]').innerText({ timeout: 30000 });
console.log('STATUS:', status); fs.writeFileSync(path.join(D, 'cues-status.txt'), status);
const cue = /headline at ([\d.]+) s/.exec(status);
if (!cue) throw new Error('no headline cue in the status');
// render the real MP4 (1:1, 24 fps, 12 s) through the app's own approve -> render -> download
await btn(/^continue/i).click();
await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
await root.locator('#guided-fps').selectOption('24').catch(() => {});
await root.locator('#guided-duration').fill('12').catch(() => {});
const asp = root.locator('#guided-aspect');
const square = (await asp.locator('option').allTextContents().catch(() => [])).find((o) => /^1:1$/.test(o.trim()));
if (square) await asp.selectOption({ label: square }).catch(() => {});
await btn(/approve this personalization/i).click();
await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
const dl = page.waitForEvent('download', { timeout: 25 * 60 * 1000 });
await btn(/render branded video/i).click({ timeout: 60000 });
if (await page.getByText('Look at these before rendering').waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
  await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
  await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
}
lg('render started');
const file = path.join(D, 'cues.mp4');
await (await dl).saveAs(file); lg('downloaded ' + fs.statSync(file).size);
await ctx.close();
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' });
fs.writeFileSync(path.join(D, 'cues-ffprobe.json'), probe);
console.log(execFileSync('node', ['scripts/speech-live/cue-check.mjs', file, 'Schedule', D, cue[1]], { encoding: 'utf8' }));
