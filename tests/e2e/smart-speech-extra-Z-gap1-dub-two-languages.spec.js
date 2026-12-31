// tests/e2e/smart-speech-extra-Z-gap1-dub-two-languages.spec.js
//
// DUB-021: ONE video dubbed into TWO target languages (es + fr) in ONE batch through the REAL Personalization Modal (step 3 > Spoken personalization > "Dub into other languages"):
// an English MP4 with real speech -> Whisper transcript -> OPUS-MT translation -> Spanish Piper voice -> downloaded dubbed MP4 ->
// ffprobe -> Whisper hears Spanish. Nothing mocked; a paid inference host on the network fails the test.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, run, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/gap1/dub-two-languages');
// the English narration video that the real-app Smart Speech spec produced earlier (Piper, 12 s, 1080x1080 H.264 + AAC)
const SOURCE = path.join(process.cwd(), 'docs/evidence/smart-speech/real-app/real-app-smart-speech.mp4');
test.setTimeout(60 * 60 * 1000);

test('DUB-021: one English MP4 -> Spanish and French in one batch; each exported MP4 has its own language', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[dub2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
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

  for (const c of ['es', 'fr']) await panel.locator(`[data-testid="dub-local-pick-${c}"]`).check();
  const t1 = Date.now();
  await panel.locator('[data-testid="dub-local-start"]').click();
  await wait(panel.locator('[data-testid="dub-local-results"]'), 'dub', 40 * 60 * 1000);
  const failed = await panel.locator('[data-testid^="dub-local-failed-"]').allInnerTexts();
  expect(failed, 'no language failed').toEqual([]);
  const dubSec = (Date.now() - t1) / 1000;
  note('dubbed both in one run', { dubSec, summary: await panel.locator('[data-testid="dub-local-summary"]').innerText() });
  const md5 = (f) => run('sh', ['-c', `ffmpeg -v error -i ${JSON.stringify(f)} -map 0:v -c copy -f md5 - `]).trim();
  const items = []; const per = {};
  for (const c of ['es', 'fr']) {
    await panel.locator(`[data-testid="dub-local-result-${c}"]`).click();
    await page.waitForTimeout(500);
    const segRows = await panel.locator('[data-testid="dub-local-seg-row"]').allInnerTexts();
    const lines = segRows.map((r) => r.split(' · ').slice(2).join(' · ').split('\n')[0].trim());
    await page.screenshot({ path: path.join(OUT, `dub-${c}-panel.png`) });
    const dl = page.waitForEvent('download', { timeout: 5 * 60 * 1000 });
    await panel.locator('[data-testid="dub-local-export"]').click();
    const d = await dl;
    const file = path.join(OUT, `dub-${c}.mp4`);
    await d.saveAs(file);
    await panel.locator('[data-testid="dub-local-exported"]').waitFor({ timeout: 60000 });
    const p = probeFile(file); const vol = volume(file);
    note(`probe ${c}`, { v: `${p.v?.codec_name} ${p.v?.width}x${p.v?.height}`, a: p.a?.codec_name, duration: p.duration, ...vol });
    expect(p.v?.codec_name).toBe('h264'); expect(p.a?.codec_name).toBe('aac');
    expect(p.duration).toBeGreaterThan(8);
    expect(vol.mean, `${c} audible`).toBeGreaterThan(-50);
    fs.writeFileSync(path.join(OUT, `dub-${c}.ffprobe.json`), JSON.stringify({ video: p.v, audio: p.a, duration: p.duration, volume: vol }, null, 2));
    per[c] = { lines, probe: { v: p.v?.codec_name, a: p.a?.codec_name, w: p.v?.width, h: p.v?.height, duration: p.duration }, vol, videoStreamCopied: md5(file) === md5(SOURCE) };
    items.push({ id: c, file, text: lines.join(' '), lang: c });
  }
  const rows = whisperFiles(OUT, 'dub2', items);
  for (const row of rows) { per[row.id].whisper = row; note(`whisper ${row.id}`, row); }
  const es = rows.find((r) => r.id === 'es').heard.toLowerCase(); const fr = rows.find((r) => r.id === 'fr').heard.toLowerCase();
  expect(es, 'Spanish file is Spanish, not English or French').not.toMatch(/\b(welcome|schedule|appointment|bienvenue|rendez-vous|nous)\b/);
  expect(es).toMatch(/\b(hola|bienvenid|cita|programa|agenda|hoy|dental|sarah)/);
  expect(fr, 'French file is French, not English or Spanish').not.toMatch(/\b(welcome|schedule|appointment|bienvenidos|cita|hoy)\b/);
  expect(fr).toMatch(/\b(bonjour|bienvenue|rendez|aujourd|dentaire|sarah|cabinet|visite|vous|notre|pour)/);
  for (const r of rows) expect(r.similarity, `${r.id} agrees with its translated lines: ${r.heard}`).toBeGreaterThan(0.5);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ analyzeSec, dubSec, segTexts, perLanguage: per }, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  expectNoPaid(net);
  await ctx.close();
});
