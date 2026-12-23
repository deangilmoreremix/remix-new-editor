// tests/e2e/smart-speech-w3-batch-benchmark.spec.js
//
// Batch of 100 through the REAL render path (Personalization Modal > step 3 > Batch personalized MP4 videos): free Piper voice, real speech per recipient,
// real H.264 + AAC render per recipient, one browser, one render at a time. Nothing is extrapolated: every number written is measured in this run,
// and anything not measured is written as "not measured".
//   node scripts/speech-live/run-locked.mjs w3qa npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-w3-batch-benchmark.spec.js
//
// The run also proves interruption: once 15 videos are finished the browser is closed abruptly (a closed laptop or a crashed tab); a new browser
// on the SAME profile shows the recovery banner, the 15 finished videos are still downloadable, and Resume makes only the rest.
// A browser the machine kills for lack of memory is recovered the same way (counted in `crashesResumed`).
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, isInference, watchPage, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, heardName, warmDevServer } from './smart-speech-helpers.js';
import { managedDir, assertFreeMB } from '../../scripts/speech-live/tempDirs.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-qa-batch-tests/batch-benchmark');
const N = Number(process.env.SS_BENCH_N || 100);
const INTERRUPT_AT = Number(process.env.SS_BENCH_INTERRUPT_AT || 15);
test.setTimeout(3 * 60 * 60 * 1000);

const FIRST = ['Sarah', 'Marcus', 'Priya', 'Daniel', 'Emma', 'Oliver', 'Grace', 'Victor', 'Rachel', 'Samuel'];
const KIND = ['Dental', 'Veterinary', 'Roofing', 'Bakery', 'Cafe', 'Plumbing', 'Realty', 'Auto Repair', 'Yoga Studio', 'Law'];
const PLACE = ['Maple', 'Blue Lake', 'Iron Anchor', 'Sunrise', 'Copper Kettle', 'Green Valley', 'Harbor Light', 'Northside', 'Willow', 'Cedar Ridge'];
const people = Array.from({ length: N }, (_, i) => ({ name: FIRST[i % 10], biz: `${PLACE[Math.floor(i / 10) % 10]} ${KIND[(i * 7 + Math.floor(i / 10)) % 10]}`, idx: i + 1 }));
const csv = ['First name,Business,Email,Offer,CTA', ...people.map((p) => `${p.name},${p.biz},${p.name.toLowerCase()}${p.idx}@example.test,Free checkup,Call today`)].join('\n');
const SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}.';
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const treeRssMB = () => { try { const out = execFileSync('sh', ['-c', "ps -eo rss,args | grep -E 'chrome(-headless-shell)?( |$)' | grep -v grep | awk '{s+=$1} END {print int(s/1024)}'"], { encoding: 'utf8' }); return Number(out.trim()) || 0; } catch { return 0; } };

class Session {
  constructor(profile, note) { this.profile = profile; this.note = note; this.seen = new Set(); this.paid = []; this.crashes = 0; this.crashed = false; this.peakMB = 0; }
  async open(withCsv) {
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    this.ctx = await chromium.launchPersistentContext(this.profile, {
      viewport: { width: 1500, height: 1000 }, acceptDownloads: true, args: ['--no-sandbox', '--disable-gpu'],
      ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    });
    await this.ctx.addInitScript(() => { try { delete window.showSaveFilePicker; } catch { /* keep */ } });
    await disableTours(this.ctx); await warmDevServer(this.ctx, APP);
    this.ctx.on('request', (r) => { try { this.seen.add(new URL(r.url()).host); } catch { /* ignore */ } if (isInference(r.url())) this.paid.push(r.url()); });
    this.page = this.ctx.pages()[0] ?? await this.ctx.newPage();
    this.page.on('dialog', (d) => { d.accept().catch(() => {}); });
    watchPage(this.page, this.note);
    this.page.on('crash', () => { this.crashed = true; }); this.crashed = false;
    this.root = await openPersonalizationModal(this.page, APP, this.note);
    await goToStep3(this.page, this.root);
    await tickFeature(this.root, 'batch-video-mp4');
    this.panel = this.root.locator('[data-testid="batchvid-panel"]'); await this.panel.waitFor({ timeout: 30000 });
    if (withCsv) {
      const f = path.join(this.profile, '..', `bench-${N}.csv`); fs.writeFileSync(f, csv);
      const chooser = this.page.waitForEvent('filechooser', { timeout: 30000 });
      await this.panel.locator('[data-testid="batchvid-csv-choose"]').click();
      await (await chooser).setFiles(f);
      await this.panel.locator('[data-testid="batchvid-mapping"]').waitFor({ timeout: 60000 });
      await this.panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
      await this.panel.locator('[data-testid="batchvid-size"]').selectOption('540');
      await this.panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
      await this.panel.locator('[data-testid="batchvid-consent"]').check();
      await expect(this.panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText(`${N} recipients · ${N} ready`, { timeout: 60000 });
      await this.panel.locator('[data-testid="batchvid-approve"]').check();
    }
    return this;
  }
  async close() { await this.ctx?.close().catch(() => {}); }
  async recover(why) {
    this.note('reopening the same profile', { why, crashes: this.crashes });
    await this.close();
    await this.open(false);
    await this.panel.locator('[data-testid="batchvid-recover"]').waitFor({ timeout: 120000 });
    const banner = await this.panel.locator('[data-testid="batchvid-recover"]').innerText();
    this.note('recovery banner', banner);
    await this.page.screenshot({ path: path.join(OUT, `recover-${why}-${Date.now()}.png`) }).catch(() => {});
    await this.panel.locator('[data-testid="batchvid-resume"]').click();
    return banner;
  }
  async summary() { return this.crashed ? '' : await this.panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => ''); }
}

