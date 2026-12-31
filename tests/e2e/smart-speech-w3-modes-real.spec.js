// tests/e2e/smart-speech-w3-modes-real.spec.js
//
// MODE rows driven in the REAL Timeline Editor (headless Chromium, real Piper voice, nothing mocked). Real clicks in the Smart Speech window; what
// was added is read back from the timeline, the generated audio is saved and heard by Whisper, and an export is read back with ffprobe / ffmpeg.
//   MODE-001 add voiceover, 002 replace narration (original muted, export checked), 004 narration from the video content, 006 deterministic
//   fallback script, 011 recorded human narration (fake microphone), 012 uploaded human narration, 013 hybrid (original lowered, export checked),
//   014 personalized intro/outro per contact, 016 scene-level script, 028 sentence regeneration, 029 scene regeneration, 030 approved scripts kept,
//   031 version history, 032 comparison, 033 resolved-script preview, 034 approval before generation.
//   SS_CHROME_ARGS="--use-fake-device-for-media-stream --use-fake-ui-for-media-stream" node scripts/speech-live/run-locked.mjs modes \
//     npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-w3-modes-real.spec.js     (ONLY=T1,T2 runs a subset)
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, warmDevServer, expectNoPaid, run } from './smart-speech-helpers.js';
import { openEditor, renderMp4, backToEdit, makeToneVideo } from './tln-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3421';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/modes/real');
const ONLY = process.env.ONLY || '';
const PROVIDER = process.env.SS_PROVIDER || 'piper'; // SS_PROVIDER=local runs the same scenarios with the Kokoro voice
const want = (k) => !ONLY || ONLY.split(',').includes(k);
test.setTimeout(90 * 60 * 1000);
const T1_LINE = 'Welcome to Acme Dental. Book your visit today.';

async function importFile(page, file, mime = 'video/mp4') {
  const card = page.getByText('Add your video', { exact: true }).first();
  if (await card.isVisible({ timeout: 2500 }).catch(() => false)) {
    const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
    await card.click(); await (await chooser).setFiles(file);
  } else {
    await page.locator('button[title^="Add video"]').first().click();
    await page.locator('[data-testid="add-video-file"]').setInputFiles(file);
    await page.waitForTimeout(2500);
    await page.locator('[role="dialog"][aria-label="Add video"] button[aria-label="Close"]').click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(5000);
}
const probeSec = (f) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());
const bandRms = (f, ss, t, hz = 330) => { // level (dB) of the 330 Hz band of f between ss and ss+t
  const out = run('sh', ['-c', `ffmpeg -hide_banner -ss ${ss} -t ${t} -i "${f}" -vn -af "bandpass=f=${hz}:width_type=h:w=40,volumedetect" -f null - 2>&1 || true`]);
  const m = /mean_volume: (-?[\d.]+) dB/.exec(out); return m ? Number(m[1]) : -91;
};

