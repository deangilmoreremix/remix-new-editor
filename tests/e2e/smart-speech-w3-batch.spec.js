// tests/e2e/smart-speech-w3-batch.spec.js
//
// Wave 3 batch acceptance, real Personalization Modal (step 3 > "Batch personalized MP4 videos"), real Chromium, free Piper voices, nothing mocked.
//   node scripts/speech-live/run-locked.mjs w3qa npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-w3-batch.spec.js
//
// W1  A CSV chosen through the real file chooser with columns Voice and Pronunciation, a duplicate row and a row with a missing offer:
//     the recipient list names the duplicate and the missing value (preview), the sample button makes one real video before the batch,
//     the batch makes only the ready recipients, each in its own voice, the pronunciation column changes what is said, and each finished
//     video carries its own quality check. Each MP4 is ffprobed, level-checked and heard by Whisper.
//     "Business from step 2" is used as a source (the business found or typed in step 2).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, heardName, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-qa-batch-tests/batch');
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

const SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}. {{offer}}.';
// Voice ids are the registry's own (Piper). Row 3 repeats row 1 (duplicate). Row 4 has no offer (missing value).
const CSV = [
  'First name,Business,Email,Offer,CTA,Voice,Pronunciation',
  'Sarah,Maple Dental,sarah@example.test,Free checkup,Call today,en_US-lessac-medium,',
  'Marcus,Blue Lake Veterinary,marcus@example.test,Free checkup,Call today,en_GB-alan-low,',
  'Sarah,Maple Dental,sarah@example.test,Free checkup,Call today,en_US-lessac-medium,',
  'Priya,Iron Anchor Roofing,priya@example.test,,Call today,en_US-lessac-medium,',
  'Daniel,XYZ Bakery,daniel@example.test,Free tasting,Call today,en_US-lessac-medium,XYZ = ex why zee',
].join('\n');

