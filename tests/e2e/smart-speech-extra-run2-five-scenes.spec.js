// tests/e2e/smart-speech-extra-run2-five-scenes.spec.js
//
// TST "Test D: five-scene synchronization": a video of FIVE shots (4 s each, a different colour and title) is uploaded in the REAL Personalization Modal, "Analyze video" finds
// its scenes, ONE five-sentence line is voiced (real Piper), timed (real Whisper in the browser) and added. The app places each sentence in a scene (status line and step 4 Sync
// preview). That placement is then checked against an INDEPENDENT reading of the same audio: Whisper in Node gives the time of every word, each sentence's span is found in it,
// and the scene holding most of that span (the shots are exactly 4 s long) must be the scene the app named.
//   APP=http://127.0.0.1:3631 SS_LOCK_POLL_MS=1000 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-run2-five-scenes.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, expectNoPaid, warmDevServer } from './smart-speech-helpers.js';
import { openModalStep1 } from './wave3-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3631';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/run2/five-scenes');
const SCRATCH = '/tmp/claude-0/s/371114032132/scratchpad/run2/five';
const SENTENCES = [
  'Welcome to Acme Dental, your friendly local clinic, where every visit starts with a warm hello.',
  'Our teeth whitening makes your smile noticeably brighter in just one comfortable visit.',
  'We also straighten teeth with modern clear braces that nobody notices from across the room.',
  'Missing a tooth, then ask us about our strong dental implants, built to last for many years.',
  'Contact us today to book your visit, and we will find a time that suits you this week.',
];
const LINE = SENTENCES.join(' ');
const TITLES = ['DENTAL CHAIR', 'TEETH WHITENING', 'CLEAR BRACES', 'DENTAL IMPLANTS', 'CONTACT US'];
const COLORS = ['0x1e3a8a', '0x047857', '0x9a3412', '0x6b21a8', '0x0f766e'];
const SHOT_SEC = 4;
// where the app's own analysis put the five cuts (read from the Analyze video panel, not assumed)
const boundsOf = (texts) => texts.map((t) => { const m = /(\d+):(\d+\.\d)\u2013(\d+):(\d+\.\d)/.exec(t); return m ? [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])] : null; });
test.setTimeout(75 * 60 * 1000);
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