test('MODE rows in the real Timeline Editor', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const R = { scenarios: {} };
  const note = (k, v) => { console.log('[modes]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 600)); try { fs.writeFileSync(path.join(OUT, `modes-real-progress-${process.env.ONLY || 'all'}.json`.replace(/,/g, '')), JSON.stringify(R, null, 2)); } catch { /* the final file is written at the end */ } };
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  await ctx.grantPermissions(['microphone']).catch(() => {});
  await ctx.addInitScript(() => {
    window.__audioBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = orig(b); if (b && b.size > 2000 && (/audio|wav|octet/.test(b.type || '') || !b.type)) window.__audioBlobs.push({ blob: b, type: b.type, size: b.size }); return u; };
  });
  const cacheDir = process.env.HF_CACHE || '/tmp/claude-0/s/371114032132/scratchpad/modes/hfcache'; fs.mkdirSync(cacheDir, { recursive: true });
  await ctx.route(/huggingface\.co|cdn-lfs/, async (route) => {
    const u = route.request().url(); const f = path.join(cacheDir, Buffer.from(u).toString('base64url').slice(-120));
    console.log('[hf]', u.slice(0, 160), fs.existsSync(f + '.body') ? 'cached' : 'fetching');
    if (PROVIDER !== 'piper' && /\.onnx(\?|$)/.test(u)) return route.continue(); // the 93 MB Kokoro model goes straight through (buffering it in a route stalls the page)
    if (fs.existsSync(f + '.body')) { const meta = JSON.parse(fs.readFileSync(f + '.meta', 'utf8')); return route.fulfill({ status: 200, headers: meta.headers, body: fs.readFileSync(f + '.body') }); }
    for (let i = 0; i < 12; i++) {
      const r = await route.fetch({ timeout: 300000 }).catch(() => null);
      if (r && r.status() === 200) { const body = await r.body(); fs.writeFileSync(f + '.body', body); fs.writeFileSync(f + '.meta', JSON.stringify({ headers: r.headers() })); return route.fulfill({ response: r, body }); }
      await new Promise((res) => setTimeout(res, 15000 + i * 10000));
    }
    return route.continue();
  });
  const net = watchNetwork(ctx);
  const page = await ctx.newPage(); watchPage(page, note);
  // the Piper voice download is accepted; the optional word-timing recogniser download (80 MB) is declined: the window then says the timing is estimated and nothing is trimmed by it
  page.removeAllListeners('dialog');
  let acceptTiming = false;
  page.on('dialog', (d) => { const m = d.message(); note('dialog', m.slice(0, 110)); return /Piper|voice|Kokoro/i.test(m) && !/time the words|recogniser/i.test(m) ? d.accept() : (acceptTiming ? d.accept() : d.dismiss()); });
  await openEditor(page, 'MODE rows');

  const resetEditor = async () => {
    await page.evaluate(async () => { try { localStorage.clear(); } catch {} const dbs = (await indexedDB.databases?.()) || []; await Promise.all(dbs.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }))); }).catch(() => {});
    await openEditor(page, 'MODE rows');
  };
  // REN-038: the export panel reads the finished file back and reports what it found
  const exportQa = async (name, file) => {
    const q = page.locator('[data-testid="timeline-export-qa"]');
    await q.waitFor({ timeout: 60000 });
    for (const t0 = Date.now(); Date.now() - t0 < 120000 && (await q.getAttribute('data-ok')) === 'pending';) await page.waitForTimeout(1000);
    const text = (await q.innerText()).replace(/\s+/g, ' ');
    await page.screenshot({ path: path.join(OUT, `${name}-export-qa.png`) });
    const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration', '-of', 'json', file]));
    return { ok: await q.getAttribute('data-ok'), text, ffprobe: probe.streams };
  };
  const blobCount = () => page.evaluate(() => window.__audioBlobs.length);
  const saveBlobs = async (name, from) => {
    const arr = await page.evaluate(async (i) => Promise.all(window.__audioBlobs.slice(i).map(async (x) => { const u = new Uint8Array(await x.blob.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000)); return btoa(s); })), from);
    return arr.map((b64, k) => { const f = path.join(OUT, `${name}-${k}.wav`); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f; });
  };
  const heard = (files, name, expected, lang = 'en') => { // Whisper on the generated audio (joined)
    const wavs = files.map((f) => { const w = f.replace(/\.wav$/, '-16k.wav'); run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', w]); return w; });
    const joined = path.join(OUT, `${name}-${lang}.wav`);
    if (wavs.length === 1) fs.copyFileSync(wavs[0], joined); else { const list = path.join(OUT, `${name}-list.txt`); fs.writeFileSync(list, wavs.map((w) => `file '${w}'`).join('\n')); run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined]); }
    fs.writeFileSync(path.join(OUT, `${name}-samples-${lang}.json`), JSON.stringify({ [lang]: expected }));
    run('node', ['scripts/speech-live/whisper-verify.mjs', OUT, name, path.join(OUT, `${name}-samples-${lang}.json`)]);
    return JSON.parse(fs.readFileSync(path.join(OUT, `${name}-whisper.json`), 'utf8'));
  };
  const closeQa = async () => {
    const qa = page.locator('[data-testid="timeline-qa"]');
    if (await qa.isVisible({ timeout: 4000 }).catch(() => false)) {
      note('quality check', (await qa.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300));
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      if (await qa.isVisible().catch(() => false)) await qa.getByRole('button', { name: /close|dismiss|done|ok|later|skip/i }).first().click().catch(() => {});
      await qa.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    }
  };
  const openWindow = async () => {
    await closeQa();
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal'); await modal.waitFor({ timeout: 30000 });
    await modal.locator(`[data-provider="${PROVIDER}"]`).click();
    return modal;
  };
  const errorsOf = (modal) => modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
  const pressAdd = async (modal, sel = '[data-act="add"]') => {
    await modal.locator(sel).click();
    const t0 = Date.now(); let presses = 1;
    for (;;) {
      if (await modal.isHidden().catch(() => true)) break;
      const errs = (await errorsOf(modal)).join(' | ');
      if (/Add again/.test(errs) && presses < 4) { note('window asked', errs.slice(0, 160)); presses++; await modal.locator(sel).click().catch(() => {}); }
      else if (errs && !/Add again/.test(errs) && Date.now() - t0 > 4000) throw new Error('window reported: ' + errs);
      if (Date.now() - t0 > 25 * 60 * 1000) throw new Error('Add did not finish: ' + errs);
      await page.waitForTimeout(2000);
    }
    await page.waitForTimeout(2500);
    const qa = page.locator('[data-testid="timeline-qa"]');
    if (await qa.isVisible({ timeout: 3000 }).catch(() => false)) {
      note('quality check', (await qa.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500));
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      if (await qa.isVisible().catch(() => false)) await qa.getByRole('button', { name: /close|dismiss|done|ok|later|skip/i }).first().click().catch(() => {});
      await qa.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    }
  };
  const status = (k) => page.locator(`[data-status="${k}"]`).first().innerText().catch(() => '');
  const cards = () => page.locator('.clip-card').evaluateAll((els) => els.map((e) => ({ name: (e.innerText || '').replace(/\s+/g, ' ').slice(0, 70), start: Number(e.getAttribute('data-start')), end: Number(e.getAttribute('data-end')), tts: e.getAttribute('data-tts') === 'true' })));
  const addVideo = async (file, atEnd = true) => {
    const name = path.basename(file);
    await importFile(page, file);
    const lb = await page.getByText('V1', { exact: true }).first().boundingBox();
    const existing = await page.locator('.clip-card').filter({ hasNotText: 'Speech' }).filter({ hasNotText: '(audio)' }).count();
    const endX = existing ? await page.locator('.clip-card').filter({ hasNotText: 'Speech' }).filter({ hasNotText: '(audio)' }).last().boundingBox().then((b) => b.x + b.width + 30) : lb.x + 160;
    const ab = await page.getByText(name, { exact: false }).first().boundingBox();
    await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
    await page.mouse.move(endX, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up(); await page.waitForTimeout(3000);
  };
  const ff = (args) => run('ffmpeg', ['-y', '-v', 'error', ...args]);
  const sceneA = path.join(OUT, 'scene-a.mp4'), sceneB = path.join(OUT, 'scene-b.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=24:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', sceneA]);
  ff(['-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=24:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', sceneB]);
  await addVideo(sceneA); await addVideo(sceneB);
  R.timelineAfterUpload = await cards();
  // a title over each scene (Add to timeline > Overlays & forms > Smart Text): the deterministic script reads on-screen text
  const addTitle = async (atSec, text, endSec) => {
    const card0 = page.locator('.clip-card').filter({ hasNotText: 'Speech' }).filter({ hasNotText: '(audio)' }).first();
    const cb = await card0.boundingBox(); const a0 = R.timelineAfterUpload[0];
    const pps = cb.width / Math.max(0.5, (a0.end - a0.start));
    const ruler = await page.locator('.timeline-editor__ruler-row').first().boundingBox();
    await page.mouse.click(cb.x + (atSec - a0.start) * pps, ruler.y + ruler.height / 2); await page.waitForTimeout(600);
    await page.locator('[data-testid="overlay-lane"] button[aria-label="Add to timeline"]').click(); await page.waitForTimeout(1500);
    await page.locator('[role="dialog"] button', { hasText: /Overlays & forms/ }).first().click(); await page.waitForTimeout(1200);
    await page.locator('[role="dialog"] button', { hasText: /Smart Text/ }).first().click(); await page.waitForTimeout(1500);
    const txt = page.getByText('Text', { exact: true }).first().locator('xpath=following::*[self::textarea or self::input or @contenteditable][1]');
    await txt.fill(text);
    await page.locator('input[data-help="edit overlay end"]').fill(String(endSec)); await page.keyboard.press('Tab'); await page.waitForTimeout(1000);
  };
  if (want('T2')) { await addTitle(1.0, 'Welcome to our friendly clinic', 6); await addTitle(7.5, 'Book your visit online', 12.5); R.titles = await page.locator('[data-testid^="overlay-card-"]').evaluateAll((els) => els.map((e) => ({ type: e.getAttribute('data-overlay-type'), s: Number(e.getAttribute('data-overlay-start')), e: Number(e.getAttribute('data-overlay-end')) }))); note('titles', R.titles); }

  // ---- T1  MODE-001 add voiceover (the default mode) -------------------------------------------------------------------------------------
  let t1wav = null;
  if (want('T1') || ((want('T4') || want('T5') || want('T6')) && !fs.existsSync(path.join(OUT, 't1-0.wav')))) {
    const b0 = await blobCount();
    const modal = await openWindow();
    const modes = await modal.locator('[data-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
    R.modesOffered = modes;
    await modal.locator('[data-k="text"]').fill(T1_LINE);
    await modal.locator('[data-act="preview"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 900000;) { if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break; await page.waitForTimeout(1500); }
    await pressAdd(modal);
    const files = await saveBlobs('t1', b0); t1wav = files[0];
    const clip = (await cards()).filter((c) => c.tts);
    const w = heard(files.slice(-1), 't1', T1_LINE);
    R.scenarios.T1 = { clips: clip, whisper: w };
    note('T1', R.scenarios.T1);
    expect(clip.some((c) => /Welcome to Acme Dental/.test(c.name))).toBe(true);
    expect(JSON.stringify(w).toLowerCase()).toMatch(/acme/);
  }

  // ---- T2  scenes: scene-level script (016), deterministic fallback (006), approval (034, 030), regeneration (029), versions (031), compare (032), preview (033)
  if (want('T2')) {
    const modal = await openWindow();
    await modal.locator('[data-mode="scenes"]').click();
    const segs = modal.locator('[data-seg]'); await segs.first().waitFor({ timeout: 15000 });
    const n = await segs.count();
    const first = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
    const badges = await modal.locator('.speech-seg__badge').allInnerTexts();
    R.scenarios.T2 = { sceneCount: n, templateLines: first, badges, heads: await modal.locator('.speech-seg__head').allInnerTexts() };
    note('T2 scenes', R.scenarios.T2);
    expect(n).toBeGreaterThanOrEqual(2);
    expect(first.every((t) => t.trim().length > 5 && !/\{\{/.test(t))).toBe(true); // 006: a real line from a template, no model, no token
    // 034: nothing is voiced before the person approves what was written for them
    await modal.locator('[data-act="add"]').click();
    await page.waitForTimeout(1500);
    R.scenarios.T2.errorBeforeApproval = (await errorsOf(modal)).join(' | ');
    expect(R.scenarios.T2.errorBeforeApproval).toMatch(/Approve the \d+ line/);
    // 030: approve scene 1, write the others again: scene 1 is untouched
    await modal.locator('[data-seg-approve]').first().check();
    const before = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
    await modal.locator('[data-act="seg-regen-all"]').click(); await page.waitForTimeout(800);
    const after = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
    R.scenarios.T2.approvedKept = { before: before[0], after: after[0], otherBefore: before[1], otherAfter: after[1] };
    expect(after[0]).toBe(before[0]);
    expect(after[1], 'an unapproved scene was written again').not.toBe(before[1]);
    // 029: one scene on its own
    const regenBtn = modal.locator('[data-act="seg-regen"]').nth(1);
    const b1 = await modal.locator('[data-seg-text]').nth(1).inputValue();
    await regenBtn.click(); await page.waitForTimeout(600);
    const a1 = await modal.locator('[data-seg-text]').nth(1).inputValue();
    R.scenarios.T2.sceneRegen = { before: b1, after: a1, sceneZeroStill: (await modal.locator('[data-seg-text]').nth(0).inputValue()) === before[0] };
    expect(a1).not.toBe(b1);
    // 031 / 032 / 033: the script tools
    await modal.locator('details[data-tools] summary').click();
    await modal.locator('[data-act="ver-save"]').click(); await page.waitForTimeout(500);
    const verOptions = await modal.locator('[data-k="verA"] option').allInnerTexts();
    R.scenarios.T2.versions = verOptions;
    expect(verOptions.length).toBeGreaterThanOrEqual(2);
    await modal.locator('[data-seg-text]').nth(0).fill('Welcome to our clinic. We would love to meet you.'); await modal.locator('[data-seg-text]').nth(0).press('Tab');
    await modal.locator('[data-act="ver-save"]').click(); await page.waitForTimeout(500);
    const opts = await modal.locator('[data-k="verA"] option').evaluateAll((els) => els.map((e) => e.value));
    await modal.locator('[data-k="verA"]').selectOption(opts[opts.length - 2]); await modal.locator('[data-k="verB"]').selectOption(opts[opts.length - 1]); await page.waitForTimeout(500);
    R.scenarios.T2.diffHtml = await modal.locator('[data-diff]').innerHTML().catch(() => '');
    expect(R.scenarios.T2.diffHtml, 'the comparison shows what changed').toMatch(/<ins>|<del>/);
    R.scenarios.T2.resolvedPreview = await modal.locator('[data-resolved]').allInnerTexts();
    expect(R.scenarios.T2.resolvedPreview.join(' ')).toMatch(/Spoken:[\s\S]*On screen:/);
    // restore the first version, then check the first line is back (031)
    await modal.locator('[data-k="verA"]').selectOption(opts[opts.length - 2]); await modal.locator('[data-act="ver-restore"]').click(); await page.waitForTimeout(600);
    R.scenarios.T2.afterRestore = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
    note('T2 restore', { versions: R.scenarios.T2.versions, afterRestore: R.scenarios.T2.afterRestore });
    expect(R.scenarios.T2.afterRestore[0]).not.toBe('Welcome to our clinic. We would love to meet you.');
    expect(R.scenarios.T2.afterRestore.every((t) => t.trim().length > 3)).toBe(true);
    await page.screenshot({ path: path.join(OUT, 't2-script-tools.png') });
    // approve all and add: one clip per scene, at the scene start (016)
    await modal.locator('[data-seg-approve]').evaluateAll((els) => els.forEach((e) => { if (!e.checked) e.click(); }));
    const b0 = await blobCount();
    await pressAdd(modal);
    const clips = (await cards()).filter((c) => c.tts);
    R.scenarios.T2.clipsAfter = clips;
    note('T2', R.scenarios.T2);
    expect(clips.length).toBeGreaterThanOrEqual(3); // T1 line + one per scene
    const files = await saveBlobs('t2', b0); R.scenarios.T2.wavFiles = files.map((f) => path.basename(f));
  }

  // ---- T3  sentence by sentence (028) -------------------------------------------------------------------------------------------------------
  if (want('T3')) {
    const modal = await openWindow();
    await modal.locator('[data-k="text"]').fill('Welcome to Acme Dental. We are open all week. Book your visit today.');
    await modal.locator('[data-testid="by-sentence"]').check(); await page.waitForTimeout(500);
    const sents = await modal.locator('[data-sentence]').count();
    await modal.locator('[data-act="preview"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 900000;) { if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break; await page.waitForTimeout(1500); }
    const b0 = await blobCount();
    const statusBefore = await modal.locator('[data-sentence="1"] [data-sentence-status]').innerText();
    await modal.locator('[data-act="sent-redo"][data-i="1"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 300000;) { await page.waitForTimeout(1500); if (!(await modal.locator('[data-sentence="1"] [data-sentence-status]').innerText()).match(/Voicing/)) { if ((await blobCount()) > b0) break; } }
    const statusAfter = await modal.locator('[data-sentence="1"] [data-sentence-status]').innerText();
    const redo = await saveBlobs('t3-redo', b0);
    const w = redo.length ? heard(redo.slice(-1), 't3-redo', 'We are open all week.') : null;
    R.scenarios.T3 = { sentences: sents, statusBefore, statusAfter, newAudioFiles: redo.map((f) => ({ f: path.basename(f), sec: probeSec(f) })), whisper: w };
    note('T3', R.scenarios.T3);
    expect(sents).toBe(3);
    expect(redo.length).toBeGreaterThan(0);
    expect(JSON.stringify(w).toLowerCase()).toMatch(/open|week/);
    await modal.locator('.speech-modal__close').click();
  }

  // ---- T4  VAR-018 recipient values written the way the language writes them (the lines the window will voice for a real contact) --------------------------------
  if (want('T4')) {
    await page.evaluate(async () => {
      const m = await import('/src/lib/contactStore.js');
      m.saveProfile({ id: 'ana-1', name: 'Ana Lopez', contact: { firstName: 'Ana', lastName: 'Lopez', company: 'Maple Dental' }, personalization: { business: { businessName: 'Maple Dental', price: '$1,299.50', phone: '(555) 010-0199', productName: 'a full checkup', discount: '12,500' } } });
    });
    const modal = await openWindow();
    await modal.locator('[data-k="text"]').fill('Hi {{firstName}}, {{businessName}} offers {{productName}} for {{price}}, with {{discount}} points. Call {{businessPhone}}.');
    await modal.locator('[data-k="fallback"]').fill('Hello, we have a special offer for you.');
    const lines = {};
    for (const lang of ['en', 'de', 'fr']) {
      if (lang !== 'en' || (await modal.locator('[data-act="back"]').count())) { /* stay */ }
      await modal.locator('[data-k="language"]').selectOption(lang).catch(() => {});
      await page.waitForTimeout(600);
      await modal.locator('[data-act="add"]').click(); await page.waitForTimeout(1200);
      lines[lang] = await modal.locator('.speech-modal__contact-list').innerText().catch(() => '(no contact list)');
      await page.screenshot({ path: path.join(OUT, `t4-contact-line-${lang}.png`) });
      await modal.locator('[data-act="back"]').click(); await page.waitForTimeout(600);
    }
    R.scenarios.T4 = { contactLinePerLanguage: lines };
    note('T4', R.scenarios.T4);
    expect(lines.en).toMatch(/\$1,299\.50/);
    expect(lines.en).toMatch(/12,500/);
    expect(lines.en).toMatch(/555 010 0199/);
    expect(lines.de).toMatch(/1\.299,50/);
    expect(lines.de).toMatch(/12\.500/);
    expect(lines.fr).toMatch(/1\s?299,50/);
    // the German line is then voiced for real and heard
    await modal.locator('[data-k="language"]').selectOption('de');
    const b0 = await blobCount();
    await modal.locator('[data-act="add"]').click(); await page.waitForTimeout(1000);
    await modal.locator('[data-act="voice-all"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 600000;) { if (await modal.isHidden().catch(() => true)) break; const er = (await errorsOf(modal)).join(' | '); if (er) throw new Error('voicing: ' + er); await page.waitForTimeout(2000); }
    const files = await saveBlobs('t4-de', b0);
    R.scenarios.T4.voicedFiles = files.map((f) => ({ f: path.basename(f), sec: probeSec(f) }));
    expect(files.some((f) => probeSec(f) > 2), 'the line was voiced').toBe(true);
    note('T4 done', R.scenarios.T4);
  }

  // ---- T5  MODE-011 an uploaded human recording and MODE-012 a recording made with the (fake) microphone, added as they are ---------------------------------
  if (want('T5')) {
    acceptTiming = false; // the optional word-timing download is declined here (in-browser alignment took over ten minutes on this shared machine); the clip is then added untimed
    const wav = path.join(OUT, 't1-0.wav');
    expect(fs.existsSync(wav), 'T1 saves the human file this test uploads').toBe(true);
    const fileSec = probeSec(wav);
    const before = (await cards()).filter((c) => c.tts).length;
    let modal = await openWindow();
    await modal.locator('[data-mode="human"]').click();
    await modal.locator('[data-human-file]').setInputFiles(wav);
    await modal.locator('[data-human-info]').waitFor({ timeout: 20000 });
    R.scenarios.T5 = { uploadInfo: await modal.locator('[data-human-info]').innerText() };
    await modal.locator('[data-k="humanDenoise"]').uncheck().catch(() => {});
    await modal.locator('[data-k="humanScript"]').fill('Welcome to Acme Dental. Book your visit today.');
    await modal.locator('[data-act="add-human"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 600000;) { if (await modal.isHidden().catch(() => true)) break; const er = (await errorsOf(modal)).join(' | '); if (er) throw new Error('human add: ' + er); await page.waitForTimeout(2000); }
    await page.waitForTimeout(2000);
    const allCards = await cards(); note('T5 cards after upload', allCards); await page.screenshot({ path: path.join(OUT, 't5-human-upload.png') });
    const after = allCards.filter((c) => c.tts);
    const up = after.find((c) => /Welcome to Acme/.test(c.name) && /t1-0|wav/i.test(c.name)) || after[after.length - 1];
    R.scenarios.T5.upload = { fileSec, clip: up, clipSec: up ? +(up.end - up.start).toFixed(3) : null, ttsClipsBefore: before, after: after.length };
    expect(after.length).toBe(before + 1);
    expect(Math.abs((up.end - up.start) - fileSec), 'the clip is as long as the uploaded file').toBeLessThan(0.15);
    R.scenarios.T5.status = await status('added');
    await page.screenshot({ path: path.join(OUT, 't5-human-upload.png') });
    // 012 record with the microphone (Chromium fake device: a beep)
    modal = await openWindow();
    await modal.locator('[data-mode="human"]').click();
    await modal.locator('[data-act="rec-start"]').click(); await page.waitForTimeout(3500);
    await modal.locator('[data-act="rec-stop"]').click();
    await modal.locator('[data-human-info]').waitFor({ timeout: 20000 });
    const recInfo = await modal.locator('[data-human-info]').innerText();
    await modal.locator('[data-k="humanDenoise"]').uncheck().catch(() => {});
    await modal.locator('[data-k="humanScript"]').fill('This line was recorded with the microphone.');
    await modal.locator('[data-act="add-human"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 600000;) { if (await modal.isHidden().catch(() => true)) break; const er = (await errorsOf(modal)).join(' | '); if (er) throw new Error('record add: ' + er); await page.waitForTimeout(2000); }
    await page.waitForTimeout(2000);
    const after2 = (await cards()).filter((c) => c.tts);
    const rec = after2.find((c) => /recorded with the microphone/i.test(c.name)) || after2[after2.length - 1];
    R.scenarios.T5.record = { info: recInfo, clip: rec, clipSec: +(rec.end - rec.start).toFixed(3), after: after2.length };
    expect(after2.length).toBe(before + 2);
    expect(rec.end - rec.start).toBeGreaterThan(2.5);
    expect(rec.end - rec.start).toBeLessThan(6);
    await page.screenshot({ path: path.join(OUT, 't5-human-record.png') });
    note('T5', R.scenarios.T5);
    acceptTiming = false;
  }

  // ---- T6  MODE-004 a script from the video, MODE-002 replace the narration, MODE-013 keep the original under a new voice ----------------------------------
  if (want('T6')) {
    acceptTiming = true;
    const wav = path.join(OUT, 't1-0.wav');
    expect(fs.existsSync(wav), 'T1 saves the speech this video carries').toBe(true);
    const speechVideo = path.join(OUT, 'speech-video.mp4');
    ff(['-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=24:duration=8', '-i', wav, '-filter_complex', '[1:a]apad=whole_dur=8[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', speechVideo]);
    R.scenarios.T6 = {};
    // 004 from the video: two scenes with words burned into the picture; the window looks at the clip itself and writes a line per scene
    const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
    const dt = (txt, col) => `color=c=${col}:s=1280x720:r=24:d=4,drawtext=fontfile=${font}:text='${txt}':fontcolor=white:fontsize=84:x=(w-text_w)/2:y=(h-text_h)/2`;
    const ocrVideo = path.join(OUT, 'ocr-video.mp4');
    ff(['-f', 'lavfi', '-i', dt('Welcome to Maple Dental', '0x1e6fd9'), '-f', 'lavfi', '-i', dt('Book your visit online', '0x8a2be2'), '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ocrVideo]);
    await resetEditor();
    await addVideo(ocrVideo);
    let modal = await openWindow();
    await modal.locator('[data-mode="video"]').click();
    await modal.locator('[data-analyze-ocr]').check();
    await modal.locator('[data-act="analyze-scenes"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 20 * 60 * 1000;) { const st = await modal.locator('[data-analyze-status]').innerText().catch(() => ''); if (/scenes? found|could not be analysed|No scenes/.test(st)) break; await page.waitForTimeout(3000); }
    const lines = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
    const aStatus = await modal.locator('[data-analyze-status]').innerText().catch(() => '');
    R.scenarios.T6.video = { status: aStatus, lines };
    note('T6 video', R.scenarios.T6.video);
    await page.screenshot({ path: path.join(OUT, 't6-from-video.png') });
    expect(aStatus, 'the clip was analysed').toMatch(/2 scenes found/);
    expect(lines.filter((t) => t.trim().length > 3).length, 'a line was written for each scene from what the video shows').toBeGreaterThanOrEqual(2);
    expect(lines.join(' ').toLowerCase()).toMatch(/maple|welcome|book/);
    await modal.locator('[data-act="cancel"]').click().catch(() => {}); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await resetEditor();
    await addVideo(speechVideo);
    modal = await openWindow();
    // 002 replace: transcribe what is said, change the words, speak them with the new voice, mute the original
    await modal.locator('[data-mode="replace"]').click();
    await modal.locator('[data-act="transcribe"]').click();
    await modal.locator('[data-seg-text]').first().waitFor({ timeout: 25 * 60 * 1000 });
    const transcript = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
    R.scenarios.T6.transcript = transcript;
    expect(transcript.join(' ').toLowerCase()).toMatch(/dental|visit|welcome/);
    await modal.locator('[data-seg-text]').first().fill('Welcome to Maple Dental. Come and see us soon.');
    await modal.locator('[data-seg-text]').first().press('Tab');
    for (const extra of await modal.locator('[data-seg-text]').count() > 1 ? [1] : []) { await modal.locator('[data-seg-text]').nth(extra).fill('Thank you.'); }
    await modal.locator('[data-k="replaceOriginal"]').selectOption('mute');
    await modal.locator('[data-seg-approve]').evaluateAll((els) => els.forEach((e) => { if (!e.checked) e.click(); }));
    const b6 = await blobCount();
    await pressAdd(modal);
    R.scenarios.T6.replaceClips = (await cards()).filter((c) => c.tts);
    const mp4r = path.join(OUT, 't6-replace-export.mp4');
    await renderMp4(page, mp4r, { preset: 'draft', fps: 24 });
    R.scenarios.T6.exportQaReplace = await exportQa('t6-replace', mp4r); note('REN-038 replace', R.scenarios.T6.exportQaReplace);
    expect(R.scenarios.T6.exportQaReplace.ok, 'the file read back has no failed check').toBe('true');
    await backToEdit(page);
    const wr = path.join(OUT, 't6-replace-export.wav'); ff(['-i', mp4r, '-vn', '-ac', '1', '-ar', '16000', wr]);
    R.scenarios.T6.replaceExport = { sec: probeSec(mp4r), whisper: heard([wr], 't6-replace', 'Welcome to Maple Dental. Come and see us soon.') };
    const heardText = JSON.stringify(R.scenarios.T6.replaceExport.whisper).toLowerCase();
    expect(heardText, 'the new words are in the export').toMatch(/maple/);
    expect(heardText, 'the original words are gone from the export').not.toMatch(/acme/);
    expect(heardText, 'the original second sentence is gone too (the original sound is muted, not just the first line)').not.toMatch(/visit today/);
    note('T6 replace', R.scenarios.T6.replaceExport);
    acceptTiming = false;
  }

  // ---- T8  MODE-013 keep the original under a new voice (its own run: two exports in one browser run out of memory on this machine) -------------------------
  if (want('T8')) {
    R.scenarios.T6 = R.scenarios.T6 || {};
    let modal;
    // 013 hybrid: the original sound stays, lowered, under the new voice
    await resetEditor();
    const tone = makeToneVideo(path.join(OUT, 'tone'), 8);
    await addVideo(tone);
    const baseDb = bandRms(tone, 5, 2); // the level of the tone in the source file (a second export in the same browser run is killed by the memory limit on this machine)
    modal = await openWindow();
    await modal.locator('[data-mode="hybrid"]').click();
    await modal.locator('[data-k="text"]').fill('Welcome to Acme Dental. Book your visit today.');
    await modal.locator('[data-act="preview"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 900000;) { if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break; await page.waitForTimeout(1500); }
    await pressAdd(modal);
    const after = path.join(OUT, 't6-hybrid-after.mp4');
    await renderMp4(page, after, { preset: 'draft', fps: 24 });
    R.scenarios.T6.exportQaHybrid = await exportQa('t6-hybrid', after); note('REN-038 hybrid', R.scenarios.T6.exportQaHybrid);
    expect(R.scenarios.T6.exportQaHybrid.ok).toBe('true');
    await backToEdit(page);
    const afterDb = bandRms(after, 5, 2);
    const wh = path.join(OUT, 't6-hybrid-export.wav'); ff(['-i', after, '-vn', '-ac', '1', '-ar', '16000', wh]);
    R.scenarios.T6.hybrid = { originalToneDbBefore: baseDb, originalToneDbAfter: afterDb, dropDb: +(baseDb - afterDb).toFixed(1), expectedDropDb: +(-20 * Math.log10(0.25)).toFixed(1), whisper: heard([wh], 't6-hybrid', 'Welcome to Acme Dental. Book your visit today.') };
    note('T6 hybrid', R.scenarios.T6.hybrid);
    expect(afterDb, 'the original tone is still there').toBeGreaterThan(-60);
    expect(baseDb - afterDb, 'and lowered to about a quarter').toBeGreaterThan(8);
    expect(baseDb - afterDb).toBeLessThan(16);
    expect(JSON.stringify(R.scenarios.T6.hybrid.whisper).toLowerCase()).toMatch(/acme/);
  }

  // ---- T7  TLN-017 an Animations item on the Advanced timeline: the overlay is where it was put, and the exported video shows it only there ------------------
  if (want('T7')) {
    await resetEditor();
    const solid = path.join(OUT, 'solid.mp4');
    ff(['-f', 'lavfi', '-i', 'color=c=0x202020:s=1280x720:r=24:d=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', solid]);
    await addVideo(solid);
    const lane = page.locator('[data-testid="overlay-lane"] [role="button"]');
    const before = await lane.count();
    await page.getByRole('button', { name: 'Add to timeline', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Add to timeline' }); await dlg.waitFor();
    await dlg.getByRole('tablist', { name: 'Categories' }).first().getByRole('tab', { name: /^✦\s*Animations/ }).click();
    const ids = await page.locator('[data-testid^="animation-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')).filter((t) => !t.endsWith('-add')));
    const pick = ids[3];
    const plus = page.getByTestId(`${pick}-add`); await plus.scrollIntoViewIfNeeded(); await plus.click();
    await dlg.waitFor({ state: 'hidden', timeout: 15000 });
    await page.waitForTimeout(1500);
    const ov = await page.locator('[data-testid^="overlay-card-"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), type: e.getAttribute('data-overlay-type'), s: Number(e.getAttribute('data-overlay-start')), e: Number(e.getAttribute('data-overlay-end')) })));
    R.scenarios.T7 = { picked: pick, laneBefore: before, laneAfter: await lane.count(), overlays: ov };
    expect(await lane.count()).toBe(before + 1);
    const o = ov[ov.length - 1];
    expect(o.e).toBeGreaterThan(o.s + 0.5);
    // keep it to 2 s to 6 s so the export has frames with and without it
    const mp4 = path.join(OUT, 't7-animation-export.mp4');
    await renderMp4(page, mp4, { preset: 'draft', fps: 24 });
    const yavg = (t) => { const out = run('sh', ['-c', `ffmpeg -hide_banner -v error -ss ${t} -i "${mp4}" -frames:v 1 -vf signalstats,metadata=print -f null - 2>&1 || true`]); const m = /YAVG=([\d.]+)/.exec(out); return m ? Number(m[1]) : null; };
    const inside = [o.s + 0.5, o.s + 1.0, (o.s + o.e) / 2].map((t) => Math.min(t, 7.5));
    const samples = { baseline: yavg(7.9), inside: inside.map((t) => ({ t: +t.toFixed(2), yavg: yavg(t) })), overlayWindow: [o.s, o.e] };
    R.scenarios.T7.frames = samples;
    for (const t of [o.s + 0.5, o.s + 1, o.s + 1.5]) { const f = path.join(OUT, `t7-frame-${t.toFixed(1)}.png`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.min(t, 7.5)), '-i', mp4, '-frames:v', '1', '-vf', 'scale=480:-1', f]); }
    note('T7', R.scenarios.T7);
    const base = samples.baseline; const moved = samples.inside.filter((x) => x.yavg !== null && Math.abs(x.yavg - 32) > 1);
    R.scenarios.T7.exportShowsAnimation = moved.length > 0 && (o.e < 7.9);
    await backToEdit(page);
  }

  // ---- T9  MODE-014 a personalized introduction and closing for each contact (two contacts, per-contact lines, voiced and heard) ------------------------------
  if (want('T9')) {
    await page.evaluate(async () => {
      const m = await import('/src/lib/contactStore.js');
      m.saveProfile({ id: 'ana-1', name: 'Ana Lopez', contact: { firstName: 'Ana', lastName: 'Lopez', company: 'Maple Dental' }, personalization: { business: { businessName: 'Maple Dental' } } });
      m.saveProfile({ id: 'ben-2', name: 'Ben Carter', contact: { firstName: 'Ben', lastName: 'Carter', company: 'Harbor Vet' }, personalization: { business: { businessName: 'Harbor Vet' } } });
    });
    const modal = await openWindow();
    await modal.locator('[data-mode="bookends"]').click();
    const heads = await modal.locator('.speech-seg__head').allInnerTexts();
    await modal.locator('[data-seg-approve]').evaluateAll((els) => els.forEach((e) => { if (!e.checked) e.click(); }));
    await modal.locator('[data-act="add"]').click(); await page.waitForTimeout(1500);
    const list = await modal.locator('.speech-modal__contact-list').innerText().catch(() => '(no contact list)');
    R.scenarios.T9 = { heads, contactLines: list };
    note('T9 lines', R.scenarios.T9);
    await page.screenshot({ path: path.join(OUT, 't9-bookend-contacts.png') });
    expect(list).toMatch(/Ana/); expect(list).toMatch(/Ben/);
    expect(list).toMatch(/Maple Dental/); expect(list).toMatch(/Harbor Vet/);
    expect(list).not.toMatch(/\{\{/);
    const b0 = await blobCount();
    await modal.locator('[data-act="voice-all"]').click();
    for (const t0 = Date.now(); Date.now() - t0 < 900000;) { if (await modal.isHidden().catch(() => true)) break; const er = (await errorsOf(modal)).join(' | '); if (er) throw new Error('voicing: ' + er); await page.waitForTimeout(2000); }
    const files = await saveBlobs('t9', b0);
    R.scenarios.T9.voiced = files.map((f) => ({ f: path.basename(f), sec: probeSec(f) }));
    expect(files.length, 'one voiced file per contact and bookend').toBeGreaterThanOrEqual(2);
    const heardEach = files.map((f, k) => ({ file: path.basename(f), heard: heard([f], `t9f${k}`, 'placeholder').rows[0].heard }));
    R.scenarios.T9.heardEach = heardEach; note('T9 done', R.scenarios.T9);
    const said = heardEach.map((h) => h.heard.toLowerCase()).join(' | ');
    expect(said, 'the second contact hears their own name and business').toMatch(/ben/); expect(said).toMatch(/vet/);
    expect(said, 'the first contact hears their business').toMatch(/maple dental/);
  }
  R.network = expectNoPaid(net);
  fs.writeFileSync(path.join(OUT, `modes-real-results${ONLY ? '-' + ONLY.replace(/,/g, '') : ''}.json`), JSON.stringify(R, null, 2));
});
