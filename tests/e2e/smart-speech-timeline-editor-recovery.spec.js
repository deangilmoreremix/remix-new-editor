// tests/e2e/smart-speech-timeline-editor-recovery.spec.js
//
// REN-037 Render recovery: a render is started with the real Render button, the page is reloaded while it runs (the work is lost), and the Export
// tab offers to render again with the same options. The offered render is run and its MP4 is read back.
//   node scripts/speech-live/run-locked.mjs c2-tln npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-timeline-editor-recovery.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { watchNetwork, warmDevServer, watchPage, run } from './smart-speech-helpers.js';
import { APP, newContext, openEditor, uploadViaCard, dragAssetToTrack, makeToneVideo } from './tln-helpers.js';

const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/timeline-editor-recovery');
test.setTimeout(45 * 60 * 1000);

test('Render recovery: interrupted render is offered again and finishes', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const note = (k, v) => console.log(`[recovery] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 500));
  const source = makeToneVideo(OUT, 8);
  const context = await newContext(browser);
  await warmDevServer(context, APP);
  watchNetwork(context);
  const page = await context.newPage();
  watchPage(page, note);
  await openEditor(page, 'Recovery test');
  await uploadViaCard(page, source);
  await dragAssetToTrack(page, 'source-video', 'V1');

  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  const btn = page.locator('.export-settings__render-btn');
  await btn.waitFor({ timeout: 30000 });
  for (const t0 = Date.now(); Date.now() - t0 < 30000 && await btn.isDisabled();) await page.waitForTimeout(500);
  await page.waitForTimeout(1500);
  const fastBox = page.locator('[data-testid="export-fast-audio"]');
  if (await fastBox.isVisible().catch(() => false)) await fastBox.uncheck();
  await page.locator('[data-testid="export-preset-draft"]').click().catch(() => {});
  await page.locator('[data-testid="export-fps"]').selectOption('24').catch(() => {});
  await btn.click();
  await expect(page.locator('[data-testid="render-progress"][data-status="rendering"]')).toBeVisible({ timeout: 30000 });
  const pending = await page.evaluate(() => localStorage.getItem('remix.render.pending.v1'));
  note('pending render written', pending && JSON.parse(pending));
  expect(pending, 'the running render is recorded').toBeTruthy();
  await page.waitForTimeout(2500);
  const pct = await page.locator('.render-progress__percent').innerText().catch(() => '');
  note('progress when the page is reloaded', pct);
  await page.screenshot({ path: path.join(OUT, 'before-reload.png') });

  // the page goes away mid-render
  note('url before reload', page.url());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).waitFor({ timeout: 120000 });
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.waitForTimeout(4000);
  note('url after reload', page.url());
  note('pending after reload', await page.evaluate(() => localStorage.getItem('remix.render.pending.v1')));
  await page.screenshot({ path: path.join(OUT, 'after-reload.png') });
  const banner = page.locator('[data-testid="render-recovery"]');
  await expect(banner, 'the Export tab offers the interrupted render').toBeVisible({ timeout: 60000 });
  const bannerText = await banner.innerText();
  note('recovery offer', bannerText);
  expect(await banner.getAttribute('data-preset')).toBe('draft');
  expect(await banner.getAttribute('data-fps')).toBe('24');
  await page.screenshot({ path: path.join(OUT, 'recovery-offer.png') });

  const dl = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  await page.locator('[data-testid="render-recover"]').click();
  const file = path.join(OUT, 'recovered.mp4');
  await (await dl).saveAs(file);
  await expect(page.locator('[data-testid="render-progress"][data-status="complete"]')).toBeVisible({ timeout: 60000 });
  await expect(banner, 'the offer is gone once the render finished').toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('remix.render.pending.v1')), 'nothing is left pending').toBeNull();
  await page.screenshot({ path: path.join(OUT, 'recovered.png') });

  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  const v = probe.streams.find((s) => s.codec_type === 'video'), a = probe.streams.find((s) => s.codec_type === 'audio');
  note('probe', { v: `${v.codec_name} ${v.width}x${v.height} ${v.r_frame_rate}`, a: a?.codec_name, dur: probe.format.duration });
  expect(v.codec_name).toBe('h264'); expect(a, 'audio stream present').toBeTruthy();
  expect(Math.abs(Number(probe.format.duration) - 8)).toBeLessThan(0.6);
  expect(v.height).toBe(720);
  fs.writeFileSync(path.join(OUT, 'recovery-proof.json'), JSON.stringify({ pendingBeforeReload: JSON.parse(pending), progressAtReload: pct, offer: bannerText, probe: { video: v, audio: a, format: probe.format } }, null, 2));
});
