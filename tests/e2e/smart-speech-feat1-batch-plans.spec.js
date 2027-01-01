// tests/e2e/smart-speech-feat1-batch-plans.spec.js
// ALN-032 Per-recipient alignment: the REAL batch panel (Personalization Modal > step 3 > "Batch personalized MP4 videos") makes three videos, each from its own
// recipient's words (a short, a long and a middle-length first name). Each recipient gets its OWN timing plan (read from window.__smartSpeechPlans while the
// batch runs); the plan's word times are compared with the words Whisper hears in that recipient's exported MP4, and the plans of the three recipients differ.
//   APP=http://127.0.0.1:3481 W3_SPEC=smart-speech-feat1-batch-plans W3_OUT=docs/evidence/smart-speech/feat1/batch-plans node scripts/speech-live/run-locked.mjs feat1 npx playwright test --config=playwright.w3.config.js
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, openPersonalizationModal, goToStep3, tickFeature, probeFile, heardName, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3481';
const OUT = process.env.W3_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/feat1/batch-plans');
const PROFILE = process.env.SS_PROFILE || '/tmp/ss-managed/feat1-profile';
const SCRATCH = '/tmp/claude-0/s/371114032132/scratchpad/feat1/batch';
const SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}. Call us today.';
const PEOPLE = [['Al', 'Oak Dental'], ['Bartholomew', 'Wellington Heating and Plumbing'], ['Dana', 'Maple Dental']];
test.setTimeout(60 * 60 * 1000);

