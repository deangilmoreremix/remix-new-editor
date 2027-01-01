// tests/e2e/smart-speech-extra-batch2.spec.js
//
// Batch rows driven in the REAL Personalization Modal (step 3 > "Batch personalized MP4 videos"), real Chromium, free Piper voices, real MP4s.
//   APP=http://127.0.0.1:3425 node scripts/speech-live/run-locked.mjs qa npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-batch2.spec.js
// One CSV, read from a file chosen through the real file chooser, with different voices per recipient, a pronunciation, a duplicate row, a row
// with a missing offer, one recipient whose offer text names ANOTHER recipient's business (a deliberate leak the quality check must catch) and one
// whose business cell is an e-mail address (a deliberate wrong column). Every produced MP4 is ffprobed, level-checked, mapped sound-by-sound (ffmpeg)
// and heard by Whisper; no recipient's words may be in another's file (except the deliberate leak, which must be named by the panel).
//   Run 2: the same first recipient again after "Clear batch": the speech cache key is identical and the speech comes from the cache.
//   Run 3: the same recipient with another speed: another key, no cache hit.
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3425';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/qa/batch2');
const PROFILE = process.env.SS_PROFILE || '/tmp/claude-0/s/371114032132/scratchpad/qa/profile';
/** Wait until the shared 14 GB memory cgroup has room (a renderer is OOM-killed, "Page crashed", when other agents' browsers and builds fill it). */
async function waitForMemory(neededGB = 6.5, maxMin = 30) {
  const cg = (fs.readFileSync('/proc/self/cgroup', 'utf8').split('\n').find((l) => /:memory:/.test(l)) || '').split(':')[2];
  const d = cg ? `/sys/fs/cgroup/memory${cg}` : '';
  for (let i = 0; i < maxMin * 6; i++) {
    try {
      const limit = Number(fs.readFileSync(`${d}/memory.limit_in_bytes`, 'utf8'));
      const rss = Number(/^total_rss (\d+)/m.exec(fs.readFileSync(`${d}/memory.stat`, 'utf8'))?.[1]);
      if (!Number.isFinite(rss) || (limit - rss) / 2 ** 30 >= neededGB) return;
    } catch { const m = /MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8')); if (m && Number(m[1]) / 1048576 >= neededGB) return; }
    await new Promise((r) => setTimeout(r, 10000));
  }
}

test.setTimeout(90 * 60 * 1000);

const SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}. {{offer}}.';
const HEAD = 'First name,Business,Email,Offer,CTA,Voice,Pronunciation';
const R1 = 'Sarah,Maple Dental,sarah@example.test,Free checkup,Call today,en_US-lessac-medium,';
const R2 = 'Marcus,Blue Lake Veterinary,marcus@example.test,Free vaccination day and a complimentary nail trim for every pet this month,Call today,en_GB-alan-low,';
const R3 = 'Daniel,XYZ Bakery,daniel@example.test,Free tasting as loved by Maple Dental,Order now,en_US-lessac-medium,XYZ = ex why zee';
const R4 = 'Dan,dan@pine.test,dan@pine.test,Free polish,Call today,en_US-lessac-medium,';
const DUP = R1;
const MISSING = 'Priya,Iron Anchor Roofing,priya@example.test,,Call today,en_US-lessac-medium,';
const CSV = [HEAD, R1, R2, R3, DUP, MISSING, R4].join('\n');
const sh = (c) => { try { return execFileSync('sh', ['-c', c], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
/** First and last moment of sound in a file (s), ffmpeg silencedetect. */
function soundSpan(file) {
  const total = Number(sh(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${file}"`).trim());
  const out = sh(`ffmpeg -hide_banner -i "${file}" -af silencedetect=noise=-40dB:d=0.15 -f null - 2>&1`);
  const starts = [...out.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...out.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const first = starts.length && starts[0] <= 0.02 ? (ends[0] ?? 0) : 0;
  const lastEnd = ends.length ? ends[ends.length - 1] : total;
  const last = starts.length && Math.abs(lastEnd - total) < 0.06 ? Math.max(0, starts[starts.length - 1]) : total; // the final silence runs to the end of the file
  return { first, last, total };
}

test('BATCH2: CSV file, per-recipient voices and pronunciation, checks, leak and mapping detection, timing, cache key, isolation', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[B2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  await waitForMemory();
  const csvFile = path.join(OUT, 'recipients.csv'); fs.writeFileSync(csvFile, CSV);
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    viewport: { width: 1500, height: 1000 }, acceptDownloads: true, executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-gpu'],
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  await ctx.addInitScript(() => { try { delete window.showSaveFilePicker; } catch { /* keep */ } });
  await disableTours(ctx); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = ctx.pages()[0] || await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await root.locator('#guided-business-name-step1').fill('Acme Dental');
  await goToStep3(page, root);
  await tickFeature(root, 'batch-video-mp4');
  const panel = root.locator('[data-testid="batchvid-panel"]'); await panel.waitFor({ timeout: 30000 });
  const clear = panel.locator('[data-testid="batchvid-clear"]');
  if (await clear.isVisible({ timeout: 4000 }).catch(() => false)) await clear.click();

  // ---- BAT-001: the real file chooser; BAT-007/008 columns mapped ----
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await panel.locator('[data-testid="batchvid-csv-choose"]').click();
  await (await chooser).setFiles(csvFile);
  await panel.locator('[data-testid="batchvid-mapping"]').waitFor({ timeout: 30000 });
  const maps = await panel.locator('[data-testid^="batchvid-map-"]').evaluateAll((els) => els.map((e) => e.options[e.selectedIndex]?.text));
  note('auto-mapped columns', maps);
  await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
  await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
  await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
  await panel.locator('[data-testid="batchvid-consent"]').check();
  // ---- BAT-012 / BAT-013: the preview names the duplicate and the missing value, and shows each ready recipient's resolved line ----
  const pre = panel.locator('[data-testid="batchvid-summary-pre"]');
  await expect(pre).toContainText('6 recipients · 4 ready · 2 need attention');
  const checks = (await panel.locator('[data-testid="batchvid-checks"]').innerText()).replace(/\s+/g, ' ');
  note('recipient checks', checks);
  expect(checks).toMatch(/Duplicate of row-\d+ \(will be skipped\)/);
  expect(checks).toMatch(/Iron Anchor Roofing[^·]*Missing offer/i);
  expect(checks).toMatch(/Hi Sarah, this video is for Maple Dental\. Free checkup\./);
  expect(checks).toMatch(/Hi Marcus, this video is for Blue Lake Veterinary\./);
  expect(checks).not.toMatch(/\{\{/);
  await page.screenshot({ path: path.join(OUT, 'a-recipient-preview.png') });
  const preview = { summary: await pre.innerText(), checks };

  // ---- run 1: four ready recipients ----
  await panel.locator('[data-testid="batchvid-approve"]').check();
  await panel.locator('[data-testid="batchvid-start"]').click();
  const waitFinished = async (n) => {
    const t0 = Date.now();
    for (;;) {
      const s = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
      if (new RegExp(`Finished[^\\n]*${n} of ${n} done`).test(s.replace(/\s+/g, ' '))) return s;
      if (/Finished/.test(s) && !new RegExp(`${n} of ${n} done`).test(s.replace(/\s+/g, ' '))) { await page.screenshot({ path: path.join(OUT, 'failed.png') }); throw new Error('finished with failures: ' + s); }
      if (Date.now() - t0 > 45 * 60 * 1000) throw new Error('not finished in 45 min: ' + s);
      await page.waitForTimeout(3000);
    }
  };
  const t0 = Date.now(); note('finished', await waitFinished(4)); note('run 1 seconds', (Date.now() - t0) / 1000);
  await page.screenshot({ path: path.join(OUT, 'b-run1-finished.png') });
  const manifestOf = async (name) => { const d = page.waitForEvent('download', { timeout: 60000 }); await panel.locator('[data-testid="batchvid-manifest"]').click(); const f = path.join(OUT, name); await (await d).saveAs(f); return JSON.parse(fs.readFileSync(f, 'utf8')); };
  const m1 = await manifestOf('manifest-run1.json');
  const item = (m, who) => m.items.find((x) => (x.label || '').includes(who));
  const [sarah, marcus, daniel, dan] = [item(m1, 'Maple Dental'), item(m1, 'Blue Lake'), item(m1, 'XYZ'), item(m1, 'dan@pine')];
  for (const x of [sarah, marcus, daniel, dan]) expect(x?.status, JSON.stringify(x?.label)).toBe('done');
  expect(m1.items.filter((x) => x.status === 'done')).toHaveLength(4);
  expect(JSON.stringify(m1)).not.toMatch(/Iron Anchor/); // the missing-offer recipient made nothing
  note('manifest analysis (BAT-036)', m1.analysis);

  // ---- per-job panel QA (QA-023 leak, QA-024 mapping, QA-002 name, QA-003 business) ----
  const jobs = panel.locator('[data-testid="batchvid-job"]');
  const jobQa = {};
  for (let i = 0; i < await jobs.count(); i++) {
    const j = jobs.nth(i); const who = (await j.innerText()).replace(/\s+/g, ' ');
    const det = j.locator('[data-testid="batchvid-job-qa"]'); if (!(await det.count())) continue;
    await det.locator('summary').click().catch(() => {});
    const rows = await det.locator('li[data-testid^="batchvid-qa-"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid').replace('batchvid-qa-', ''), status: e.getAttribute('data-status'), text: e.innerText.replace(/\s+/g, ' ').slice(0, 300) })));
    const head = (await det.locator('summary').innerText()).replace(/\s+/g, ' ');
    jobQa[who.slice(0, 40)] = { head, rows };
  }
  note('job QA', jobQa);
  fs.writeFileSync(path.join(OUT, 'job-qa.json'), JSON.stringify(jobQa, null, 2));
  const qaFor = (needle) => Object.entries(jobQa).find(([k]) => k.includes(needle))?.[1];
  const leak = qaFor('XYZ')?.rows.find((r) => r.id === 'personalizedContent');
  expect(leak?.status, 'QA-023: the offer that names another recipient\'s business is a failed check').toBe('fail');
  expect(leak?.text).toMatch(/another recipient.s business "Maple Dental"/);
  expect(qaFor('Maple Dental')?.rows.find((r) => r.id === 'personalizedContent')?.status, 'a clean recipient has no personalizedContent problem').toBeUndefined();
  const mapRow = qaFor('dan@pine')?.rows.find((r) => r.id === 'recipientMapping');
  expect(mapRow?.status, 'QA-024: a business that is an e-mail address warns').toBe('warn');
  expect(mapRow?.text).toMatch(/e-mail address/i);
  await page.screenshot({ path: path.join(OUT, 'c-job-qa.png') });

  // ---- download every file, ffprobe + level + sound map + Whisper ----
  const WHO = [['Sarah', 'Maple Dental', sarah], ['Marcus', 'Blue Lake Veterinary', marcus], ['Daniel', 'XYZ Bakery', daniel], ['Dan', 'dan at pine test', dan]];
  const files = [];
  for (const [, biz] of WHO) {
    const job = panel.locator('[data-testid="batchvid-job"]', { hasText: biz === 'dan at pine test' ? 'dan@pine.test' : biz }).first();
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await job.locator('[data-testid="batchvid-save"]').click();
    const f = path.join(OUT, `v-${files.length + 1}.mp4`); await (await dl).saveAs(f); files.push(f);
  }
  const rows = files.map((f, i) => { const p = probeFile(f); const v = volume(f); const s = soundSpan(f); expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac'); expect(v.mean).toBeGreaterThan(-50); return { who: WHO[i][0], file: path.basename(f), duration: p.duration, ...v, sound: s, speechSecInManifest: WHO[i][2].speechSec, voice: WHO[i][2].voice, speechKey: WHO[i][2].speechKey, pronunciation: WHO[i][2].pronunciation }; });
  const heard = whisperFiles(OUT, 'b2', WHO.map(([nm], i) => ({ id: nm.toLowerCase(), file: files[i], text: WHO[i][2].spokenText.replace(/^Hi Dan,.*$/, 'Hi Dan, this video is for dan at pine test. Free polish.') })));
  heard.forEach((h, i) => { rows[i].heard = h.heard; rows[i].similarity = h.similarity; });
  note('files', rows);

  // BAT-007 voice mapping: each recipient's own voice, different files
  expect(sarah.voice).toBe('en_US-lessac-medium'); expect(marcus.voice).toBe('en_GB-alan-low'); expect(daniel.voice).toBe('en_US-lessac-medium');
  expect(new Set([sarah.speechKey, marcus.speechKey, daniel.speechKey, dan.speechKey]).size, 'four different speech keys').toBe(4);
  // BAT-008 pronunciation: Daniel's business is said as letters ("ex why zee"), the others are said as written
  expect(heard[2].heard.toLowerCase().replace(/[^a-z ]/g, ' '), 'pronunciation respelling is what was spoken').toMatch(/x\s*y\s*z|ex\s*(why|y)\s*(zee|z)|xyz|ex why/);
  // BAT-018 recipient-specific timing: the longer offer is a longer speech, placed from the same start, each ending inside its own video
  expect(marcus.speechSec, 'Marcus (long offer) is spoken longer than Sarah').toBeGreaterThan(sarah.speechSec + 1);
  rows.forEach((r) => { expect(r.sound.last, `${r.who}: sound ends inside the video`).toBeLessThanOrEqual(r.duration + 0.05); });
  expect(rows[1].sound.last - rows[1].sound.first, 'Marcus: the heard speech span is longer than Sarah\'s').toBeGreaterThan(rows[0].sound.last - rows[0].sound.first + 1);
  for (const r of rows) expect(Math.abs((r.sound.last - r.sound.first) - r.speechSecInManifest), `${r.who}: the sound in the file matches the speech length in the manifest`).toBeLessThan(0.8);
  // names and businesses heard, and nobody else's data in another's file
  const heardLow = heard.map((h) => h.heard.toLowerCase());
  expect(heardLow[0]).toMatch(/sarah|sara/); expect(heardLow[1]).toMatch(/marcus|marcos|markus/); expect(heardLow[2]).toMatch(/daniel/);
  const others = { 0: [/marcus|markus|blue lake|veterin|daniel|xyz|bakery|dan@/], 1: [/sarah|sara\b|maple|daniel|xyz|bakery/], 3: [/sarah|maple|marcus|blue lake|xyz|bakery/] };
  const isolation = {};
  for (const [i, res] of Object.entries(others)) { isolation[rows[i].who] = { heard: heardLow[i], leaked: res.some((re) => re.test(heardLow[i])) }; expect(isolation[rows[i].who].leaked, `${rows[i].who}'s file contains another recipient's words: ${heardLow[i]}`).toBe(false); }
  isolation.Daniel = { heard: heardLow[2], deliberateLeakHeard: /maple/.test(heardLow[2]) };
  expect(isolation.Daniel.deliberateLeakHeard, 'the deliberate leak really is in Daniel\'s speech (so the panel\'s failure was right)').toBe(true);
  for (const [i, x] of [sarah, marcus, daniel, dan].entries()) expect(JSON.stringify([x.spokenText, x.onScreen]), `manifest text of ${rows[i].who}`).not.toMatch(/\{\{/);
  expect(sarah.spokenText + JSON.stringify(sarah.onScreen)).not.toMatch(/Marcus|Daniel|Blue Lake|XYZ/);
  expect(marcus.spokenText + JSON.stringify(marcus.onScreen)).not.toMatch(/Sarah|Daniel|Maple|XYZ/);

  // ---- BAT-034 run 2 (same first recipient, cache) and run 3 (another speed) ----
  // a speed no earlier run of this spec used, so the persistent profile cannot already hold this speech
  const FRESH_SPEED = 0.8 + (Math.floor(Date.now() / 1000) % 60) / 100;
  const rerun = async (csvText, { speed } = {}) => {
    await panel.locator('[data-testid="batchvid-clear"]').click();
    await panel.locator('[data-testid="batchvid-csv-text"]').fill(csvText);
    await panel.locator('[data-testid="batchvid-csv-read"]').click();
    await panel.locator('[data-testid="batchvid-mapping"]').waitFor({ timeout: 30000 });
    await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
    await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
    await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
    if (speed) await panel.locator('[data-testid="batchvid-speed"]').fill(String(speed));
    await panel.locator('[data-testid="batchvid-consent"]').check();
    await panel.locator('[data-testid="batchvid-approve"]').check();
    await panel.locator('[data-testid="batchvid-start"]').click();
    await waitFinished(1);
    return manifestOf(`manifest-run${speed ? 3 : 2}.json`);
  };
  const m2 = await rerun([HEAD, R1].join('\n')); const s2 = m2.items.find((x) => x.status === 'done');
  const m3 = await rerun([HEAD, R1].join('\n'), { speed: FRESH_SPEED }); const s3 = m3.items.find((x) => x.status === 'done');
  const cache = { run1: { key: sarah.speechKey, hit: sarah.speechCacheHit }, run2: { key: s2.speechKey, hit: s2.speechCacheHit }, run3: { key: s3.speechKey, hit: s3.speechCacheHit, speed: s3.speed } };
  note('cache (BAT-034)', cache);
  // run 1 may already hit: the persistent browser profile keeps speech made by earlier runs of this spec (that is the cache working); the misses are shown by the changed speed in run 3
  expect(s2.speechKey, 'same recipient, same settings: the same key').toBe(sarah.speechKey);
  expect(s2.speechCacheHit, 'second run takes the speech from the cache').toBe(true);
  expect(s3.speechKey, 'another speed is another key').not.toBe(sarah.speechKey);
  expect(s3.speechCacheHit, 'another speed is not a cache hit').toBe(false);
  expect(s3.speed).toBe(FRESH_SPEED);
  expect(m1.analysis?.runsThisSession, 'the approved design was analysed once for all four recipients').toBe(1);
  expect(m1.analysis?.sharedByRecipients).toBeGreaterThanOrEqual(4);

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ preview, maps, rows, isolation, cache, analysis: m1.analysis, jobQa, hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  for (const f of fs.readdirSync(OUT)) if (/\.(mp4|wav)$/.test(f)) fs.rmSync(path.join(OUT, f)); // evidence stays small: the numbers above come from these files
  expectNoPaid(net);
  await ctx.close();
});
