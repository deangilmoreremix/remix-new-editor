// tests/e2e/smart-speech-extra-A-batch.spec.js
//
// Batch personalized MP4s through the REAL Personalization Modal (step 3 > "Batch personalized MP4 videos"): CSV of 10 distinct
// recipients -> 10 MP4s, each ffprobed and heard by Whisper saying that recipient's name; then pause / resume / cancel / retry; then
// a page reload with the IndexedDB checkpoints. Nothing mocked; a paid inference host on the network fails the test.
//   node_modules/vite/bin/vite.js --port 3210 ...   APP=http://127.0.0.1:3210 NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-A-batch.spec.js
import { test, expect, chromium } from '@playwright/test';
import os from 'node:os';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { disableTours, isInference, watchPage, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, heardName } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/real-app-extra/A-batch');
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

const PEOPLE = [
  ['Sarah', 'Maple Dental'], ['Marcus', 'Blue Lake Veterinary'], ['Priya', 'Iron Anchor Roofing'], ['Daniel', 'Sunrise Bakery'], ['Emma', 'Copper Kettle Cafe'],
  ['Oliver', 'Green Valley Plumbing'], ['Grace', 'Harbor Light Realty'], ['Victor', 'Northside Auto Repair'], ['Rachel', 'Willow Yoga Studio'], ['Samuel', 'Cedar Ridge Law'],
];
const csvFor = (people) => ['First name,Business,Email,Offer,CTA', ...people.map(([n, b], i) => `${n},${b},${n.toLowerCase()}${i}@example.test,Free checkup,Call today`)].join('\n');
const scriptFor = 'Hi {{firstName}}, this video is for {{businessName}}.';
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// One browser profile on disk for the whole test: IndexedDB (the batch checkpoints) survives a browser crash or a closed browser, exactly as
// it does for a customer. This sandbox shares its memory with other jobs and OOM-kills the browser during long batches; the test then
// reopens the same profile and uses the app's own "Resume", which is the recovery feature under test.
class Session {
  constructor(profile, note) { this.profile = profile; this.note = note; this.seen = new Set(); this.paid = []; this.crashes = 0; this.crashed = false; }
  async open(people, { fresh = false } = {}) {
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    this.ctx = await chromium.launchPersistentContext(this.profile, {
      viewport: { width: 1500, height: 1000 }, acceptDownloads: true,
      args: ['--no-sandbox', '--disable-gpu'],
      ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    });
    await disableTours(this.ctx);
    this.ctx.on('request', (r) => { try { this.seen.add(new URL(r.url()).host); } catch { /* ignore */ } if (isInference(r.url())) this.paid.push(r.url()); });
    this.page = this.ctx.pages()[0] ?? await this.ctx.newPage();
    watchPage(this.page, this.note);
    this.page.on('crash', () => { this.crashed = true; });
    this.crashed = false;
    this.root = await openPersonalizationModal(this.page, APP, this.note);
    await goToStep3(this.page, this.root).catch(async (e) => { fs.mkdirSync(OUT, { recursive: true }); await this.page.screenshot({ path: path.join(OUT, `open-failed-${Date.now()}.png`) }).catch(() => {}); throw e; });
    await tickFeature(this.root, 'batch-video-mp4');
    this.panel = this.root.locator('[data-testid="batchvid-panel"]');
    await this.panel.waitFor({ timeout: 30000 });
    if (people) await fill(this.page, this.panel, people, this.note);
    return this;
  }
  async close() { await this.ctx?.close().catch(() => {}); }
  /** After a crash: reopen the same profile; the app offers the unfinished batch; press Resume. */
  async recover() {
    this.crashes++;
    this.note('browser crashed; reopening the same profile', { crashes: this.crashes });
    await this.close();
    await this.open(null);
    await this.panel.locator('[data-testid="batchvid-recover"]').waitFor({ timeout: 90000 });
    this.note('recovery banner', await this.panel.locator('[data-testid="batchvid-recover"]').innerText());
    const resume = this.panel.locator('[data-testid="batchvid-resume"]');
    if (await resume.isVisible().catch(() => false)) await resume.click();
  }
  /** Waits for the batch summary to match; survives browser crashes by recovering. */
  async until(re, ms) {
    const t0 = Date.now(); let n = 0;
    for (;;) {
      let s = '';
      try { s = this.crashed ? '' : await this.panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }); } catch { /* page gone */ }
      if (!s && (this.crashed || this.page.isClosed())) { await this.recover(); continue; }
      if (re.test(s)) return s;
      const err = await this.panel.locator('[data-testid="batchvid-error"]').innerText({ timeout: 2000 }).catch(() => '');
      if (err) throw new Error('batch panel error: ' + err);
      if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${re}; last: ${s}`);
      if (++n % 20 === 0) this.note('waiting', s.replace(/\s+/g, ' '));
      await this.page.waitForTimeout(1500).catch(() => {});
    }
  }
}
import { managedDir } from '../../scripts/speech-live/tempDirs.mjs';
const newProfile = (name) => managedDir(name);
async function fill(page, panel, people, note) {
  if (people) {
    await panel.locator('[data-testid="batchvid-csv-text"]').fill(csvFor(people));
    await panel.locator('[data-testid="batchvid-csv-read"]').click();
    await panel.locator('[data-testid="batchvid-mapping"]').waitFor();
    await panel.locator('[data-testid="batchvid-script"]').fill(scriptFor);
    await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
    await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
    await panel.locator('[data-testid="batchvid-consent"]').check();
    await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText(`${people.length} recipients · ${people.length} ready`);
    await panel.locator('[data-testid="batchvid-approve"]').check();
    note('batch ready', await panel.locator('[data-testid="batchvid-summary-pre"]').innerText());
  }
  return {};
}
async function downloadAll(page, panel, dir, prefix) {
  const files = [];
  const n = await panel.locator('[data-testid="batchvid-job"]').count();
  for (let i = 0; i < n; i++) {
    const job = panel.locator('[data-testid="batchvid-job"]').nth(i);
    if ((await job.getAttribute('data-status')) !== 'done') { files.push(null); continue; }
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await job.locator('[data-testid="batchvid-save"]').click();
    const d = await dl;
    const f = path.join(dir, `${prefix}${String(i + 1).padStart(2, '0')}.mp4`);
    await d.saveAs(f);
    files.push(f);
  }
  return files;
}

test('A1: CSV of 10 distinct recipients -> 10 MP4s, each says its own name', async () => {
  const dir = path.join(OUT, 'A1-ten-recipients'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[A1]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const S = new Session(newProfile('A1'), note);
  await S.open(PEOPLE);
  const t0 = Date.now();
  await S.panel.locator('[data-testid="batchvid-start"]').click();
  const done = await S.until(/Finished · 10 of 10 done/, 50 * 60 * 1000);
  const wall = (Date.now() - t0) / 1000;
  note('finished', { done, wall, browserCrashesResumed: S.crashes });
  await S.page.screenshot({ path: path.join(dir, 'panel-finished.png') });
  const stats = await S.panel.locator('[data-testid="batchvid-stats"]').innerText();
  note('stats', stats);
  const files = await downloadAll(S.page, S.panel, dir, 'v');
  expect(files.filter(Boolean)).toHaveLength(10);
  const rows = []; const hashes = new Set();
  PEOPLE.forEach(([name, biz], i) => {
    const p = probeFile(files[i]); const vol = volume(files[i]);
    expect(p.v?.codec_name).toBe('h264'); expect(p.a?.codec_name).toBe('aac');
    expect(p.duration).toBeGreaterThan(1.5);
    expect(vol.mean, `${name} audible`).toBeGreaterThan(-50); expect(vol.max).toBeLessThan(-0.05);
    hashes.add(sha(files[i]));
    rows.push({ name, biz, file: path.basename(files[i]), codecs: `${p.v.codec_name}/${p.a.codec_name}`, size: `${p.v.width}x${p.v.height}`, duration: p.duration, ...vol });
  });
  expect(hashes.size, '10 distinct files').toBe(10);
  const heard = whisperFiles(dir, 'a1', PEOPLE.map(([n, b], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${n}, this video is for ${b}.` })));
  const misses = [];
  PEOPLE.forEach(([name], i) => { const h = heard.find((r) => r.id === `r${i + 1}`); rows[i].heard = h.heard; rows[i].similarity = h.similarity; rows[i].hearsName = heardName(h.heard, name); if (!rows[i].hearsName) misses.push(name); });
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ wallSeconds: wall, browserCrashesResumed: S.crashes, stats, rows }, null, 2));
  note('hearing', rows.map((r) => `${r.name}: "${r.heard}"`));
  expect(misses, 'Whisper hears every recipient name (within 1 edit)').toEqual([]);
  // nobody hears another recipient's business (first word) or first name
  PEOPLE.forEach((_, i) => PEOPLE.forEach(([n2, b2], j) => { if (i === j) return; const h = rows[i].heard.toLowerCase(); expect(h, `video ${i + 1} must not say ${b2}`).not.toContain(b2.toLowerCase().split(' ')[0]); expect(heardName(h, n2, 0), `video ${i + 1} must not say ${n2}`).toBe(false); }));
  fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...S.seen].sort(), paid: S.paid }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(S.paid, `paid hosts: ${S.paid}`).toEqual([]);
  await S.close();
});

