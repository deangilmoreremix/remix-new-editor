// tests/e2e/smart-speech-extra-J-batch-qa.spec.js
//
// Batch personalized MP4s (Personalization Modal > step 3 > "Batch personalized MP4 videos") with real clicks, nothing mocked:
//  J1 a hostile CSV chosen through the real file chooser (formula cells, hidden characters, a comma inside a quoted business name):
//     the panel warns, three recipients run, each finished job shows its OWN quality check, the manifest and the ZIP's manifest.csv carry
//     it, formula cells are written back as text, and every MP4 says only its own recipient (isolation, heard by Whisper).
//  J2 a GENUINELY failed render: the template's source video becomes unreadable at the network (the browser's request for it is refused),
//     the real renderer fails for each recipient, the panel lists the real error per recipient; once the file is readable again
//     "Retry failed" renders them and the MP4s are verified.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, heardName, warmDevServer } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/qa-everywhere');
const SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}.';
test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

const HOSTILE = [
  'First name,Business,Email,Offer,CTA',
  'Sarah,Maple Dental,sarah0@example.test,=1+1,Call today',
  'Marcus,"Blue Lake, Veterinary",marcus1@example.test,@SUM(A1:A9),Call‮ today',
  'Priya,Iron Anchor Roofing,priya2@example.test,+cmd|calc,Call​ today',
].join('\r\n');
const PEOPLE = [['Sarah', 'Maple Dental'], ['Marcus', 'Blue Lake, Veterinary'], ['Priya', 'Iron Anchor Roofing']];

