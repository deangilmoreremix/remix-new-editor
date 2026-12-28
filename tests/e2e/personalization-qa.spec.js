// tests/e2e/personalization-qa.spec.js
//
// The Quality check in the REAL Personalization Modal (step 4). Real app, real Chromium, real audio files uploaded through the
// real file chooser. The test breaks the project on purpose, checks that the panel names each problem, then fixes it (by editing
// or with the panel's own button) and checks that the problem is gone. Nothing is mocked and no model is downloaded.
//
//   QA_PORT=5812 NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.personalization-qa.config.js
// Env: QA_RENDER=1 also renders the video and checks the post-export list (needs about 3 GB of memory for the tab).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.env.QA_OUT || path.join(process.cwd(), 'test-results/personalization-qa-evidence');

/** A mono 16-bit WAV: a quiet 440 Hz tone, or silence. */
function wav(seconds, tone) {
  const rate = 16000;
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(tone ? Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 9000) : 0, 44 + i * 2);
  return b;
}

test('the Quality check reports each problem that is broken on purpose, and clears it once fixed', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const toneFile = path.join(OUT, 'tone.wav');
  const silentFile = path.join(OUT, 'silent.wav');
  const musicFile = path.join(OUT, 'music.wav');
  fs.writeFileSync(toneFile, wav(3, true));
  fs.writeFileSync(silentFile, wav(3, false));
  fs.writeFileSync(musicFile, wav(4, true));

  const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  await context.addInitScript(() => {
    const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } });
    for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v);
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.driver-overlay,.driver-popover{display:none!important}'; document.head.appendChild(s); });
    // remember the link made for each uploaded file, so the test can take one away (a removed asset)
    window.__blobs = [];
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = make(b); window.__blobs.push({ url: u, size: b.size }); return u; };
  });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  const panel = page.locator('[data-testid="project-qa"]').first();
  const item = (id) => panel.locator(`[data-testid="qa-${id}"]`);
  const settle = async () => { await page.waitForTimeout(1200); await page.locator('[data-testid="project-qa"][data-computing="false"]').first().waitFor({ timeout: 30000 }); };

  await page.goto('/?dev#/image', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 240000 });
  await page.locator('.btn-personalize').first().click();
  await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 240000 });
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await settle();
  await expect(panel).toBeVisible();
  // an unchecked item is never counted as passed
  await expect(panel.locator('[data-testid="project-qa-summary"]')).toContainText(/not checked/i);
  await page.screenshot({ path: path.join(OUT, '01-baseline.png') });

  // 1. an unresolved {{token}} in the headline is a hard error, and it blocks the Approve button
  await root.locator('[aria-label^="Select Headline"]').first().click();
  const text = root.locator('textarea[aria-label="Layer text"]').first();
  await text.fill('Hi {{firstName}}, welcome');
  await settle();
  await expect(item('tokens')).toHaveAttribute('data-hard', 'true');
  await expect(item('tokens')).toContainText('{{firstName}}');
  await expect(btn(/approve this personalization/i)).toBeDisabled();
  await page.screenshot({ path: path.join(OUT, '02-token-broken.png') });
  await text.fill('Hi Sarah, welcome');
  await settle();
  await expect(item('tokens')).toHaveCount(0);
  await expect(btn(/approve this personalization/i)).toBeEnabled();

  // 2. two voiceovers that overlap
  await root.locator('[data-testid="audio-toggle-panel"]').first().click();
  const addVoiceover = async (file) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), root.locator('[data-testid="audio-add-voiceover"]').click()]);
    await chooser.setFiles(file);
    await page.waitForTimeout(1500);
  };
  await addVoiceover(toneFile);
  await addVoiceover(toneFile);
  const ids = await page.$$eval('[data-testid="audio-track"]', (t) => t.map((x) => x.getAttribute('data-track-id')));
  expect(ids).toHaveLength(2);
  for (const id of ids) await root.locator(`[data-testid="audio-length-${id}"]`).fill('3');
  await root.locator(`[data-testid="audio-start-${ids[1]}"]`).fill('1');
  await settle();
  await expect(item('overlap')).toHaveAttribute('data-status', 'warn');
  await expect(item('overlap')).toContainText('overlap by 2.00 s');
  await page.screenshot({ path: path.join(OUT, '03-overlap-broken.png') });
  await panel.locator('[data-testid="qa-action-overlap"]').click();
  await settle();
  await expect(item('overlap')).toHaveCount(0);
  expect(Number(await root.locator(`[data-testid="audio-start-${ids[1]}"]`).inputValue())).toBeGreaterThanOrEqual(3);

  // 3. a voiceover that is silent
  await addVoiceover(silentFile);
  const all = await page.$$eval('[data-testid="audio-track"]', (t) => t.map((x) => x.getAttribute('data-track-id')));
  const silentId = all.find((i) => !ids.includes(i));
  await root.locator(`[data-testid="audio-length-${silentId}"]`).fill('3');
  await root.locator(`[data-testid="audio-start-${silentId}"]`).fill('7');
  await settle();
  await expect(item(`silent-${silentId}`)).toHaveAttribute('data-status', 'fail');
  await page.screenshot({ path: path.join(OUT, '04-silent-broken.png') });
  await panel.locator(`[data-testid="qa-action-silent-${silentId}"]`).click();
  await settle();
  await expect(item(`silent-${silentId}`)).toHaveCount(0);

  // 4. an audio file that was removed: a hard error that the render step will not let the user override
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), root.locator('[data-testid="audio-add-music"]').click()]);
  await chooser.setFiles(musicFile);
  await page.waitForTimeout(1500);
  const size = fs.statSync(musicFile).size;
  await page.evaluate((s) => { const b = window.__blobs.filter((x) => x.size === s).at(-1); if (b) URL.revokeObjectURL(b.url); }, size);
  await root.locator('[data-testid="project-qa-recheck"]').first().click();
  await settle();
  const missing = panel.locator('[data-testid^="qa-file-"]').first();
  await expect(missing).toHaveAttribute('data-hard', 'true');
  await page.screenshot({ path: path.join(OUT, '05-missing-broken.png') });

  await btn(/approve this personalization/i).click();
  const rights = root.locator('[data-testid="guided-rights-confirm"] input');
  if (await rights.count()) await rights.click();
  await btn(/render branded video/i).click();
  const gate = page.locator('[data-testid="qa-gate"]');
  await expect(gate).toBeVisible({ timeout: 60000 });
  await expect(gate.locator('li[data-hard="true"]').first()).toBeVisible();
  await expect(page.locator('[data-testid="qa-gate-go"]')).toHaveCount(0); // no way past a hard error
  await page.screenshot({ path: path.join(OUT, '06-gate-hard-error.png') });
  // fix every item from the dialog with its own button
  for (let i = 0; i < 6; i++) {
    const act = gate.locator('[data-testid^="qa-gate-action-"]').first();
    if (!(await act.count())) break;
    await act.click();
    await page.waitForTimeout(3000);
  }
  await expect(gate).toContainText(/everything is fixed/i, { timeout: 30000 });
  await expect(page.locator('[data-testid="qa-gate-go"]')).toBeVisible();
  await page.screenshot({ path: path.join(OUT, '07-gate-fixed.png') });
  await page.locator('[data-testid="qa-gate-close"]').click();
  await expect(gate).toHaveCount(0);

  if (process.env.QA_RENDER) {
    const download = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
    await btn(/render branded video/i).click();
    await page.locator('[data-testid="qa-gate-go"]').click();
    const file = await download;
    await file.saveAs(path.join(OUT, 'rendered.mp4'));
    const exported = page.locator('[data-testid="export-qa"]');
    await expect(exported).toBeVisible({ timeout: 60000 });
    await expect(exported).toContainText(/video/i);
    await page.screenshot({ path: path.join(OUT, '08-export-qa.png') });
  }
  await context.close();
});