test('A2: pause, resume, cancel, retry', async () => {
  const dir = path.join(OUT, 'A2-pause-resume-cancel-retry'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[A2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const people = PEOPLE.slice(0, 4);
  const S = new Session(newProfile('A2'), note);
  await S.open(people);
  await S.panel.locator('[data-testid="batchvid-start"]').click();
  await S.panel.locator('[data-testid="batchvid-pause"]').waitFor({ timeout: 120000 });
  await S.panel.locator('[data-testid="batchvid-pause"]').click();
  const paused = await S.until(/Paused/, 5 * 60 * 1000);
  note('paused', paused);
  await S.page.screenshot({ path: path.join(dir, 'paused.png') });
  // Pause lets the video already being made finish, then nothing new starts.
  await expect.poll(async () => await S.panel.locator('[data-testid="batchvid-job"][data-status="running"]').count(), { timeout: 5 * 60 * 1000, message: 'the in-flight job settles after Pause' }).toBe(0);
  const doneAtPause = Number(/(\d+) of 4 done/.exec(await S.panel.locator('[data-testid="batchvid-summary"]').innerText())[1]);
  expect(doneAtPause, 'pausing stopped the queue before it finished').toBeLessThan(4);
  await S.page.waitForTimeout(20000);
  const summ = await S.panel.locator('[data-testid="batchvid-summary"]').innerText();
  expect(summ, 'stays paused').toMatch(/Paused/);
  expect(Number(/(\d+) of 4 done/.exec(summ)[1]), 'no new video finished while paused').toBe(doneAtPause);
  expect(await S.panel.locator('[data-testid="batchvid-job"][data-status="running"]').count(), 'no job started while paused').toBe(0);
  note('stayed paused', { doneAtPause, summ });
  await S.panel.locator('[data-testid="batchvid-resume"]').click();
  const fin = await S.until(/Finished · 4 of 4 done/, 20 * 60 * 1000);
  note('resumed and finished', fin);
  await S.panel.locator('[data-testid="batchvid-clear"]').click();
  // cancel + retry
  await S.panel.locator('[data-testid="batchvid-csv-text"]').waitFor();
  await fill(S.page, S.panel, people, note);
  await S.panel.locator('[data-testid="batchvid-start"]').click();
  await S.panel.locator('[data-testid="batchvid-cancel"]').waitFor({ timeout: 120000 });
  await S.panel.locator('[data-testid="batchvid-cancel"]').click();
  const cancelled = await S.until(/Cancelled/, 5 * 60 * 1000);
  note('cancelled', cancelled);
  await S.page.screenshot({ path: path.join(dir, 'cancelled.png') });
  const doneAtCancel = Number(/(\d+) of 4 done/.exec(cancelled)[1]);
  expect(doneAtCancel).toBeLessThan(4);
  await S.panel.locator('[data-testid="batchvid-retry"]').click();
  const retried = await S.until(/Finished · 4 of 4 done/, 20 * 60 * 1000);
  note('retry finished', retried);
  const files = await downloadAll(S.page, S.panel, dir, 'v');
  const rows = people.map(([n], i) => { const p = probeFile(files[i]); expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac'); return { n, duration: p.duration, ...volume(files[i]) }; });
  const heard = whisperFiles(dir, 'a2', people.map(([n, b], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${n}, this video is for ${b}.` })));
  heard.forEach((h, i) => expect(heardName(h.heard, people[i][0]), `${people[i][0]}: "${h.heard}"`).toBe(true));
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ doneAtPause, doneAtCancel, browserCrashesResumed: S.crashes, rows, heard }, null, 2));
  fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...S.seen].sort(), paid: S.paid }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(S.paid).toEqual([]);
  await S.close();
});

test('A3: reload mid-batch, IndexedDB checkpoints resume only the unfinished', async () => {
  const dir = path.join(OUT, 'A3-reload-resume'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[A3]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const people = PEOPLE.slice(0, 4);
  const S = new Session(newProfile('A3'), note);
  await S.open(people);
  await S.panel.locator('[data-testid="batchvid-start"]').click();
  const before = await S.until(/Running · [1-9] of 4 done/, 20 * 60 * 1000);
  note('before reload', before);
  await S.page.screenshot({ path: path.join(dir, 'before-reload.png') });
  const doneBefore = Number(/(\d+) of 4 done/.exec(before)[1]);
  // a real page reload while a render is running
  await S.page.reload({ waitUntil: 'domcontentloaded' });
  S.root = await openPersonalizationModal(S.page, APP, note);
  await goToStep3(S.page, S.root);
  await tickFeature(S.root, 'batch-video-mp4');
  S.panel = S.root.locator('[data-testid="batchvid-panel"]');
  await S.panel.locator('[data-testid="batchvid-recover"]').waitFor({ timeout: 60000 });
  const banner = await S.panel.locator('[data-testid="batchvid-recover"]').innerText();
  note('recovery banner', banner);
  await S.page.screenshot({ path: path.join(dir, 'after-reload.png') });
  const kept = Number(/(\d+) of 4 videos are finished/.exec(banner)?.[1]);
  expect(kept, 'finished videos survived the reload').toBeGreaterThanOrEqual(doneBefore);
  const early = await downloadAll(S.page, S.panel, dir, 'early-');   // finished ones are downloadable before resuming
  const earlyHashes = early.map((f) => (f ? sha(f) : null));
  await S.panel.locator('[data-testid="batchvid-resume"]').click();
  const fin = await S.until(/Finished · 4 of 4 done/, 20 * 60 * 1000);
  note('finished after resume', fin);
  const stats = await S.panel.locator('[data-testid="batchvid-stats"]').innerText();
  note('stats', stats);
  const made = Number(/(\d+) made now/.exec(stats)[1]);
  if (!S.crashes) expect(made, 'only the unfinished videos were made after the reload').toBeLessThanOrEqual(4 - kept);
  const files = await downloadAll(S.page, S.panel, dir, 'v');
  earlyHashes.forEach((h, i) => { if (h) expect(sha(files[i]), `video ${i + 1} identical before and after resume`).toBe(h); });
  files.forEach((f) => { const p = probeFile(f); expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac'); });
  const heard = whisperFiles(dir, 'a3', people.map(([n, b], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${n}, this video is for ${b}.` })));
  heard.forEach((h, i) => expect(heardName(h.heard, people[i][0]), `${people[i][0]}: "${h.heard}"`).toBe(true));
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ doneBefore, kept, madeAfterReload: made, browserCrashesResumed: S.crashes, banner, stats, heard }, null, 2));
  fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...S.seen].sort(), paid: S.paid }, null, 2));
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(S.paid).toEqual([]);
  await S.close();
});