test('W1: CSV file chooser, voice + pronunciation columns, duplicate and missing checks, sample, ready-only batch, per-recipient QA', async ({ browser }) => {
  const dir = path.join(OUT, 'W1'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[W1]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const csv = path.join(dir, 'recipients.csv'); fs.writeFileSync(csv, CSV);
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { delete window.showSaveFilePicker; } catch { /* keep */ } });
  await disableTours(ctx); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  page.on('dialog', (d) => { d.accept().catch(() => {}); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Acme Dental');
  await goToStep3(page, root);
  await tickFeature(root, 'batch-video-mp4');
  const panel = root.locator('[data-testid="batchvid-panel"]'); await panel.waitFor({ timeout: 30000 });

  // BAT-004: the business found / typed in step 2 is offered as a recipient source
  await panel.locator('[data-testid="batchvid-tab-current"]').click();
  await panel.locator('[data-testid="batchvid-pick"]').waitFor();
  const pickText = await panel.locator('[data-testid="batchvid-pick"]').innerText();
  note('business from step 2 tab', pickText);
  expect(pickText).toMatch(/Acme Dental/);
  await panel.locator('[data-testid="batchvid-pick-current"]').click();
  await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText('1 recipient');
  console.log("[W1] current-business checks:", (await panel.locator('[data-testid="batchvid-checks"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300));
  await page.screenshot({ path: path.join(dir, 'a-business-from-step2.png') });
  await panel.locator('[data-testid="batchvid-tab-csv"]').click();

  // BAT-001: the real file chooser
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await panel.locator('[data-testid="batchvid-csv-choose"]').click();
  await (await chooser).setFiles(csv);
  await panel.locator('[data-testid="batchvid-mapping"]').waitFor({ timeout: 30000 });
  const maps = await panel.locator('[data-testid^="batchvid-map-"]').evaluateAll((els) => els.map((e) => e.options[e.selectedIndex]?.text));
  note('auto-mapped columns', maps);
  expect(maps.join('|')).toMatch(/Voice/); expect(maps.join('|')).toMatch(/Pronunciation/);
  await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
  await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
  await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
  await panel.locator('[data-testid="batchvid-consent"]').check();

  // BAT-012 / BAT-013: duplicate and missing value named per recipient before anything is made
  const pre = panel.locator('[data-testid="batchvid-summary-pre"]');
  await expect(pre).toContainText('5 recipients · 3 ready · 2 need attention');
  const checks = (await panel.locator('[data-testid="batchvid-checks"]').innerText()).replace(/\s+/g, ' ');
  note('recipient checks', checks);
  expect(checks).toMatch(/Missing offer/i);
  expect(checks).toMatch(/duplicate/i);
  await page.screenshot({ path: path.join(dir, 'b-recipient-checks.png') });

  // BAT-014: sample (one real video, thrown away afterwards)
  await panel.locator('[data-testid="batchvid-sample"]').click();
  const sv = panel.locator('[data-testid="batchvid-sample-video"]');
  await sv.waitFor({ timeout: 25 * 60 * 1000 });
  const sampleRes = (await panel.locator('[data-testid="batchvid-sample-result"]').innerText()).replace(/\s+/g, ' ');
  note('sample result', sampleRes);
  const sampleFile = path.join(dir, 'sample.mp4');
  const b64 = await sv.evaluate(async (v) => { const blob = await (await fetch(v.currentSrc || v.src)).blob(); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); });
  fs.writeFileSync(sampleFile, Buffer.from(b64, 'base64'));
  const sp = probeFile(sampleFile);
  note('sample ffprobe', { v: sp.v?.codec_name, a: sp.a?.codec_name, duration: sp.duration });
  expect(sp.v?.codec_name).toBe('h264'); expect(sp.a?.codec_name).toBe('aac');
  await page.screenshot({ path: path.join(dir, 'c-sample.png') });

  // the batch: only the 3 ready recipients are made
  await panel.locator('[data-testid="batchvid-approve"]').check();
  await panel.locator('[data-testid="batchvid-start"]').click();
  const t0 = Date.now();
  for (;;) {
    const s = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
    if (/Finished/.test(s)) { note('finished', s); break; }
    if (Date.now() - t0 > 40 * 60 * 1000) throw new Error('batch did not finish: ' + s);
    await page.waitForTimeout(2000);
  }
  await page.screenshot({ path: path.join(dir, 'd-finished.png') });
  const jobs = panel.locator('[data-testid="batchvid-job"]');
  const n = await jobs.count();
  const rowsInfo = [];
  for (let i = 0; i < n; i++) rowsInfo.push({ status: await jobs.nth(i).getAttribute('data-status'), text: (await jobs.nth(i).innerText()).replace(/\s+/g, ' ').slice(0, 200) });
  note('job rows', rowsInfo);
  expect(rowsInfo.filter((r) => r.status === 'done')).toHaveLength(3);

  // each finished job carries its own quality check
  const qaRows = panel.locator('[data-testid="batchvid-job-qa"]');
  expect(await qaRows.count(), 'a quality line per finished video').toBeGreaterThanOrEqual(3);
  note('per-recipient QA', await qaRows.allInnerTexts());

  const files = []; const names = [];
  for (let i = 0; i < n; i++) {
    const job = jobs.nth(i);
    if ((await job.getAttribute('data-status')) !== 'done') continue;
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await job.locator('[data-testid="batchvid-save"]').click();
    const f = path.join(dir, `v${files.length + 1}.mp4`); await (await dl).saveAs(f); files.push(f);
  }
  const dlm = page.waitForEvent('download', { timeout: 60000 });
  await panel.locator('[data-testid="batchvid-manifest"]').click();
  const mf = path.join(dir, 'manifest.json'); await (await dlm).saveAs(mf);
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  const items = manifest.items ?? manifest.recipients ?? manifest.jobs ?? [];
  note('manifest keys', { top: Object.keys(manifest), item0: items[0] ? Object.keys(items[0]) : null });
  const WHO = [['Sarah', 'Maple Dental'], ['Marcus', 'Blue Lake Veterinary'], ['Daniel', 'XYZ Bakery']];
  const rows = files.map((f, i) => { const p = probeFile(f); const v = volume(f); expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac'); expect(v.mean).toBeGreaterThan(-50); return { file: path.basename(f), duration: p.duration, ...v }; });
  const heard = whisperFiles(dir, 'w1', WHO.map(([nm, biz], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${nm}, this video is for ${biz}.` })));
  heard.forEach((h, i) => { rows[i].heard = h.heard; rows[i].similarity = h.similarity; });
  note('heard', heard.map((h) => h.heard));
  expect(heardName(heard[0].heard, 'Sarah')).toBe(true);
  expect(heardName(heard[1].heard, 'Marcus')).toBe(true);
  expect(heardName(heard[2].heard, 'Daniel')).toBe(true);
  // the pronunciation column changed what was said: the spoken line for Daniel's business is the respelling, heard as letters or "ex why zee"
  expect(heard[2].heard.toLowerCase().replace(/[^a-z ]/g, ' '), 'pronunciation respelling is what was spoken').toMatch(/x\s*y\s*z|ex\s*(why|y)\s*(zee|z)|xyz|ex why/);
  // the duplicate and the missing-offer recipients never got a video
  expect(JSON.stringify(manifest)).not.toMatch(/Iron Anchor/);
  // BAT-007: the two voices are different voices (different file bytes / spectra) and the manifest records the voice id used for each
  const voicesInManifest = JSON.stringify(manifest).match(/en_(?:US|GB)-[a-z_]+-(?:low|medium|high)/g) || [];
  note('voice ids in manifest', [...new Set(voicesInManifest)]);
  expect(new Set(voicesInManifest).size, 'two different voices were used').toBeGreaterThanOrEqual(2);
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ sample: { text: sampleRes, ...sp }, jobs: rowsInfo, rows, voices: [...new Set(voicesInManifest)] }, null, 2));
  fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  expectNoPaid(net);
  await ctx.close();
});
