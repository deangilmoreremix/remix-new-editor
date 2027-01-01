// tests/e2e/smart-speech-extra-S-engines-batch.spec.js
//
// Batch generation per free engine through the REAL batch panel (Personalization Modal > step 3 > "Batch personalized MP4 videos"), nothing mocked:
//   ENGINE=local  Kokoro      (ENG-021)      ENGINE=multi  Supertonic (ENG-051)      ENGINE=piper  Piper (ENG-086, also ENG-085: tokens spoken per recipient)
// Two recipients are read from CSV text, the panel's voice engine is switched to the engine under test, the batch runs, each MP4 is downloaded,
// ffprobe + Whisper confirm each recipient's own name and business were spoken, and the manifest names the engine, voice and speech key.
//   APP=http://127.0.0.1:3431 ENGINE=multi SS_OUT=<scratch dir for the MP4s> node scripts/speech-live/run-locked.mjs engines-batch npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-S-engines-batch.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, heardName, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3431';
const ENGINE = process.env.ENGINE || 'multi';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/engines-batch', ENGINE);
const EV = path.join(process.cwd(), 'docs/evidence/smart-speech/engines');
const SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}.';
const PEOPLE = [['Sarah', 'Maple Dental'], ['Marcus', 'Iron Anchor Roofing']];
test.setTimeout(60 * 60 * 1000);

test(`batch generation with the ${ENGINE} engine`, async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(EV, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[engines-batch]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { delete window.showSaveFilePicker; } catch { /* keep */ } });
  await disableTours(ctx); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  page.on('dialog', (d) => { d.accept().catch(() => {}); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await tickFeature(root, 'batch-video-mp4');
  const panel = root.locator('[data-testid="batchvid-panel"]'); await panel.waitFor({ timeout: 30000 });
  const clear = panel.locator('[data-testid="batchvid-clear"]');
  if (await clear.isVisible({ timeout: 3000 }).catch(() => false)) await clear.click();
  const sel = panel.locator('[data-testid="batchvid-provider"]');
  const options = await sel.locator('option').evaluateAll((o) => o.map((x) => ({ value: x.value, label: x.textContent })));
  note('engines offered by the batch panel', options);
  await sel.selectOption(ENGINE);
  const voice = await panel.locator('[data-testid="batchvid-voice"]').inputValue();
  note('engine and voice', { engine: ENGINE, voice, label: options.find((o) => o.value === ENGINE)?.label });
  const csv = ['First name,Business,Email,Offer,CTA', ...PEOPLE.map(([n, b], i) => `${n},"${b}",${n.toLowerCase()}${i}@example.test,10 percent off,Call today`)].join('\n');
  await panel.locator('[data-testid="batchvid-csv-text"]').fill(csv);
  await panel.locator('[data-testid="batchvid-csv-read"]').click();
  await panel.locator('[data-testid="batchvid-mapping"]').waitFor();
  await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
  await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
  await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
  await panel.locator('[data-testid="batchvid-consent"]').check();
  await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText('2 recipients · 2 ready');
  await panel.locator('[data-testid="batchvid-approve"]').check();
  await panel.locator('[data-testid="batchvid-start"]').click();
  const t0 = Date.now(); let summary = '';
  for (;;) {
    summary = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
    if (/Finished · 2 of 2 done/.test(summary)) break;
    if (/Finished/.test(summary)) throw new Error('finished with failures: ' + (await panel.locator('[data-testid="batchvid-jobs"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500));
    const err = await panel.locator('[data-testid="batchvid-error"]').innerText({ timeout: 1000 }).catch(() => '');
    if (err) throw new Error('batch panel error: ' + err);
    if (Date.now() - t0 > 45 * 60 * 1000) throw new Error('not finished in 45 min: ' + summary);
    await page.waitForTimeout(3000);
  }
  const batchSec = (Date.now() - t0) / 1000;
  note('finished', { summary, batchSec });
  await page.screenshot({ path: path.join(EV, `batch-${ENGINE}-finished.png`) });
  const dm = page.waitForEvent('download', { timeout: 60000 });
  await panel.locator('[data-testid="batchvid-manifest"]').click();
  const mf = path.join(OUT, 'manifest.json'); await (await dm).saveAs(mf);
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  const files = [];
  for (let i = 0; i < PEOPLE.length; i++) {
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await panel.locator('[data-testid="batchvid-job"]').nth(i).locator('[data-testid="batchvid-save"]').click();
    const f = path.join(OUT, `v${i + 1}.mp4`); await (await dl).saveAs(f); files.push(f);
  }
  const probes = files.map((f) => { const p = probeFile(f); const v = volume(f); return { file: path.basename(f), video: p.v?.codec_name, audio: p.a?.codec_name, duration: p.duration, size: `${p.v?.width}x${p.v?.height}`, meanDb: v.mean }; });
  probes.forEach((p) => { expect(p.video).toBe('h264'); expect(p.audio).toBe('aac'); expect(p.meanDb).toBeGreaterThan(-50); });
  const heard = whisperFiles(OUT, `eb-${ENGINE}`, PEOPLE.map(([n, b], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${n}, this video is for ${b}.` })));
  PEOPLE.forEach(([n], i) => {
    expect(heardName(heard[i].heard, n), `${n}: "${heard[i].heard}"`).toBe(true);
    PEOPLE.forEach(([n2], j) => { if (i !== j) expect(heardName(heard[i].heard, n2, 0), `video ${i + 1} must not say ${n2}`).toBe(false); });
  });
  const items = manifest.items.map((it) => ({ recipientId: it.recipientId, provider: it.provider, voice: it.voice, language: it.language, speed: it.speed, spokenText: it.spokenText, modelRevision: it.modelRevision, speechKey: String(it.speechKey).slice(0, 16), speechCacheHit: it.speechCacheHit, speechSec: it.speechSec, qaOk: it.qa?.ok }));
  expect(items.length).toBe(2);
  items.forEach((it, i) => { expect(it.provider).toBe(ENGINE); expect(it.spokenText).toContain(PEOPLE[i][0]); expect(it.spokenText).toContain(PEOPLE[i][1]); expect(it.spokenText).not.toMatch(/\{\{/); });
  expect(new Set(manifest.items.map((i) => i.speechKey)).size, 'one speech key per recipient').toBe(2);
  expectNoPaid(net);
  const result = { engine: ENGINE, engineLabel: options.find((o) => o.value === ENGINE)?.label, voice, summary, batchSec, items, probes, whisper: heard.map((h) => ({ id: h.id, heard: h.heard, similarity: h.similarity })), hosts: [...net.seen].sort(), paid: net.paid, config: manifest.config };
  fs.writeFileSync(path.join(EV, `batch-${ENGINE}.json`), JSON.stringify(result, null, 2));
  await ctx.close();
});
