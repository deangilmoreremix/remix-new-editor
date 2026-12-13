// tests/e2e/dub-local-app.spec.js
//
// Free local dubbing through the REAL app: studio -> Personalize -> guided modal step 3 -> Spoken variables option -> "Dub into other languages" panel ->
// choose a real video file -> tick the download box -> transcribe (Whisper) -> pick languages -> dub (OPUS-MT + Piper) -> A/B preview present -> download the
// real dubbed MP4 -> ffprobe (h264 + aac) -> video stream identical to the source (copied, not re-encoded) -> ffmpeg audio -> Whisper says the target language.
// Nothing is mocked; any paid inference host seen on the network fails the test.
//
//   node scripts/dub-live/... (build the source with scripts/dub-live/build-test-video.sh, or pass any video with English speech)
//   node scripts/dev-ui-check.mjs &            # serves the app on 127.0.0.1:3100 (no sign-in)
//   DUB_SOURCE=/path/source-en.mp4 NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.dub-local.config.js
// Env: APP, DUB_SOURCE (required), DUB_TARGETS (default es,fr), DUB_OUT (evidence directory).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const SOURCE = process.env.DUB_SOURCE;
const TARGETS = (process.env.DUB_TARGETS || 'es,fr').split(',');
const OUT = process.env.DUB_OUT || path.join(process.cwd(), 'test-results/dub-local-app-evidence');
const PAID = /api\.openai\.com|api\.minimax|minimax\.io|minimaxi|\/api\/agent-audio|elevenlabs|muapi|\/api\/api\/v1\/|openai-enhance|\/api\/v1\/upload_file|personalization\/(image-edit|image-smart-edit|image-analyze|recast)/i;
const NAMES = { es: 'Spanish', fr: 'French', de: 'German' };

test.setTimeout(40 * 60 * 1000);
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

test('free local dubbing in the real Personalization Modal produces dubbed MP4s whose audio is in the target language', async ({ browser }) => {
  expect(SOURCE, 'set DUB_SOURCE to a video with English speech').toBeTruthy();
  fs.mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(() => {
    const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } });
    for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v);
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.driver-overlay,.driver-popover{display:none!important}'; document.head.appendChild(s); });
  });
  const paid = [];
  context.on('request', (r) => { if (PAID.test(r.url())) paid.push(r.url()); });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();
  const id = (t) => root.locator(`[data-testid="${t}"]`);

  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  await page.locator('.btn-personalize').first().click();
  await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 180000 });
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await id('ptype-toggle').waitFor({ timeout: 60000 });

  // the option that opens the spoken panel, which holds the dubbing panel
  await id('ptype-toggle').click();
  await root.getByText('Spoken variables', { exact: false }).first().click();
  await id('dub-local-toggle').waitFor({ timeout: 30000 });
  await id('dub-local-toggle').click();
  expect(await id('dub-local-honesty').textContent()).toMatch(/not lip sync/);

  // a real video file, then the consent box that lists the sizes
  await id('dub-local-file').setInputFiles(SOURCE);
  expect(await id('dub-local-plan').textContent()).toMatch(/about \d+ MB/);
  await expect(id('dub-local-analyze')).toBeDisabled();
  await id('dub-local-agree').check();
  await id('dub-local-analyze').click();
  await id('dub-local-segments').waitFor({ timeout: 20 * 60 * 1000 });
  await expect(id('dub-local-from')).toHaveValue('en');
  expect(await id('dub-local-segment-text').count()).toBeGreaterThan(0);
  // pairs that are not offered are visible and explained, not clickable
  await expect(id('dub-local-pick-ar')).toBeDisabled();
  expect(await id('dub-local-unsupported-ar').textContent()).toMatch(/quality checks/);

  for (const t of TARGETS) await id(`dub-local-pick-${t}`).check();
  await id('dub-local-start').click();
  for (const t of TARGETS) await id(`dub-local-result-${t}`).waitFor({ timeout: 25 * 60 * 1000 });
  await page.screenshot({ path: path.join(OUT, 'app-dub-results.png') });
  expect(await id('dub-local-summary').textContent()).toMatch(/Music and effects outside those windows/);
  await expect(id('dub-ab-original')).toBeVisible();
  await id('dub-ab-dubbed').click();

  const hosts = [];
  for (const t of TARGETS) {
    await id(`dub-local-result-${t}`).click();
    const dl = page.waitForEvent('download', { timeout: 120000 });
    await id('dub-local-export').click();
    const file = path.join(OUT, `app-dub-${t}.mp4`);
    await (await dl).saveAs(file);
    await id('dub-local-exported').waitFor({ timeout: 30000 });
    const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
    fs.writeFileSync(path.join(OUT, `app-dub-${t}-ffprobe.json`), JSON.stringify(probe, null, 2));
    expect(probe.streams.find((s) => s.codec_type === 'video')?.codec_name).toBe('h264');
    expect(probe.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac');
    const md5 = (f) => run('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v:0', '-c', 'copy', '-f', 'md5', '-']).trim();
    expect(md5(file), 'the video stream was copied, not re-encoded').toBe(md5(SOURCE));
    run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', path.join(OUT, `app-dub-${t}.wav`)]);
    hosts.push(t);
  }
  const samples = path.join(OUT, 'app-dub-samples.json');
  fs.writeFileSync(samples, JSON.stringify(Object.fromEntries(hosts.map((t) => [t, '']))));
  // Whisper (small, CPU, local) on each dub: the language it recognises must be the target's. Agreement with a script is not asserted: the dubbed text is the translator's.
  for (const t of hosts) {
    run('node', ['scripts/speech-live/whisper-verify.mjs', OUT, 'app-dub', samples]);
    const w = JSON.parse(fs.readFileSync(path.join(OUT, 'app-dub-whisper.json'), 'utf8'));
    const heard = (w.rows.find((r) => r.lang === t)?.heard || '').toLowerCase();
    expect(heard.length, `Whisper heard speech in the ${NAMES[t] || t} dub`).toBeGreaterThan(20);
    expect(heard, 'no English left in the dub').not.toMatch(/\b(the|and|welcome|appointment)\b/);
  }
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
});