test('three recipients: each batch video has its own timing plan and the plan matches the audio in its MP4', async () => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(SCRATCH, { recursive: true });
  const note = (k, v) => console.log('[feat1b]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300));
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1500, height: 1000 }, acceptDownloads: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  await ctx.addInitScript(() => {
    try { delete window.showSaveFilePicker; } catch { /* keep */ }
    const log = []; window.__planLog = log;
    window.__smartSpeechPlans = new Proxy({}, { set(t, k, v) { t[k] = v; log.push({ id: String(k), plan: JSON.parse(JSON.stringify(v)) }); if (log.length > 600) log.shift(); return true; } });
  });
  let net; const R = {};
  try {
    await disableTours(ctx); await warmDevServer(ctx, APP);
    net = watchNetwork(ctx);
    const page = await ctx.newPage();
    page.on('dialog', (d) => { d.accept().catch(() => {}); });
    page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    await tickFeature(root, 'batch-video-mp4');
    const panel = root.locator('[data-testid="batchvid-panel"]'); await panel.waitFor({ timeout: 30000 });
    const clear = panel.locator('[data-testid="batchvid-clear"]');
    if (await clear.isVisible({ timeout: 3000 }).catch(() => false)) await clear.click();
    await panel.locator('[data-testid="batchvid-provider"]').selectOption('piper');
    const csv = ['First name,Business,Email,Offer,CTA', ...PEOPLE.map(([n, b], i) => `${n},"${b}",${n.toLowerCase()}${i}@example.test,10 percent off,Call today`)].join('\n');
    await panel.locator('[data-testid="batchvid-csv-text"]').fill(csv);
    await panel.locator('[data-testid="batchvid-csv-read"]').click();
    await panel.locator('[data-testid="batchvid-mapping"]').waitFor();
    await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
    await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
    await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
    await panel.locator('[data-testid="batchvid-consent"]').check();
    await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText('3 recipients · 3 ready');
    await panel.locator('[data-testid="batchvid-approve"]').check();
    await panel.locator('[data-testid="batchvid-start"]').click();
    const t0 = Date.now(); let summary = '';
    for (;;) {
      summary = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
      if (/Finished · 3 of 3 done/.test(summary)) break;
      if (/Finished/.test(summary)) throw new Error('finished with failures: ' + (await panel.locator('[data-testid="batchvid-jobs"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500));
      const err = await panel.locator('[data-testid="batchvid-error"]').innerText({ timeout: 1000 }).catch(() => '');
      if (err) throw new Error('batch panel error: ' + err);
      if (Date.now() - t0 > 45 * 60 * 1000) throw new Error('not finished in 45 min: ' + summary);
      await page.waitForTimeout(3000);
    }
    R.summary = summary; R.batchSec = (Date.now() - t0) / 1000;
    await page.screenshot({ path: path.join(OUT, 'batch-finished.png') });
    R.plans = await page.evaluate(() => (window.__planLog || []).filter((e) => e.plan.where === 'batch').map((e) => ({ id: e.id, startSec: e.plan.startSec, source: e.plan.source, verified: e.plan.verified, words: e.plan.words, cues: e.plan.cues?.map((c) => ({ trigger: c.trigger, startSec: c.startSec, phrase: c.phrase })) })));
    R.files = [];
    for (let i = 0; i < PEOPLE.length; i++) {
      const dl = page.waitForEvent('download', { timeout: 60000 });
      await panel.locator('[data-testid="batchvid-job"]').nth(i).locator('[data-testid="batchvid-save"]').click();
      const f = path.join(SCRATCH, `r${i + 1}.mp4`); await (await dl).saveAs(f); R.files.push(f);
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ result: { ...R, files: undefined }, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
    await ctx.close().catch(() => {});
  }
  expectNoPaid(net);
  // one plan per recipient (a later plan for the same recipient replaces an earlier: keep the last of each distinct word list)
  const distinct = [];
  for (const p of R.plans) { const key = p.words.map((w) => w.w).join(' '); const at = distinct.findIndex((d) => d.key === key); if (at >= 0) distinct[at] = { key, p }; else distinct.push({ key, p }); }
  const plans = distinct.map((d) => d.p);
  expect(plans.length, 'one plan per recipient').toBe(3);
  const heardAll = [];
  for (let i = 0; i < PEOPLE.length; i++) {
    const out = path.join(SCRATCH, `cf${i + 1}`);
    fs.writeFileSync(path.join(SCRATCH, `cues${i + 1}.json`), '[]');
    execFileSync('node', ['scripts/speech-live/cue-frames.mjs', R.files[i], out, path.join(SCRATCH, `cues${i + 1}.json`)], { stdio: 'inherit', maxBuffer: 256 * 1024 * 1024 });
    const heardWords = JSON.parse(fs.readFileSync(path.join(out, 'cue-frames.json'), 'utf8')).words;
    const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    const plan = plans.find((p) => p.words.some((w) => norm(w.w) === norm(PEOPLE[i][0])));
    expect(plan, `a plan holds ${PEOPLE[i][0]}`).toBeTruthy();
    const pn = plan.words.find((w) => norm(w.w) === norm(PEOPLE[i][0]));
    const hn = heardWords.find((w) => heardName(w.word, PEOPLE[i][0], 1));
    const last = plan.words.at(-1); const hLast = heardWords.at(-1);
    const row = { recipient: PEOPLE[i][0], business: PEOPLE[i][1], planWords: plan.words.length, heardWords: heardWords.length, planNameAt: pn.s, heardNameAt: hn?.startSec ?? null, planEndsAt: last.e, heardEndsAt: hLast.endSec, planStart: plan.startSec, source: plan.source, verified: plan.verified, cues: plan.cues, transcript: JSON.parse(fs.readFileSync(path.join(out, 'cue-frames.json'), 'utf8')).transcript, probe: (({ v, a, duration }) => ({ v: v?.codec_name, a: a?.codec_name, duration }))(probeFile(R.files[i])) };
    heardAll.push(row);
    expect(heardName(row.transcript, PEOPLE[i][0], 1), `${PEOPLE[i][0]} is heard in ${PEOPLE[i][0]}'s video: ${row.transcript}`).toBe(true);
    PEOPLE.forEach(([n2], j) => { if (i !== j) expect(heardName(row.transcript, n2, 0), `video ${i + 1} must not say ${n2}`).toBe(false); });
    expect(Math.abs((plan.startSec + pn.s) - (hn?.startSec ?? 1e9)), `plan time of the name vs the audio (${PEOPLE[i][0]})`).toBeLessThan(0.5);
    expect(Math.abs((plan.startSec + last.e) - hLast.endSec), `plan end vs the audio end (${PEOPLE[i][0]})`).toBeLessThan(0.8);
    fs.rmSync(path.join(out, 'audio.wav'), { force: true });
  }
  // the plans differ: the long name pushes every later word later
  const callAt = heardAll.map((r) => r.planEndsAt);
  expect(new Set(callAt.map((x) => x.toFixed(1))).size, 'plans end at different times').toBeGreaterThan(1);
  fs.writeFileSync(path.join(OUT, 'results-compare.json'), JSON.stringify({ summary: R.summary, batchSec: R.batchSec, recipients: heardAll }, null, 2));
  for (const f of R.files) fs.rmSync(f, { force: true });
});