async function open(browser, note, sink) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  // a browser without the File System Access picker (Firefox, Safari): the ZIP takes the plain download path, which Playwright can save
  await ctx.addInitScript(() => { try { delete window.showSaveFilePicker; } catch { /* keep */ } });
  await disableTours(ctx); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  page.on('dialog', (d) => { d.accept().catch(() => {}); });
  page.on('console', (m) => sink.console.push(m.text()));
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await tickFeature(root, 'batch-video-mp4');
  const panel = root.locator('[data-testid="batchvid-panel"]'); await panel.waitFor({ timeout: 30000 });
  return { ctx, net, page, root, panel };
}
async function ready(panel, n) {
  await panel.locator('[data-testid="batchvid-mapping"]').waitFor();
  await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
  await panel.locator('[data-testid="batchvid-size"]').selectOption('360');
  await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
  await panel.locator('[data-testid="batchvid-consent"]').check();
  await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText(`${n} recipients · ${n} ready`);
  await panel.locator('[data-testid="batchvid-approve"]').check();
}
async function until(panel, page, re, ms) {
  const t0 = Date.now();
  for (;;) {
    const s = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
    if (re.test(s)) return s;
    if (Date.now() - t0 > 25000 && /^Finished ·/.test(s)) throw new Error(`the run ended without the expected result: ${s}; errors: ${(await panel.locator('[data-testid^="batchvid-job"]').allInnerTexts().catch(() => [])).join(' | ').slice(0, 400)}`);
    if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${re}; last: ${s}`);
    await page.waitForTimeout(1500);
  }
}
async function downloadAll(page, panel, dir, prefix) {
  const files = []; const n = await panel.locator('[data-testid="batchvid-job"]').count();
  for (let i = 0; i < n; i++) {
    const job = panel.locator('[data-testid="batchvid-job"]').nth(i);
    if ((await job.getAttribute('data-status')) !== 'done') { files.push(null); continue; }
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await job.locator('[data-testid="batchvid-save"]').click();
    const f = path.join(dir, `${prefix}${i + 1}.mp4`); await (await dl).saveAs(f); files.push(f);
  }
  return files;
}

test('J1: hostile CSV through the file chooser; per-recipient quality check; isolation; manifest and ZIP', async ({ browser }) => {
  const dir = path.join(OUT, 'J1-batch-qa'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[J1]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const sink = { console: [] };
  const csv = path.join(dir, 'hostile.csv'); fs.writeFileSync(csv, HOSTILE);
  await withBrowserLock('agent-C-J1', async () => {
    const S = await open(browser, note, sink);
    const chooser = S.page.waitForEvent('filechooser', { timeout: 30000 });
    await S.panel.locator('[data-testid="batchvid-csv-choose"]').click();
    await (await chooser).setFiles(csv);
    await S.panel.locator('[data-testid="batchvid-mapping"]').waitFor({ timeout: 30000 });
    const warnings = await S.panel.innerText();
    note('csv warnings', warnings.replace(/\s+/g, ' ').slice(0, 500));
    expect(warnings, 'the panel tells the person about formula-like cells').toMatch(/start with = \+ - or @|plain text/i);
    await S.page.screenshot({ path: path.join(dir, 'a-csv-read.png') });
    await ready(S.panel, 3);
    await S.panel.locator('[data-testid="batchvid-start"]').click();
    note('finished', await until(S.panel, S.page, /Finished · 3 of 3 done/, 40 * 60 * 1000));
    await S.page.screenshot({ path: path.join(dir, 'b-finished.png') });
    // each job carries its own quality check, shown under its row
    const qa = await S.panel.locator('[data-testid="batchvid-job-qa"]').evaluateAll((els) => els.map((e) => ({ ok: e.getAttribute('data-ok'), text: e.innerText.replace(/\s+/g, ' ').slice(0, 300) })));
    note('per-recipient quality check in the list', qa);
    expect(qa.length, 'every finished job shows a quality check').toBe(3);
    await S.panel.locator('[data-testid="batchvid-job-qa"] summary').first().click();
    await S.page.screenshot({ path: path.join(dir, 'c-job-qa-open.png') });
    // manifest (JSON) carries the same rows
    const dm = S.page.waitForEvent('download', { timeout: 60000 });
    await S.panel.locator('[data-testid="batchvid-manifest"]').click();
    const mf = path.join(dir, 'manifest.json'); await (await dm).saveAs(mf);
    const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
    note('manifest qa', manifest.items.map((i) => ({ id: i.recipientId, qa: i.qa && { ok: i.qa.ok, summary: i.qa.summary, first: i.qa.firstProblem, ids: i.qa.checks.map((c) => c.id) } })));
    expect(manifest.items.every((i) => i.qa && Array.isArray(i.qa.checks) && i.qa.checks.some((c) => c.id === 'tokens'))).toBe(true);
    // recipient isolation in the manifest: each spoken line has only its own name and business
    manifest.items.forEach((it, i) => PEOPLE.forEach(([n, b], j) => { if (i !== j) { expect(it.spokenText).not.toContain(n); expect(it.spokenText).not.toContain(b); } else { expect(it.spokenText).toContain(n); expect(it.spokenText).toContain(b); } }));
    // ZIP: manifest.csv has no live formula
    const dz = S.page.waitForEvent('download', { timeout: 120000 });
    await S.panel.locator('[data-testid="batchvid-zip"]').click();
    const zf = path.join(dir, 'batch.zip'); await (await dz).saveAs(zf);
    execFileSync('unzip', ['-tq', zf]);
    const csvOut = execFileSync('unzip', ['-p', zf, 'manifest.csv'], { encoding: 'utf8' });
    fs.writeFileSync(path.join(dir, 'manifest-from-zip.csv'), csvOut);
    note('zip manifest.csv', csvOut.slice(0, 400));
    for (const line of csvOut.split(/\r?\n/).slice(1)) for (const cell of line.split(',')) expect(/^[=+\-@]/.test(cell), `cell "${cell}" would run as a formula`).toBe(false);
    const names = execFileSync('unzip', ['-Z1', zf], { encoding: 'utf8' }).split('\n').filter(Boolean);
    note('zip entries', names);
    for (const n of names) expect(n).not.toMatch(/[\\/:*?"<>|]|^\./);
    // isolation in the audio: Whisper hears each recipient's own name and no other
    const files = await downloadAll(S.page, S.panel, dir, 'v');
    const heard = whisperFiles(dir, 'j1', PEOPLE.map(([n, b], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${n}, this video is for ${b}.` })));
    note('heard', heard.map((h) => h.heard));
    PEOPLE.forEach(([n], i) => { expect(heardName(heard[i].heard, n), `${n}: "${heard[i].heard}"`).toBe(true); PEOPLE.forEach(([n2], j) => { if (i !== j) expect(heardName(heard[i].heard, n2, 0), `video ${i + 1} must not say ${n2}`).toBe(false); }); });
    files.forEach((f) => { const p = probeFile(f); expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac'); expect(volume(f).mean).toBeGreaterThan(-50); });
    fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...S.net.seen].sort(), paid: S.net.paid }, null, 2));
    expect(S.net.paid).toEqual([]);
    const text = sink.console.join('\n');
    for (const needle of ['Sarah', 'Marcus', 'Priya', 'Maple Dental', 'Blue Lake', 'Iron Anchor', 'example.test']) expect(text, `console contains "${needle}"`).not.toContain(needle);
    fs.writeFileSync(path.join(dir, 'console-lines.txt'), sink.console.map((l) => l.slice(0, 300)).join('\n'));
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    await S.ctx.close();
  });
});

