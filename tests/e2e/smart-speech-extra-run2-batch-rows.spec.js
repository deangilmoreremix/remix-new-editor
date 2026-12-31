// tests/e2e/smart-speech-extra-run2-batch-rows.spec.js
//
// BAT-003 Saved client selection, BAT-019 Recipient-specific visual sync, BAT-021 Recipient-specific audio mix, in the REAL batch flow (Personalization Modal,
// step 3 > "Batch personalized MP4 videos"), real Chromium, free Piper voice, nothing mocked.
//   Setup: three businesses saved in the app's own client store (localStorage "smartvideo_clients", the store the app writes). The person uploads a video, adds
//   one spoken line and a music track with "Lower the music while the voiceover speaks" ON (step 4), goes back to step 3 and opens the batch panel.
//   BAT-003: tab "Saved clients" lists the three; two are ticked; the batch has exactly those two recipients; the third never appears (manifest, spoken text, audio).
//   BAT-019: each recipient's on-screen items appear when THAT recipient's words are said (the timing plan of each, then the exported frames read by OCR next to
//            Whisper word times of the exported audio, by scripts/speech-live/cue-frames.mjs).
//   BAT-021: the music under each recipient's speech is lowered during THAT recipient's speech only (ffmpeg, side channel of the stereo music tone).
//   APP=http://127.0.0.1:3631 W3_OUT=docs/evidence/smart-speech/run2/batch-rows npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-run2-batch-rows.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, openPersonalizationModal, goToStep3, tickFeature, addSpeechFromStep3, renderFromStep3, probeFile, heardName, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';
import { withBrowserLock } from '../../scripts/speech-live/browserLock.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3631';
const OUT = process.env.W3_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/run2/batch-rows');
const SCRATCH = '/tmp/claude-0/s/371114032132/scratchpad/run2/batch';
const SCRIPT = 'Hi {{firstName}}, welcome to {{businessName}}. We have {{offer}}. {{callToAction}}.';
const SEED_LINE = 'Hi Sam, welcome to Seed Shop. We have a free sample. Call today.';
test.setTimeout(90 * 60 * 1000);