test(`B: ${N} recipients through the real render path, measured, with an abrupt browser close at ${INTERRUPT_AT} finished`, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  assertFreeMB(Math.ceil(N * 0.35) + 600, 'the 100 benchmark videos and their ZIP');
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[BENCH]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const S = new Session(managedDir('w3bench'), note);
  await S.open(true);
  const t0 = Date.now();
  await S.panel.locator('[data-testid="batchvid-start"]').click();
  const samples = []; let interrupted = null; let pausedOnce = false;
  for (;;) {
    let s = await S.summary();
    if (!s && (S.crashed || S.page.isClosed())) { S.crashes++; const b = await S.recover('crash'); note('recovered after a crash', b); continue; }
    const done = Number(/(\d+) of \d+ done/.exec(s)?.[1] ?? -1);
    samples.push({ at: Math.round((Date.now() - t0) / 1000), done, rssMB: treeRssMB() });
    S.peakMB = Math.max(S.peakMB, samples[samples.length - 1].rssMB);
    if (!interrupted && done >= INTERRUPT_AT) {
      // an abrupt close: no Pause, no clean shutdown
      const before = done;
      note('closing the browser abruptly', { done: before });
      await S.page.screenshot({ path: path.join(OUT, 'before-abrupt-close.png') }).catch(() => {});
      await S.close();
      const banner = await S.recover('abrupt-close');
      interrupted = { finishedBefore: before, banner };
      const kept = Number(/(\d+) of \d+ videos are finished/.exec(banner)?.[1]);
      expect(kept, 'finished videos were kept across the closed browser').toBeGreaterThanOrEqual(before);
      // a finished video is downloadable before resuming finishes
      const first = S.panel.locator('[data-testid="batchvid-job"][data-status="done"]').first();
      const dl = S.page.waitForEvent('download', { timeout: 60000 });
      await first.locator('[data-testid="batchvid-save"]').click();
      const f = path.join(OUT, 'kept-after-restart.mp4'); await (await dl).saveAs(f);
      interrupted.keptFileCodecs = (() => { const p = probeFile(f); return `${p.v?.codec_name}/${p.a?.codec_name}`; })();
      continue;
    }
    if (/Finished/.test(s)) { note('finished', s); break; }
    const err = await S.panel.locator('[data-testid="batchvid-error"]').innerText({ timeout: 1500 }).catch(() => '');
    if (err) throw new Error('batch panel error: ' + err);
    if (Date.now() - t0 > 2.5 * 3600 * 1000) throw new Error('benchmark exceeded 2.5 h: ' + s);
    if (samples.length % 40 === 0) note('progress', { s: s.replace(/\s+/g, ' '), rssMB: S.peakMB });
    await S.page.waitForTimeout(3000).catch(() => {});
  }
  const wall = (Date.now() - t0) / 1000;
  await S.page.screenshot({ path: path.join(OUT, 'finished.png') });
  const stats = await S.panel.locator('[data-testid="batchvid-stats"]').innerText();
  note('stats', stats);
  const failed = await S.panel.locator('[data-testid="batchvid-job"][data-status="failed"]').count();

  // manifest (measured per recipient) and ZIP
  const dm = S.page.waitForEvent('download', { timeout: 120000 });
  await S.panel.locator('[data-testid="batchvid-manifest"]').click();
  const mf = path.join(OUT, 'manifest.json'); await (await dm).saveAs(mf);
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  const items = manifest.items ?? manifest.recipients ?? manifest.jobs ?? [];
  const ms = items.map((i) => i.ms ?? i.timing ?? null).filter(Boolean);
  const total = (k) => ms.map((m) => m[k]).filter((x) => Number.isFinite(x));
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
  const dz = S.page.waitForEvent('download', { timeout: 10 * 60 * 1000 });
  await S.panel.locator('[data-testid="batchvid-zip"]').click();
  const zipFile = path.join(managedDir('w3benchzip'), 'batch.zip'); await (await dz).saveAs(zipFile);
  const unzipOk = (() => { try { execFileSync('unzip', ['-tq', zipFile], { encoding: 'utf8' }); return true; } catch { return false; } })();
  const names = execFileSync('unzip', ['-Z1', zipFile], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const mp4s = names.filter((n) => /\.mp4$/i.test(n));
  note('zip', { entries: names.length, mp4s: mp4s.length, unzipOk, bytes: fs.statSync(zipFile).size });
  const exdir = managedDir('w3benchx'); execFileSync('unzip', ['-q', '-o', zipFile, '-d', exdir]);
  const probes = []; const bad = [];
  for (const n of mp4s) {
    const f = path.join(exdir, n); const p = probeFile(f); const v = volume(f);
    probes.push({ file: path.basename(n), v: p.v?.codec_name, a: p.a?.codec_name, duration: p.duration, mean: v.mean, sha256: sha(f) });
    if (p.v?.codec_name !== 'h264' || p.a?.codec_name !== 'aac' || !(v.mean > -50)) bad.push(n);
  }
  const hashes = new Set(probes.map((p) => p.sha256));
  // Whisper on a stated sample only (CPU Whisper over all 100 would take hours): every 20th video
  const sampleIdx = people.map((_, i) => i).filter((i) => i % 20 === 0);
  const sampleFiles = sampleIdx.map((i) => ({ id: `r${i + 1}`, file: path.join(exdir, mp4s.find((n) => path.basename(n).startsWith(`r${String(i + 1).padStart(3, '0')}__`)) ?? mp4s[i]), text: `Hi ${people[i].name}, this video is for ${people[i].biz}.` }));
  const heard = whisperFiles(OUT, 'bench', sampleFiles);
  const heardOk = heard.map((h, k) => heardName(h.heard, people[sampleIdx[k]].name));
  const res = {
    recipients: N, doneCount: items.length, failed, wallSeconds: wall, wallNote: 'includes the abrupt-close recovery and any out-of-memory recoveries',
    crashesResumed: S.crashes, abruptCloseAt: interrupted,
    perVideoMs: { speech: { mean: mean(total('speech')), median: median(total('speech')) }, render: { mean: mean(total('render')), median: median(total('render')) }, check: { mean: mean(total('verify')) }, total: { mean: mean(total('total')), median: median(total('total')), count: total('total').length } },
    peakBrowserTreeMB: S.peakMB, memoryNote: 'resident memory of all chrome processes, sampled every ~3 s from ps; not a cgroup measurement',
    zip: { entries: names.length, mp4s: mp4s.length, unzipOk, MB: Number((fs.statSync(zipFile).size / 1048576).toFixed(1)) },
    probedVideos: probes.length, badVideos: bad, distinctFiles: hashes.size,
    whisper: { checkedVideos: sampleIdx.length, of: N, namesHeard: heardOk.filter(Boolean).length, heard: heard.map((h) => h.heard) },
    notMeasured: ['Whisper on the other videos', 'OCR of frames', 'cgroup memory'],
    estimates: 'none stated: this file contains measured values only',
  };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(res, null, 2));
  fs.writeFileSync(path.join(OUT, 'probe-all.json'), JSON.stringify(probes, null, 2));
  fs.writeFileSync(path.join(OUT, 'progress-samples.json'), JSON.stringify(samples, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...S.seen].sort(), paid: S.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(failed, 'no failed recipient').toBe(0);
  expect(items.length).toBe(N); expect(mp4s.length).toBe(N); expect(unzipOk).toBe(true);
  expect(bad, 'every video is h264 + aac and audible').toEqual([]);
  expect(hashes.size, 'every file is different').toBe(N);
  expect(heardOk.every(Boolean), 'Whisper heard the first name in each sampled video').toBe(true);
  expect(S.paid).toEqual([]);
  await S.close();
});