test('J2: a genuinely failed render (unreadable source video) -> per-recipient error -> Retry failed succeeds', async ({ browser }) => {
  const dir = path.join(OUT, 'J2-failed-retry'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[J2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const sink = { console: [] };
  await withBrowserLock('agent-C-J2', async () => {
    const S = await open(browser, note, sink);
    // which file is the template's source video? (read from the studio's own preview)
    const srcUrl = await S.root.locator('video').first().evaluate((v) => v.currentSrc || v.src).catch(() => '');
    const mediaSeen = new Set();
    S.page.on('request', (r) => { if (r.resourceType() === 'media' || /\.(mp4|webm|mov)(\?|$)/i.test(r.url())) mediaSeen.add(r.url().slice(0, 140)); });
    note('source video of the template', srcUrl.slice(0, 160));
    const fileName = (() => { try { return new URL(srcUrl).pathname.split('/').pop(); } catch { return ''; } })();
    expect(fileName, 'the template has a readable network source video to break').toBeTruthy();
    const people = PEOPLE.slice(0, 2);
    const csv = ['First name,Business,Email', ...people.map(([n, b], i) => `${n},"${b}",${n.toLowerCase()}${i}@example.test`)].join('\n');
    await S.panel.locator('[data-testid="batchvid-csv-text"]').fill(csv);
    await S.panel.locator('[data-testid="batchvid-csv-read"]').click();
    await ready(S.panel, 2);
    // the source becomes unreadable: the browser's request for it is refused. The renderer itself is untouched.
    let refused = 0;
    await S.page.route((u) => u.pathname.endsWith(fileName), (route) => { refused++; route.abort('failed'); });
    await S.page.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (/video|media/i.test(k)) sessionStorage.removeItem(k); }).catch(() => {});
    await S.panel.locator('[data-testid="batchvid-start"]').click();
    const failedSummary = await until(S.panel, S.page, /Finished|Failed|failed/i, 25 * 60 * 1000);
    note('after the failing run', { failedSummary, refusedRequests: refused });
    await S.page.screenshot({ path: path.join(dir, 'a-failed.png') });
    const jobs = await S.panel.locator('[data-testid="batchvid-job"]').evaluateAll((els) => els.map((e) => ({ status: e.getAttribute('data-status'), text: e.innerText.replace(/\s+/g, ' ').slice(0, 260) })));
    note('jobs after the failing run', jobs);
    note('media requests seen', [...mediaSeen]);
    fs.writeFileSync(path.join(dir, 'jobs-failed.json'), JSON.stringify({ srcUrl, refused, jobs, failedSummary }, null, 2));
    expect(jobs.filter((j) => j.status === 'failed').length, 'the real renderer failed for the recipients').toBeGreaterThan(0);
    const retry = S.panel.locator('[data-testid="batchvid-retry"]'); await retry.waitFor({ timeout: 30000 });
    // the file is readable again; the person presses Retry failed
    await S.page.unroute((u) => u.pathname.endsWith(fileName)).catch(() => {});
    await S.page.unrouteAll({ behavior: 'ignoreErrors' });
    await retry.click();
    note('retry finished', await until(S.panel, S.page, /Finished · 2 of 2 done/, 25 * 60 * 1000));
    await S.page.screenshot({ path: path.join(dir, 'b-retried.png') });
    const files = await downloadAll(S.page, S.panel, dir, 'v');
    expect(files.filter(Boolean)).toHaveLength(2);
    const heard = whisperFiles(dir, 'j2', people.map(([n, b], i) => ({ id: `r${i + 1}`, file: files[i], text: `Hi ${n}, this video is for ${b}.` })));
    heard.forEach((h, i) => expect(heardName(h.heard, people[i][0]), `${people[i][0]}: "${h.heard}"`).toBe(true));
    files.forEach((f) => { const p = probeFile(f); expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac'); });
    fs.writeFileSync(path.join(dir, 'network-hosts.json'), JSON.stringify({ hosts: [...S.net.seen].sort(), paid: S.net.paid }, null, 2));
    expect(S.net.paid).toEqual([]);
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    await S.ctx.close();
  });
});
