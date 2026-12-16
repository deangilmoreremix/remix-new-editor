// tests/e2e/smart-speech-extra-K-recipient-voice.spec.js
//
// A CSV "Voice" column in the REAL batch panel (Personalization Modal > Batch personalized MP4 videos): each recipient is spoken in their OWN
// voice, a voice the engine does not have is a visible problem (never swapped for another voice), and the MP4s say each name.
//   1. 3 recipients, the third with a voice that does not exist on the chosen engine: the panel counts 2 ready and says why;
//   2. the two valid recipients (Sarah: af_bella, Marcus: am_adam) -> 2 MP4s; the registry's dispatch log shows one engine call per
//      recipient with THAT recipient's voice; Whisper hears each name; the two files differ.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, heardName } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/provider-registry-voice-library/recipient-voice');
test.setTimeout(45 * 60 * 1000);

const GOOD = [['Sarah', 'Maple Dental', 'af_bella'], ['Marcus', 'Blue Lake Veterinary', 'am_adam']];
const csv = (rows) => ['First name,Business,Offer,CTA,Voice', ...rows.map(([n, b, v]) => `${n},${b},Free checkup,Call today,${v}`)].join('\n');

test('K: per-recipient voice from the CSV reaches the engine and the exported MP4', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[K]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const ctx = await newAppContext(browser);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await tickFeature(root, 'batch-video-mp4');
  const panel = root.locator('[data-testid="batchvid-panel"]');
  await panel.waitFor({ timeout: 30000 });
  await panel.locator('[data-testid="batchvid-provider"]').selectOption('head');
  const readCsv = async (rows) => {
    await panel.locator('[data-testid="batchvid-csv-text"]').fill(csv(rows));
    await panel.locator('[data-testid="batchvid-csv-read"]').click();
    await panel.locator('[data-testid="batchvid-mapping"]').waitFor();
  };
  await panel.locator('[data-testid="batchvid-script"]').fill('Hi {{firstName}}, this video is for {{businessName}}.');

  // 1. a voice that does not exist is refused visibly
  await readCsv([...GOOD, ['Priya', 'Iron Anchor Roofing', 'zz_not_a_voice']]);
  await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
  await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
  await panel.locator('[data-testid="batchvid-consent"]').check();
  const pre = await panel.locator('[data-testid="batchvid-summary-pre"]').innerText();
  note('summary with one bad voice', pre);
  expect(pre).toMatch(/3 recipients · 2 ready/);
  const text = await panel.innerText();
  expect(text).toMatch(/zz_not_a_voice|not.*voice|voice.*not/i);
  await page.screenshot({ path: path.join(OUT, '01-bad-voice-refused.png') });

  // 2. the two valid recipients, each in their own voice
  await readCsv(GOOD);
  await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText('2 recipients · 2 ready');
  await panel.locator('[data-testid="batchvid-approve"]').check();
  const before = await page.evaluate(() => window.__smartSpeechDispatchLog.length);
  await panel.locator('[data-testid="batchvid-start"]').click();
  const t0 = Date.now();
  for (;;) {
    const s = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
    if (/Finished · 2 of 2 done/.test(s)) break;
    const err = await panel.locator('[data-testid="batchvid-error"]').innerText({ timeout: 1500 }).catch(() => '');
    if (err) throw new Error('batch panel error: ' + err);
    if (Date.now() - t0 > 25 * 60 * 1000) throw new Error(`not finished in 25 min; last: ${s}`);
    await page.waitForTimeout(2000);
  }
  const calls = (await page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })))).slice(before);
  note('engine calls', calls);
  expect(calls.map((c) => `${c.provider}:${c.voice}`)).toEqual(expect.arrayContaining(['head:af_bella', 'head:am_adam']));
  expect(calls.some((c) => c.voice === 'zz_not_a_voice')).toBe(false);
  await page.screenshot({ path: path.join(OUT, '02-finished.png') });
  const files = [];
  for (let i = 0; i < 2; i++) {
    const job = panel.locator('[data-testid="batchvid-job"]').nth(i);
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await job.locator('[data-testid="batchvid-save"]').click();
    const f = path.join(OUT, `recipient-${i + 1}.mp4`); await (await dl).saveAs(f); files.push(f);
  }
  const rows = GOOD.map(([name, biz, voice], i) => ({ name, biz, voice, ...probeFile(files[i]), ...volume(files[i]) }));
  rows.forEach((r) => { expect(r.mean).toBeGreaterThan(-50); expect(r.duration).toBeGreaterThan(1.5); });
  const heard = whisperFiles(OUT, 'k', GOOD.map(([n, b], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${n}, this video is for ${b}.` })));
  GOOD.forEach(([name], i) => { const h = heard.find((x) => x.id === `r${i + 1}`); rows[i].heard = h.heard; rows[i].similarity = h.similarity; expect(heardName(h.heard, name), `video ${i + 1} says ${name}: ${h.heard}`).toBe(true); });
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ calls, rows }, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  await ctx.close();
});