test('Test D: five scenes, five sentences: each sentence is placed in the scene it is heard in', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(SCRATCH, { recursive: true });
  const note = (k, v) => console.log('[five]', k, typeof v === 'string' ? v.slice(0, 300) : JSON.stringify(v ?? '').slice(0, 400));
  const clip = path.join(SCRATCH, 'five-shots.mp4');
  const font = execFileSync('sh', ['-c', "fc-list | grep -i 'Inter' | head -1 | cut -d: -f1"], { encoding: 'utf8' }).trim();
  const shot = (c, t) => ['-f', 'lavfi', '-i', `color=c=${c}:s=640x360:r=24:d=${SHOT_SEC},drawtext=fontfile=${font}:text='${t}':fontsize=54:fontcolor=white:x=(w-tw)/2:y=(h-th)/2`];
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...TITLES.flatMap((t, i) => shot(COLORS[i], t)), '-filter_complex', `${TITLES.map((_, i) => `[${i}:v]`).join('')}concat=n=${TITLES.length}:v=1:a=0`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
  const R = {}; let net; const audioWav = path.join(SCRATCH, 'track.wav');
  await withBrowserLock('run2-five-scenes', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1100 }, acceptDownloads: true });
    await ctx.addInitScript(() => { const log = []; window.__planLog = log; window.__smartSpeechPlans = new Proxy({}, { set(t, k, v) { t[k] = v; log.push({ id: String(k), plan: JSON.parse(JSON.stringify(v)) }); if (log.length > 400) log.shift(); return true; } }); });
    await disableTours(ctx); await warmDevServer(ctx, APP);
    net = watchNetwork(ctx);
    const page = await ctx.newPage();
    page.on('dialog', (d) => { R.dialogs = [...(R.dialogs || []), d.message().slice(0, 160)]; d.accept(); });
    page.on('pageerror', (e) => note('PAGEERROR', String(e).slice(0, 300)));
    try {
      await openModalStep1(page, APP);
      const root = page.locator('#remix-personalization-root');
      const btn = (re) => root.getByRole('button', { name: re }).first();
      await root.locator('#guided-business-name-step1').fill('Acme Dental');
      await btn(/^continue/i).click();
      await root.getByText(/^Upload$/).first().click({ timeout: 90000 });
      await root.locator('#guided-video-upload').setInputFiles(clip);
      const panel = root.getByTestId('video-analyzer'); await panel.waitFor({ timeout: 90000 });
      if (await panel.getByTestId('va-analyze').isEnabled()) await panel.getByTestId('va-analyze').click();
      const consent = panel.getByTestId('va-consent');
      if (await consent.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) await panel.getByTestId('va-consent-yes').click();
      await panel.getByTestId('va-result').waitFor({ timeout: 10 * 60 * 1000 });
      await expect(panel.getByTestId('va-progress')).toHaveCount(0, { timeout: 20 * 60 * 1000 });
      R.scenes = await panel.getByTestId('va-scene').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 160)));
      note('scenes', R.scenes);
      await panel.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, '1-five-scenes.png') });
      expect(R.scenes.length, 'the analysis found five scenes').toBe(5);
      await panel.getByTestId('va-scene').first().getByTestId('va-speak').click();
      const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
      await modal.locator('[data-provider="piper"]').click();
      await modal.locator('[data-k="text"]').fill(LINE);
      const prevSrc = await modal.locator('audio.speech-modal__audio').evaluate((el) => el.src).catch(() => '');
      await modal.locator('[data-act="preview"]').click();
      for (const t0 = Date.now(); ;) {
        const src = await modal.locator('audio.speech-modal__audio').evaluate((el) => (el.hidden ? '' : el.src)).catch(() => '');
        if (src && src !== prevSrc) break;
        const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
        if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
        if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
        await page.waitForTimeout(1500);
      }
      await modal.locator('[data-act="verify"]').click();
      await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 10 * 60000 });
      await modal.locator('[data-act="add"]').click();
      for (let k = 0; k < 4; k++) { if (await modal.waitFor({ state: 'detached', timeout: 25000 }).then(() => true).catch(() => false)) break; await modal.locator('[data-act="add"]').click().catch(() => {}); }
      await page.waitForTimeout(2500);
      R.status = (await panel.getByTestId('va-speak-status').innerText({ timeout: 30000 })).replace(/\s+/g, ' ');
      note('status', R.status);
      await panel.getByTestId('va-speak-status').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, '2-status.png') });
      for (let i = 0; i < 3; i++) { const c = btn(/^continue/i); if (await c.isVisible().catch(() => false)) await c.click().catch(() => {}); await page.waitForTimeout(1500); if (await btn(/approve this personalization/i).isVisible().catch(() => false)) break; }
      await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
      const t = root.locator('[data-testid="audio-toggle-panel"]').first(); await t.scrollIntoViewIfNeeded().catch(() => {});
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
      const sp = root.locator('[data-testid="sync-preview"]').first(); await sp.waitFor({ timeout: 30000 }); await sp.scrollIntoViewIfNeeded();
      R.sync = await sp.evaluate((el) => ({ sentences: [...el.querySelectorAll('[data-testid="sync-sentence-row"]')].map((e) => ({ sentence: Number(e.dataset.sentence), scene: e.dataset.scene, straddles: e.dataset.straddles, text: e.textContent.replace(/\s+/g, ' ') })) }));
      note('sync', R.sync);
      await page.screenshot({ path: path.join(OUT, '3-sync-preview.png') });
      R.plan = await page.evaluate(() => (window.__planLog || []).filter((e) => e.plan.where === 'sync-preview').map((e) => ({ startSec: e.plan.startSec, scenes: e.plan.scenes })).pop());
      // the voiceover's own audio file, as the app holds it
      const url = await sp.getAttribute('data-audio-url');
      const b64 = await page.evaluate(async (u) => { const blob = await (await fetch(u)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); }, url);
      fs.writeFileSync(audioWav, Buffer.from(b64, 'base64'));
      R.trackStartSec = Number(await sp.evaluate((e) => e.closest('[data-testid="audio-track"]')?.querySelector('[data-testid^="audio-start-"]')?.value ?? 0).catch(() => 0)) || 0;
    } finally {
      fs.writeFileSync(path.join(OUT, 'app-results.json'), JSON.stringify({ ...R, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
      await ctx.close().catch(() => {});
    }
  });
  expectNoPaid(net);

  // ---- independent reading of the audio ----
  const wt = path.join(OUT, 'whisper-word-times.json');
  execFileSync('node', ['scripts/speech-live/word-times.mjs', audioWav, wt], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' }, maxBuffer: 256 * 1024 * 1024 });
  const heard = JSON.parse(fs.readFileSync(wt, 'utf8')).words;
  // match the script's words, in order, to the heard words (a word Whisper wrote differently is skipped)
  const scriptWords = SENTENCES.map((s) => s.split(/\s+/).map(norm).filter(Boolean));
  let at = 0; const spans = [];
  scriptWords.forEach((ws, i) => {
    let first = null, last = null;
    for (const w of ws) { const j = heard.findIndex((h, k) => k >= at && norm(h.word) === w && k <= at + 4); if (j >= 0) { first ??= heard[j]; last = heard[j]; at = j + 1; } }
    spans.push({ sentence: i + 1, text: SENTENCES[i], startSec: first?.startSec ?? null, endSec: last?.endSec ?? null });
  });
  const start0 = R.plan?.startSec ?? 0;
  const bounds = boundsOf(R.scenes);
  expect(bounds.every(Boolean), 'the five scenes have times').toBe(true);
  // the scene holding most of the sentence's audio span, and how much of it (a sentence that runs across a cut is ambiguous)
  const overlapOf = (s0, e0) => bounds.map(([a, b]) => Math.max(0, Math.min(e0 + start0, b) - Math.max(s0 + start0, a)));
  const rows = spans.map((sp) => {
    if (sp.startSec === null) return { ...sp, expectedScene: null, app: null };
    const ov = overlapOf(sp.startSec, sp.endSec); const total = ov.reduce((x, y) => x + y, 0) || 1;
    const best = ov.indexOf(Math.max(...ov)) + 1; const share = Math.max(...ov) / total;
    const accept = ov.map((v, k) => (v / total >= 0.25 ? `scene-${k + 1}` : null)).filter(Boolean);
    return { ...sp, expectedScene: best, bestShare: Number(share.toFixed(2)), acceptableScenes: accept, app: R.sync.sentences.find((x) => x.sentence === sp.sentence - 1)?.scene ?? null, appText: R.sync.sentences.find((x) => x.sentence === sp.sentence - 1)?.text ?? null };
  });
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ scenesFound: R.scenes, bounds, status: R.status, trackStartSec: start0, rows }, null, 2));
  note('rows', rows);
  expect(R.sync.sentences.length, 'five sentences').toBe(5);
  rows.forEach((r) => { expect(r.expectedScene, `sentence ${r.sentence} was found in the audio`).not.toBeNull(); expect(r.acceptableScenes, `sentence ${r.sentence}: the app says ${r.app}; the audio is in ${r.acceptableScenes}`).toContain(r.app); });
  expect(new Set(rows.map((r) => r.app)).size, 'the sentences are heard over at least four different scenes').toBeGreaterThanOrEqual(4);
  fs.rmSync(audioWav, { force: true });
});
