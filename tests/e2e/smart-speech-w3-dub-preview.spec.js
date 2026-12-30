// tests/e2e/smart-speech-w3-dub-preview.spec.js
//
// Preview original / preview dubbed / compare the two audio tracks (the A/B player under the dub results) after a REAL dub (Whisper -> OPUS-MT -> Piper es):
// an English MP4 with real speech -> Whisper transcript -> OPUS-MT translation -> Spanish Piper voice -> downloaded dubbed MP4 ->
// ffprobe -> Whisper hears Spanish. Nothing mocked; a paid inference host on the network fails the test.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, run, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-qa-batch-tests/dub-preview');
// the English narration video that the real-app Smart Speech spec produced earlier (Piper, 12 s, 1080x1080 H.264 + AAC)
const SOURCE = path.join(process.cwd(), 'docs/evidence/smart-speech/real-app/real-app-smart-speech.mp4');
test.setTimeout(60 * 60 * 1000);

test('W: after dubbing in the real modal, A: Original / B: Dubbed switch the sound that plays on the same picture, and the two tracks can be compared', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[DUBAB]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  page.on('request', (r) => { if (/huggingface|\.onnx|\.wasm|jsdelivr/.test(r.url())) net.seen.add('model:' + new URL(r.url()).host); });
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  note('step 3');
  await tickFeature(root, 'spoken-variables');
  note('ticked spoken-variables');
  const toggle = root.locator('[data-testid="dub-local-toggle"]');
  await toggle.waitFor({ timeout: 30000 });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  const panel = root.locator('[data-testid="dub-local-panel"]');
  note('dub panel open');
  await panel.locator('[data-testid="dub-local-file"]').setInputFiles(SOURCE);
  await expect(panel.locator('[data-testid="dub-local-video"]')).toContainText('real-app-smart-speech.mp4');
  await panel.locator('[data-testid="dub-local-from"]').selectOption('en');
  await panel.locator('[data-testid="dub-local-agree"]').check();
  await page.screenshot({ path: path.join(OUT, 'b1-before-analyze.png') });
  const t0 = Date.now();
  await panel.locator('[data-testid="dub-local-analyze"]').click();
  const wait = async (loc, what, ms) => {
    const t = Date.now();
    for (;;) {
      if (await loc.isVisible().catch(() => false)) return;
      const err = await panel.locator('[data-testid="dub-local-error"]').innerText().catch(() => '');
      if (err) throw new Error(`${what}: panel error: ${err}`);
      if (Date.now() - t > ms) throw new Error(`${what}: timeout; busy: ${await panel.locator('[data-testid="dub-local-busy"]').innerText().catch(() => '')}`);
      if (Math.floor((Date.now() - t) / 30000) !== Math.floor((Date.now() - t - 1000) / 30000)) note('waiting ' + what, await panel.locator('[data-testid="dub-local-busy"]').innerText().catch(() => ''));
      await page.waitForTimeout(1000);
    }
  };
  await wait(panel.locator('[data-testid="dub-local-segments"]'), 'analyze', 20 * 60 * 1000);
  const analyzeSec = (Date.now() - t0) / 1000;
  const segTexts = await panel.locator('[data-testid="dub-local-segment-text"]').evaluateAll((els) => els.map((e) => e.value));
  note('speech found', { analyzeSec, segTexts });
  expect(segTexts.join(' ').toLowerCase()).toContain('sarah');
  await page.screenshot({ path: path.join(OUT, 'b2-analyzed.png') });

  await panel.locator('[data-testid="dub-local-pick-es"]').check();
  const t1 = Date.now();
  await panel.locator('[data-testid="dub-local-start"]').click();
  await wait(panel.locator('[data-testid="dub-local-results"]'), 'dub', 25 * 60 * 1000);
  const failed = await panel.locator('[data-testid^="dub-local-failed-"]').allInnerTexts();
  expect(failed, 'no language failed').toEqual([]);
  const dubSec = (Date.now() - t1) / 1000;
  const segRows = await panel.locator('[data-testid="dub-local-seg-row"]').allInnerTexts();
  const spanishLines = segRows.map((r) => r.split(' · ').slice(2).join(' · ').trim());
  const summary = await panel.locator('[data-testid="dub-local-summary"]').innerText();
  const timing = await panel.locator('[data-testid="dub-local-timing"]').innerText();
  note('dubbed', { dubSec, summary, timing, spanishLines });
  await page.screenshot({ path: path.join(OUT, 'b3-dubbed.png') });

  // ---- A/B preview, driven with real clicks; state read from the real <video> and <audio> elements ----
  const ab = panel.locator('[data-testid="dub-ab"]'); await ab.scrollIntoViewIfNeeded(); await ab.waitFor({ timeout: 30000 });
  const state = () => page.evaluate(() => { const v = document.querySelector('[data-testid="dub-ab-video"]'); const a = document.querySelector('[data-testid="dub-ab-audio"]'); return { vSrc: (v.currentSrc || v.src || '').slice(0, 40), aSrc: (a.currentSrc || a.src || '').slice(0, 40), vMuted: v.muted, vVol: v.volume, aMuted: a.muted, aVol: a.volume, vPaused: v.paused, aPaused: a.paused, vTime: Number(v.currentTime.toFixed(2)), aTime: Number(a.currentTime.toFixed(2)), aDur: Number((a.duration || 0).toFixed(2)), vDur: Number((v.duration || 0).toFixed(2)) }; });
  await page.screenshot({ path: path.join(OUT, 'w1-ab-before.png') });
  const play = async () => { await page.evaluate(() => { const v = document.querySelector('[data-testid="dub-ab-video"]'); return v.play(); }); await page.waitForTimeout(2500); };
  const pause = () => page.evaluate(() => document.querySelector('[data-testid="dub-ab-video"]').pause());
  await ab.locator('[data-testid="dub-ab-original"]').click();
  await expect(ab.locator('[data-testid="dub-ab-original"]')).toHaveAttribute('aria-pressed', 'true');
  await play(); const orig = await state(); note('original playing', orig); await page.screenshot({ path: path.join(OUT, 'w2-ab-original.png') }); await pause();
  await ab.locator('[data-testid="dub-ab-dubbed"]').click();
  await expect(ab.locator('[data-testid="dub-ab-dubbed"]')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => { const v = document.querySelector('[data-testid="dub-ab-video"]'); v.currentTime = 0; });
  await play(); const dub = await state(); note('dubbed playing', dub); await page.screenshot({ path: path.join(OUT, 'w3-ab-dubbed.png') });
  // same picture and position: one <video> element in both; the dubbed element plays in step with it
  expect(orig.vPaused, 'the picture plays in Original').toBe(false); expect(orig.vTime).toBeGreaterThan(1);
  expect(dub.vPaused, 'the picture plays in Dubbed').toBe(false); expect(dub.vTime).toBeGreaterThan(1);
  expect(orig.vSrc, 'same picture file in both').toBe(dub.vSrc);
  expect(dub.aPaused, 'the dubbed audio element is playing in Dubbed').toBe(false);
  expect(Math.abs(dub.aTime - dub.vTime), 'dubbed audio stays within 0.3 s of the picture').toBeLessThan(0.3);
  // what is audible switches: original = the video's own sound on, dub off; dubbed = the dub on, the video's own sound off
  expect(orig.vMuted || orig.vVol === 0, 'in Original the video sound is audible').toBe(false);
  expect(dub.vMuted || dub.vVol === 0, 'in Dubbed the original sound is silenced').toBe(true);
  expect(dub.aMuted || dub.aVol === 0, 'in Dubbed the dub is audible').toBe(false);
  expect(orig.aMuted || orig.aVol === 0 || orig.aPaused, 'in Original the dub is silent').toBe(true);
  // compare: switch while playing; the position carries over (no restart)
  await ab.locator('[data-testid="dub-ab-original"]').click(); await page.waitForTimeout(800);
  const back = await state(); note('switched back while playing', back);
  expect(back.vTime, 'position carried over when switching').toBeGreaterThanOrEqual(dub.vTime - 0.2);
  await pause();
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ analyzeSec, dubSec, spanishLines, summary, original: orig, dubbed: dub, switchedBack: back }, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expectNoPaid(net);
  await ctx.close();
});