const stamp = '2026-01-01T00:00:00.000Z';
const mk = (id, name, businessName, offer, callToAction) => ({ id, audience: 'customer', name, businessName, industry: 'Services', location: 'Springfield', productService: 'Service', offer, ctaHeadline: '', callToAction, phone: '', website: '', brandDescription: '', createdAt: stamp, updatedAt: stamp });
const CLIENTS = [
  mk('run2-a', 'Al Short', 'Oak Dental', 'a free checkup', 'Call today'),
  mk('run2-b', 'Bartholomew Winterbourne', 'Wellington Heating and Plumbing', 'a boiler service discount this winter', 'Book online now'),
  mk('run2-c', 'Dana Cruz', 'Maple Bakery', 'a free cookie', 'Visit us'),
];
const PICKED = [CLIENTS[0], CLIENTS[1]]; // Dana / Maple Bakery stay saved but are NOT selected
const first = (c) => c.name.split(' ')[0];
const sh = (cmd) => { try { return execFileSync('sh', ['-c', cmd], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const q = (f) => JSON.stringify(f);
/** mean level (dB) of the SIDE channel (L-R: the music tone, opposite sign in the two channels; the centred voice cancels) in [t0, t1) */
const side = (file, t0, t1) => { const m = /mean_volume: (-?[\d.]+) dB/.exec(sh(`ffmpeg -hide_banner -ss ${t0} -t ${t1 - t0} -i ${q(file)} -vn -af "pan=mono|c0=0.5*c0-0.5*c1,volumedetect" -f null - 2>&1`)); return m ? Number(m[1]) : -91; };
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

test('BAT-003 / BAT-019 / BAT-021: saved clients, per-recipient visual sync and audio mix in a real 2-recipient batch', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(SCRATCH, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[run2]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 400) ?? ''); };
  // fixtures: a silent still-picture video (a steady background, so a pixel change in the export is the on-screen item and nothing else) (WebM: this Chromium decodes VP8), a stereo music tone that lives only in the side channel
  const video = path.join(SCRATCH, 'moving.webm');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x1d3557:size=640x360:rate=24:duration=20', '-c:v', 'libvpx', '-b:v', '1M', '-an', video]);
  const music = path.join(SCRATCH, 'music-side-440.wav');
  sh(`ffmpeg -y -v error -f lavfi -t 24 -i sine=f=440:r=48000 -filter_complex "[0]volume=0.3,asplit=2[t1][t2];[t2]aeval=-val(0)[t2n];[t1][t2n]amerge=inputs=2" ${q(music)}`);
  const R = { clients: CLIENTS.map((c) => ({ id: c.id, name: c.name, businessName: c.businessName })), picked: PICKED.map((c) => c.id) };
  const files = []; let net;
  await withBrowserLock('run2-batch-rows', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
    await ctx.addInitScript(({ clients }) => {
      try { delete window.showSaveFilePicker; } catch { /* keep */ }
      try { if (!localStorage.getItem('smartvideo_clients')) localStorage.setItem('smartvideo_clients', JSON.stringify(Object.fromEntries(clients.map((c) => [c.id, c])))); } catch { /* keep */ }
      const log = []; window.__planLog = log;
      window.__smartSpeechPlans = new Proxy({}, { set(t, k, v) { t[k] = v; log.push({ id: String(k), plan: JSON.parse(JSON.stringify(v)) }); if (log.length > 600) log.shift(); return true; } });
    }, { clients: CLIENTS });
    try {
      await disableTours(ctx); await warmDevServer(ctx, APP);
      net = watchNetwork(ctx);
      const page = await ctx.newPage();
      page.on('dialog', (d) => { d.accept().catch(() => {}); });
      page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
      const root = await openPersonalizationModal(page, APP, note);
      // the person's own uploaded video (silent, so the only sound in the exports is the speech and the music)
      await root.locator('#guided-business-name-step1').fill('Template Dental', { timeout: 60000 }).catch(() => {});
      await root.getByRole('button', { name: /^continue/i }).first().click();
      const tab = root.getByRole('tab', { name: /^Upload/ }).first(); await tab.waitFor({ timeout: 60000 }); await tab.click();
      await root.locator('#guided-video-upload').setInputFiles(video); await page.waitForTimeout(4000);
      await goToStep3(page, root);
      // the design's own on-screen items (headline, offer, call to action): the batch replaces their text for each recipient and times them to that recipient's words
      await root.locator('#guided-headline').fill('Welcome', { timeout: 30000 }).catch(() => {});
      await root.locator('#guided-offer').fill('Template offer', { timeout: 30000 }).catch(() => {});
      await root.locator('#guided-cta').fill('Template call', { timeout: 30000 }).catch(() => {});
      const thumb = root.locator('[data-testid="layout-thumb-special-offer"]'); // the layout that shows the headline, the offer and the call to action
      if (await thumb.count()) await thumb.first().click({ timeout: 30000 });
      await addSpeechFromStep3(page, root, SEED_LINE, 'piper', note, OUT);
      // step 4: the music and the ducking switch
      const r = await renderFromStep3(page, root, path.join(SCRATCH, 'unused.mp4'), note, OUT, { renderSeconds: '14' });
      await root.locator('[data-testid="audio-panel"]').scrollIntoViewIfNeeded();
      if (!(await root.locator('[data-testid="audio-add-music"]').isVisible().catch(() => false))) await root.locator('[data-testid="audio-toggle-panel"]').first().click();
      const tracks = root.locator('[data-testid="audio-track"]'); const before = await tracks.count();
      const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
      await root.locator('[data-testid="audio-add-music"]').click(); (await chooser).setFiles(music);
      await expect(tracks).toHaveCount(before + 1, { timeout: 90000 });
      const duck = root.locator('[data-testid="audio-ducking-on"]'); await duck.waitFor({ timeout: 30000 });
      if (!(await duck.isChecked())) await duck.check();
      R.ducking = { on: await duck.isChecked(), depthPct: await root.locator('[data-testid="audio-duck-depth"]').inputValue().catch(() => null) };
      note('step 4 audio', R.ducking);
      await page.screenshot({ path: path.join(OUT, '1-step4-music-ducking.png') });
      void r;
      // back to step 3: the batch panel
      await goToStep3(page, root);
      await tickFeature(root, 'batch-video-mp4');
      const panel = root.locator('[data-testid="batchvid-panel"]'); await panel.waitFor({ timeout: 30000 });
      const clear = panel.locator('[data-testid="batchvid-clear"]');
      if (await clear.isVisible({ timeout: 3000 }).catch(() => false)) await clear.click();
      await panel.locator('[data-testid="batchvid-provider"]').selectOption('piper');

      // ---- BAT-003 ----
      await panel.locator('[data-testid="batchvid-tab-clients"]').click();
      const pick = panel.locator('[data-testid="batchvid-pick"]'); await pick.waitFor();
      R.listed = (await pick.innerText()).replace(/\s+/g, ' ').trim();
      note('saved clients listed', R.listed);
      for (const c of CLIENTS) expect(R.listed, `${c.businessName} is offered`).toContain(c.businessName);
      expect(await panel.locator('[data-testid="batchvid-summary-pre"]').innerText().catch(() => ''), 'nothing is selected yet').not.toMatch(/[12] recipients? ·/);
      for (const c of PICKED) await pick.locator('label', { hasText: c.businessName }).locator('input[type="checkbox"]').check();
      await page.screenshot({ path: path.join(OUT, '2-saved-clients-picked.png') });
      await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
      await panel.locator('[data-testid="batchvid-size"]').selectOption('540');
      await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
      await panel.locator('[data-testid="batchvid-consent"]').check();
      await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText('2 recipients · 2 ready');
      R.summaryPre = (await panel.locator('[data-testid="batchvid-summary-pre"]').innerText()).replace(/\s+/g, ' ');
      await panel.locator('[data-testid="batchvid-approve"]').check();
      await panel.locator('[data-testid="batchvid-start"]').click();
      const t0 = Date.now(); let summary = '';
      for (;;) {
        summary = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
        if (/Finished · 2 of 2 done/.test(summary)) break;
        if (/Finished/.test(summary)) throw new Error('finished with failures: ' + (await panel.locator('[data-testid="batchvid-jobs"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500));
        const err = await panel.locator('[data-testid="batchvid-error"]').innerText({ timeout: 1000 }).catch(() => '');
        if (err) throw new Error('batch panel error: ' + err);
        if (Date.now() - t0 > 60 * 60 * 1000) throw new Error('not finished in 60 min: ' + summary);
        await page.waitForTimeout(3000);
      }
      R.summary = summary; R.batchSec = (Date.now() - t0) / 1000;
      await page.screenshot({ path: path.join(OUT, '3-batch-finished.png') });
      R.jobs = await panel.locator('[data-testid="batchvid-job"]').evaluateAll((els) => els.map((e) => ({ status: e.getAttribute('data-status'), text: e.innerText.replace(/\s+/g, ' ').slice(0, 200) })));
      R.plans = await page.evaluate(() => (window.__planLog || []).filter((e) => e.plan.where === 'batch').map((e) => ({ id: e.id, startSec: e.plan.startSec, source: e.plan.source, verified: e.plan.verified, words: e.plan.words, cues: e.plan.cues })));
      const dm = page.waitForEvent('download', { timeout: 60000 });
      await panel.locator('[data-testid="batchvid-manifest"]').click();
      const mf = path.join(OUT, 'manifest.json'); await (await dm).saveAs(mf);
      R.manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
      for (let i = 0; i < PICKED.length; i++) {
        const dl = page.waitForEvent('download', { timeout: 60000 });
        await panel.locator('[data-testid="batchvid-job"]').nth(i).locator('[data-testid="batchvid-save"]').click();
        const f = path.join(SCRATCH, `r${i + 1}.mp4`); await (await dl).saveAs(f); files.push(f);
      }
    } finally {
      fs.writeFileSync(path.join(OUT, 'raw-run.json'), JSON.stringify({ ...R, manifest: undefined, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
      await ctx.close().catch(() => {});
    }
  });
  expectNoPaid(net);

  // ---- BAT-003 checks: exactly the two ticked clients are in the batch ----
  const items = R.manifest.items;
  expect(items.length, 'two recipients in the manifest').toBe(2);
  expect(items.map((i) => String(i.recipientId)).sort(), 'the ticked saved clients are the recipients').toEqual(PICKED.map((c) => c.id).sort());
  items.forEach((it) => { expect(it.spokenText).not.toContain('Dana'); expect(it.spokenText).not.toContain('Maple Bakery'); });
  items.forEach((it) => { const c = CLIENTS.find((x) => x.id === String(it.recipientId)); expect(it.spokenText, 'own words').toContain(c.businessName); expect(it.spokenText).toContain(first(c)); });

  // ---- measurements on each exported MP4 ----
  const rows = [];
  for (let i = 0; i < PICKED.length; i++) {
    const c = PICKED[i]; const f = files[i];
    const it = items.find((x) => String(x.recipientId) === c.id);
    const p = probeFile(f);
    expect(p.v.codec_name).toBe('h264'); expect(p.a.codec_name).toBe('aac');
    const plan = R.plans.filter((x) => x.words.some((w) => norm(w.w) === norm(first(c)))).at(-1);
    expect(plan, `a timing plan for ${first(c)}`).toBeTruthy();
    // cues of the plan: each on-screen item and the word that starts it
    const spokenOf = { businessName: R.manifest.items.length ? c.businessName.split(' ')[0] : '', offer: c.offer.split(' ').filter((w) => w.length > 3)[0] ?? c.offer.split(' ')[0], cta: c.callToAction.split(' ')[0] };
    const showOf = { businessName: [c.businessName.split(' ')[0]], offer: [c.offer.split(' ').filter((w) => w.length > 3)[0] ?? c.offer.split(' ')[0]], cta: [c.callToAction.split(' ')[0]] };
    // where each item is drawn in the "special offer" layout (fractions of the frame): headline left, offer centre, call-to-action button lower centre
    const REGION = { headline: [0, 0.3, 0.6, 0.5], offer: [0.1, 0.5, 0.9, 0.64], cta: [0.25, 0.72, 0.75, 0.9] };
    const cues = (plan.cues || []).map((k) => ({ kind: k.trigger, startSec: k.startSec, spoken: spokenOf[k.trigger] ?? k.phrase.split(' ')[0], show: k.trigger === 'headline' ? ['Welcome'] : (showOf[k.trigger] ?? []), region: REGION[k.trigger] }));
    fs.writeFileSync(path.join(SCRATCH, `cues${i + 1}.json`), JSON.stringify(cues));
    const dir = path.join(SCRATCH, `cf${i + 1}`);
    execFileSync('node', ['scripts/speech-live/cue-frames.mjs', f, dir, path.join(SCRATCH, `cues${i + 1}.json`)], { stdio: 'inherit', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
    const cf = JSON.parse(fs.readFileSync(path.join(dir, 'cue-frames.json'), 'utf8'));
    fs.copyFileSync(path.join(dir, 'cue-frames.json'), path.join(OUT, `cue-frames-${i + 1}.json`));
    for (const png of fs.readdirSync(dir).filter((n) => /after\.png$/.test(n)).slice(0, 3)) fs.copyFileSync(path.join(dir, png), path.join(OUT, `r${i + 1}-${png}`));
    const words = cf.words;
    const sStart = words[0].startSec, sEnd = words.at(-1).endSec;
    const dur = Number(p.duration);
    rows.push({ recipient: c.id, name: first(c), business: c.businessName, duration: dur, transcript: cf.transcript, speech: { start: sStart, end: sEnd }, planStart: plan.startSec, plan: { source: plan.source, verified: plan.verified, firstWord: plan.words[0], lastWord: plan.words.at(-1) }, cues: cf.cues.map((k) => ({ kind: k.kind, plannedSec: k.startSec, heardWord: k.heardAt?.word, heardAtSec: k.heardAt?.startSec, offsetSec: k.offsetSec, appearsAtSec: k.appearsAt, appearsAfterCueSec: k.appearsAfterCueSec, stableBefore: k.stableBefore, shownAfter: k.shownAfter, shownBefore: k.shownBefore, verdict: k.verdict })), file: f });
  }
  // per-recipient music level: under its own speech vs after its own speech
  for (const r of rows) {
    const during = side(r.file, r.speech.start + 0.4, r.speech.end - 0.3);
    const after = r.duration - r.speech.end > 1.6 ? side(r.file, r.speech.end + 0.6, Math.min(r.duration - 0.2, r.speech.end + 2.6)) : null;
    r.music = { duringSpeechDb: during, afterSpeechDb: after, dropDb: after === null ? null : +(after - during).toFixed(1) };
  }
  // the instant between the end of the shorter speech and the end of the longer: one is restored, the other still ducked
  const [A, B] = rows[0].speech.end < rows[1].speech.end ? [rows[0], rows[1]] : [rows[1], rows[0]];
  const cross = (B.speech.end - A.speech.end > 1.4) ? { t0: +(A.speech.end + 0.5).toFixed(2), t1: +(B.speech.end - 0.3).toFixed(2), shorterRecipient: A.recipient, longerRecipient: B.recipient } : null;
  if (cross) { cross.shorterFileDb = side(A.file, cross.t0, cross.t1); cross.longerFileDb = side(B.file, cross.t0, cross.t1); cross.differenceDb = +(cross.shorterFileDb - cross.longerFileDb).toFixed(1); }

  const out = { rows: rows.map((r) => ({ ...r, file: undefined })), cross, summary: R.summary, batchSec: R.batchSec, summaryPre: R.summaryPre, listed: R.listed, ducking: R.ducking, manifestItems: items.map((i) => ({ recipientId: i.recipientId, spokenText: i.spokenText })) };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(out, null, 2));
  note('results', out);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; const c = PICKED[i];
    expect(heardName(r.transcript, first(c), 1), `${first(c)} is heard in its own video: ${r.transcript}`).toBe(true);
    PICKED.forEach((o, j) => { if (j !== i) expect(heardName(r.transcript, first(o), 0), `video ${i + 1} must not say ${first(o)}`).toBe(false); });
    expect(heardName(r.transcript, 'Dana', 0), 'the unticked saved client is never heard').toBe(false);
    expect(heardName(r.transcript, 'Maple', 0)).toBe(false);
  }
  // BAT-019
  rows.forEach((r) => {
    expect(r.cues.length, `${r.name}: the plan has on-screen cues`).toBeGreaterThan(0);
    expect(r.cues.map((k) => k.kind).sort(), `${r.name}: headline, offer and call to action are all cued`).toEqual(['cta', 'headline', 'offer']);
    r.cues.forEach((k) => { expect(k.verdict, `${r.name} ${k.kind}: ${JSON.stringify(k)}`).toBe('PASS'); expect(Math.abs(k.offsetSec ?? 99), `${r.name} ${k.kind} planned vs heard`).toBeLessThan(0.5); });
  });
  const cueTimes = rows.map((r) => r.cues.map((k) => k.plannedSec.toFixed(1)).join(','));
  expect(new Set(cueTimes).size, 'the two recipients have different cue times').toBe(2);
  // BAT-021
  rows.forEach((r) => { if (r.music.dropDb !== null) expect(r.music.dropDb, `${r.name}: music is lower during its own speech than after it`).toBeGreaterThan(5); });
  if (cross) expect(cross.differenceDb, 'while the longer speech continues the shorter recipient file has its music back').toBeGreaterThan(5);
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  for (const f of files) fs.rmSync(f, { force: true });
});
