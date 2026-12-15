// tests/e2e/smart-speech-extra-B-dub.spec.js
//
// Free local dubbing through the REAL Personalization Modal (step 3 > Spoken personalization > "Dub into other languages"):
// an English MP4 with real speech -> Whisper transcript -> OPUS-MT translation -> Spanish Piper voice -> downloaded dubbed MP4 ->
// ffprobe -> Whisper hears Spanish. Nothing mocked; a paid inference host on the network fails the test.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, run } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/real-app-extra/B-dub');
// the English narration video that the real-app Smart Speech spec produced earlier (Piper, 12 s, 1080x1080 H.264 + AAC)
const SOURCE = path.join(process.cwd(), 'docs/evidence/smart-speech/real-app/real-app-smart-speech.mp4');
test.setTimeout(60 * 60 * 1000);

test('B: dub an English MP4 into Spanish in the real modal; the exported MP4 is Spanish speech', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[B]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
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

  const dl = page.waitForEvent('download', { timeout: 5 * 60 * 1000 });
  await panel.locator('[data-testid="dub-local-export"]').click();
  const d = await dl;
  const file = path.join(OUT, 'dub-es.mp4');
  await d.saveAs(file);
  await panel.locator('[data-testid="dub-local-exported"]').waitFor({ timeout: 60000 });
  note('export message', await panel.locator('[data-testid="dub-local-exported"]').innerText());
  const p = probeFile(file); const vol = volume(file);
  note('probe', { v: `${p.v?.codec_name} ${p.v?.width}x${p.v?.height}`, a: p.a?.codec_name, duration: p.duration, ...vol });
  expect(p.v?.codec_name).toBe('h264'); expect(p.a?.codec_name).toBe('aac');
  expect(p.duration).toBeGreaterThan(8);
  expect(vol.mean, 'audible').toBeGreaterThan(-50); expect(vol.max).toBeLessThan(-0.05);
  // the picture is the original's (video stream copied): the stream hashes are equal
  const md5 = (f) => run('sh', ['-c', `ffmpeg -v error -i ${JSON.stringify(f)} -map 0:v -c copy -f md5 - `]).trim();
  const same = md5(file) === md5(SOURCE);
  note('video stream identical to the source', same);
  fs.writeFileSync(path.join(OUT, 'video-stream-md5.txt'), `${md5(SOURCE)} source\n${md5(file)} dub\n`);

  const expected = spanishLines.join(' ');
  const [row] = whisperFiles(OUT, 'dub', [{ id: 'es', file, text: expected, lang: 'es' }]);
  note('whisper (es)', row);
  const heard = row.heard.toLowerCase();
  expect(heard, 'Spanish, not English').not.toMatch(/\b(welcome|schedule|appointment|today)\b/);
  expect(heard).toMatch(/\b(hola|bienvenid|cita|programa|agenda|hoy|dental|sarah)/);
  expect(row.similarity, `Whisper (es) agrees with the translated lines: ${row.heard}`).toBeGreaterThan(0.5);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ analyzeSec, dubSec, segTexts, spanishLines, summary, timing, probe: { v: p.v, a: p.a, duration: p.duration }, vol, videoStreamCopied: same, whisper: row }, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  await ctx.close();
});
