// tests/e2e/smart-speech-extra-M-supertonic-languages.spec.js
//
// Supertonic (the "Multilingual" provider) in the REAL Smart Speech window, in several languages written in different scripts. Nothing mocked.
//   per language: Personalization Modal step 3 -> Smart Speech window -> Multilingual provider -> pick the language -> Browse voices
//   (the library, filtered to that language, shows only voices that speak it) -> real preview of one row -> Use -> window preview ->
//   Add to timeline -> render the MP4 -> ffprobe + volume + Whisper (language FORCED to the target) on the exported file.
//   mixed project: Timeline Editor, "Intro and outro" mode, each line with its OWN language and its OWN Supertonic voice -> Add ->
//   Export tab -> MP4 -> ffprobe + each language's span heard in its own language.
// SS_LANGS=es,de,ja,ko,ar,hi,ru (default) · SS_PART=langs|mixed (default both) · APP=http://127.0.0.1:3210
// Run holding the machine-wide Chromium lock:  node scripts/speech-live/run-locked.mjs c1-supertonic npx playwright test <this file>
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, probeFile, volume, whisperFiles, warmDevServer, makeTestVideo, disableTours, run } from './smart-speech-helpers.js';
import { GRID_LINES } from '../../scripts/speech-live/supertonicGridLines.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/supertonic-multilingual/real-app');
const LANGS = (process.env.SS_LANGS || 'es,de,ja,ko,ar,hi,ru').split(',');
const PART = process.env.SS_PART || 'all';
const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];
test.setTimeout(150 * 60 * 1000);
const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
const lev = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
const sim = (heard, ...refs) => Math.max(...refs.map((r) => { const x = norm(heard), y = norm(r); return !x.length && !y.length ? 1 : 1 - lev(x, y) / Math.max(x.length, y.length); }));

fs.mkdirSync(OUT, { recursive: true });
const results = { mixed: null };
const save = () => fs.writeFileSync(path.join(OUT, 'results-M-mixed.json'), JSON.stringify(results, null, 2));

/** Timeline Editor with a real uploaded video on V1 (the way a customer does it): returns when the Smart Speech lane button is ready. */
async function setupTimeline(page, source, projectName) {
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 120000 }), newProject.waitFor({ timeout: 120000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill(projectName);
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForTimeout(6000);
  const v1 = page.locator('.track-row', { hasText: /^\s*V1/ }).first();
  await page.getByText('source-video.mp4').first().dragTo(v1.locator('.track-row__clips').first(), { targetPosition: { x: 20, y: 20 } });
  await page.waitForTimeout(3000);
}

/** Export tab -> Render -> the downloaded MP4. */
async function exportMp4(page, file) {
  const qc = page.getByText('Quality check: the speech you just added');
  if (await qc.isVisible({ timeout: 4000 }).catch(() => false)) await page.getByRole('button', { name: 'Close', exact: true }).last().click().catch(() => {});
  await page.waitForTimeout(2000);
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.locator('.export-settings__render-btn').waitFor({ timeout: 30000 });
  await expect(page.locator('.export-settings__render-btn')).toBeEnabled({ timeout: 30000 });
  await page.waitForTimeout(2500);
  const dl = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  await page.locator('.export-settings__render-btn').click();
  await (await dl).saveAs(file);
}

let shared = null; // one browser context for the language tests: the 398 MB model is downloaded once and kept in its Cache Storage
const sharedCtx = async (browser) => { if (!shared) { const ctx = await newAppContext(browser); shared = { ctx, net: watchNetwork(ctx) }; await warmDevServer(ctx, APP); } return shared; };

for (const [i, code] of LANGS.entries()) {
  test(`M1 ${code}: Supertonic through the real window to an exported MP4`, async ({ browser }) => {
    test.skip(PART === 'mixed', 'part skipped');
    const { ctx, net } = await sharedCtx(browser);
    const dir = path.join(OUT, code); fs.mkdirSync(dir, { recursive: true });
    const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[M ${code}]`, k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300) ?? ''); };
    const line = GRID_LINES[code];
    const voice = VOICES[(i * 3 + 1) % VOICES.length];
    const page = await ctx.newPage();
    watchPage(page, note);
    const dispatched = () => page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })));
    const source = makeTestVideo(dir, 10);
    await setupTimeline(page, source, `Supertonic ${code}`);
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    const audio = modal.locator('audio.speech-modal__audio');
    const waitAudio = async (what) => {
      const t0 = Date.now();
      for (;;) {
        if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) return (Date.now() - t0) / 1000;
        const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
        if (errs.length) { await page.screenshot({ path: path.join(dir, `error-${what}.png`) }); throw new Error(`${code} ${what}: window reported: ${errs.join(' | ')}`); }
        if (Date.now() - t0 > 10 * 60 * 1000) throw new Error(`${code} ${what}: not finished in 10 min`);
        await page.waitForTimeout(1500);
      }
    };

    // 1. provider, then language
    await modal.locator('[data-provider="multi"]').click();
    await expect(modal.locator('[data-provider="multi"]')).toHaveAttribute('aria-checked', 'true');
    const langOptions = await modal.locator('[data-k="language"] option').evaluateAll((os) => os.map((o) => o.value));
    expect(langOptions, 'the window offers all 31 Supertonic languages').toHaveLength(31);
    await modal.locator('[data-k="language"]').selectOption(code);
    await modal.locator('[data-k="text"]').fill(line.text);
    await expect(modal.locator('[data-k="voice"] option')).toHaveCount(10);
    await page.screenshot({ path: path.join(dir, '01-window.png') });

    // 2. the library: filtered to the language, it lists only voices that speak it
    await modal.locator('[data-act="open-voices"]').click();
    const lib = modal.locator('[data-vlib]');
    await lib.waitFor();
    await lib.locator('[data-vl-f="language"]').selectOption(code);
    const keysAll = await lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-vl-row')));
    const speaks = await page.evaluate(async ({ keys, c }) => {
      const reg = await import('/src/lib/editor/agent/speechRegistry.js');
      return keys.map((k) => { const [p, ...rest] = k.split(':'); const v = reg.providerVoices(p).find((x) => x.id === rest.join(':')); return { key: k, speaks: !!v && v.languages.includes(c) }; });
    }, { keys: keysAll, c: code });
    note('library rows for the language (all providers)', { count: keysAll.length, providers: [...new Set(keysAll.map((k) => k.split(':')[0]))] });
    expect(speaks.every((x) => x.speaks), `every listed voice speaks ${code}: ${JSON.stringify(speaks.filter((x) => !x.speaks))}`).toBe(true);
    await lib.locator('[data-vl-f="provider"]').selectOption('multi');
    const keys = await lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-vl-row')));
    expect(keys.sort()).toEqual(VOICES.map((v) => `multi:${v}`).sort());
    await page.screenshot({ path: path.join(dir, '02-library.png') });
    // preview a row in the library: a real generation in this language
    const row = lib.locator(`[data-vl-row="multi:${voice}"]`);
    await lib.locator('[data-vl="text"]').fill(line.text);
    const b0 = (await dispatched()).length;
    await row.locator('[data-vl-act="preview"]').click();
    await lib.locator('[data-vl-audio]').waitFor({ timeout: 10 * 60 * 1000 });
    const libCalls = (await dispatched()).slice(b0);
    note('library preview dispatched', libCalls);
    expect(libCalls.length).toBeGreaterThanOrEqual(1);
    expect(libCalls[libCalls.length - 1]).toMatchObject({ provider: 'multi', voice, language: code });
    await row.locator('[data-vl-act="use"]').click();
    if (await modal.locator('[data-act="back"]').count()) await modal.locator('[data-act="back"]').click();
    await expect(modal.locator('[data-k="voice"]')).toHaveValue(voice);
    await expect(modal.locator('[data-k="language"]')).toHaveValue(code);

    // 3. window preview, Add
    await modal.locator('[data-k="text"]').fill(line.text);
    await audio.evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
    const p0 = (await dispatched()).length;
    await modal.locator('[data-act="preview"]').click();
    const genSec = await waitAudio('preview');
    const calls = (await dispatched()).slice(p0);
    expect(calls[calls.length - 1], 'the window dispatched the chosen voice and language').toMatchObject({ provider: 'multi', voice, language: code });
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    const prevWav = path.join(dir, 'preview.wav'); fs.writeFileSync(prevWav, Buffer.from(b64, 'base64'));
    const pp = probeFile(prevWav); expect(pp.duration).toBeGreaterThan(1.5);
    await modal.locator('[data-act="add"]').click();
    await modal.waitFor({ state: 'detached', timeout: 10 * 60 * 1000 }).catch(() => {});
    const addCalls = (await dispatched()).slice(p0 + calls.length);
    note('add dispatched', addCalls);
    expect(addCalls.every((c) => c.provider === 'multi' && c.voice === voice && c.language === code), `Add used the chosen voice and language: ${JSON.stringify(addCalls)}`).toBe(true);

    // 4. the exported MP4 (Export tab)
    const mp4 = path.join(dir, 'export.mp4');
    await exportMp4(page, mp4);
    const pr = probeFile(mp4);
    expect(pr.v?.codec_name).toBeTruthy(); expect(pr.a?.codec_name).toBeTruthy(); expect(pr.duration).toBeGreaterThan(1);
    const vol = volume(mp4);
    expect(vol.mean, 'audible').toBeGreaterThan(-50); expect(vol.max, 'not clipped').toBeLessThan(-0.05);
    await page.close();
    const h = whisperFiles(dir, `m-${code}`, [{ id: code, file: mp4, text: line.text, lang: code }])[0];
    const sc = +sim(h.heard, line.text, line.spoken).toFixed(2);
    const row2 = { language: code, voice, exportedMp4: { video: pr.v.codec_name, audio: pr.a.codec_name, duration: pr.duration, meanDb: vol.mean, maxDb: vol.max }, previewSeconds: genSec, previewDurationSec: pp.duration, libraryRowsForLanguage: keysAll.length, libraryPreviewDispatch: libCalls, addDispatch: addCalls, expected: line.text, heard: h.heard, similarity: sc };
    fs.writeFileSync(path.join(OUT, `results-M-lang-${code}.json`), JSON.stringify({ languages: [row2] }, null, 2));
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    console.log(`[M] ${code} ${voice} similarity ${sc}`);
    expect(sc, `${code}: Whisper (language forced) hears the exported MP4`).toBeGreaterThanOrEqual(0.7);
    expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  });
}

test('M2: a mixed-language project: each line has its own language and its own Supertonic voice, exported from the Timeline', async ({ browser }) => {
  test.skip(PART === 'langs', 'part skipped');
  const dir = path.join(OUT, 'mixed'); fs.mkdirSync(dir, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[mixed] ${k}`, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300) ?? ''); };
  const A = { code: 'de', voice: 'M2', ...GRID_LINES.de };
  const B = { code: 'hi', voice: 'F3', ...GRID_LINES.hi };
  const source = makeTestVideo(dir, 20);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  await context.addInitScript(() => {
    window.__audioBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = orig(b); if (b && b.size > 2000 && (/audio|wav|octet/.test(b.type || '') || !b.type)) window.__audioBlobs.push({ url: u, blob: b, type: b.type, size: b.size }); return u; };
  });
  const net = watchNetwork(context);
  const page = await context.newPage();
  page.on('dialog', (d) => { note('dialog', d.message().slice(0, 100)); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  await setupTimeline(page, source, 'Supertonic mixed');

  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="multi"]').click();
  await modal.locator('[data-mode="bookends"]').click();
  const segs = modal.locator('[data-seg]');
  await segs.first().waitFor({ timeout: 10000 });
  expect(await segs.count()).toBe(2);
  const ids = [await segs.nth(0).getAttribute('data-seg'), await segs.nth(1).getAttribute('data-seg')];
  for (const [n, x] of [A, B].entries()) {
    await segs.nth(n).locator('[data-seg-text]').fill(x.text);
    await modal.locator(`[data-seg-lang="${ids[n]}"]`).selectOption(x.code);
    const offered = await modal.locator(`[data-seg-voice="${ids[n]}"] option`).evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    note(`voices offered to the ${x.code} line`, offered);
    expect(offered, `the ${x.code} line is offered the Supertonic voice`).toContain(`multi:${x.voice}`);
    // the English-only engines are not offered for a German or Hindi line
    expect(offered.some((o) => /^(local|head):/.test(o)), 'English-only engines are not offered').toBe(false);
    await modal.locator(`[data-seg-voice="${ids[n]}"]`).selectOption(`multi:${x.voice}`);
  }
  await page.screenshot({ path: path.join(dir, '01-mixed-script.png') });
  const before = await page.evaluate(() => window.__smartSpeechDispatchLog.length);
  const blobsBefore = await page.evaluate(() => window.__audioBlobs.length);
  await modal.locator('[data-act="add"]').click();
  for (const t0 = Date.now(); ;) {
    if (!(await modal.isVisible().catch(() => false))) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) { await page.screenshot({ path: path.join(dir, 'error.png') }); throw new Error(`window reported: ${errs.join(' | ')}`); }
    if (Date.now() - t0 > 12 * 60 * 1000) throw new Error('not finished in 12 min');
    await page.waitForTimeout(1500);
  }
  const qc = page.getByText('Quality check: the speech you just added');
  if (await qc.isVisible({ timeout: 4000 }).catch(() => false)) await page.getByRole('button', { name: 'Close', exact: true }).last().click().catch(() => {});
  await page.waitForTimeout(2500);
  const calls = (await page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })))).slice(before);
  note('engine calls', calls);
  expect(calls.some((c) => c.provider === 'multi' && c.language === A.code && c.voice === A.voice), 'German line: Supertonic, its voice').toBe(true);
  expect(calls.some((c) => c.provider === 'multi' && c.language === B.code && c.voice === B.voice), 'Hindi line: Supertonic, its voice').toBe(true);

  // what was spoken, per clip, in its own language
  const blobs = await page.evaluate(async (start) => Promise.all(window.__audioBlobs.slice(start).map(async ({ blob, type }) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return { b64: btoa(s), type }; })), blobsBefore);
  const clipFiles = blobs.map((x, i) => { const f = path.join(dir, `clip-${i}.bin`); fs.writeFileSync(f, Buffer.from(x.b64, 'base64')); const w = path.join(dir, `clip-${i}.wav`); run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', w]); fs.rmSync(f); return w; });
  expect(clipFiles.length).toBeGreaterThanOrEqual(2);

  // Export tab -> MP4
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.locator('.export-settings__render-btn').waitFor({ timeout: 30000 });
  await expect(page.locator('.export-settings__render-btn')).toBeEnabled({ timeout: 30000 });
  await page.waitForTimeout(2500);
  const dl = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  await page.locator('.export-settings__render-btn').click();
  const mp4 = path.join(dir, 'mixed-export.mp4'); await (await dl).saveAs(mp4);
  const pr = probeFile(mp4); const vol = volume(mp4);
  note('exported', { video: pr.v?.codec_name, audio: pr.a?.codec_name, duration: pr.duration, ...vol });
  expect(pr.v?.codec_name).toBeTruthy(); expect(pr.a?.codec_name).toBeTruthy(); expect(vol.mean).toBeGreaterThan(-50); expect(vol.max).toBeLessThan(-0.05);
  // the two sound spans of the exported audio, each heard in its own language
  const wav = path.join(dir, 'export-16k.wav'); run('ffmpeg', ['-y', '-v', 'error', '-i', mp4, '-vn', '-ac', '1', '-ar', '16000', wav]);
  const sd = (() => { try { return run('sh', ['-c', `ffmpeg -i ${JSON.stringify(wav)} -af silencedetect=n=-45dB:d=0.8 -f null - 2>&1`]); } catch (e) { return String(e.stdout || ''); } })();
  const starts = [...sd.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]); const ends = [...sd.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const total = pr.duration; const spans = []; let cur = 0;
  for (let i = 0; i <= starts.length; i++) { const s = starts[i] ?? total; if (s - cur > 0.8) spans.push([cur, s]); cur = ends[i] ?? total; }
  note('sound spans in the exported audio', spans);
  expect(spans.length, 'two separate narrated spans').toBeGreaterThanOrEqual(2);
  const parts = [spans[0], spans[spans.length - 1]].map(([a, b], i) => { const f = path.join(dir, `export-span-${i}.wav`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.max(0, a - 0.2)), '-to', String(b + 0.2), '-i', wav, f]); return f; });
  const rows = [A, B].map((x, i) => ({ x, wavFile: parts[i] }));
  const heard = rows.flatMap(({ x, wavFile }) => { return whisperFiles(dir, `mixed-${x.code}`, [{ id: x.code, file: wavFile, text: x.text, lang: x.code }]); });
  results.mixed = { video: pr.v.codec_name, audio: pr.a.codec_name, duration: pr.duration, meanDb: vol.mean, maxDb: vol.max, spans, engineCalls: calls,
    lines: [A, B].map((x, i) => ({ language: x.code, voice: x.voice, expected: x.text, heard: heard[i].heard, similarity: +sim(heard[i].heard, x.text, x.spoken).toFixed(2) })) };
  save();
  for (const l of results.mixed.lines) expect(l.similarity, `${l.language} heard in the mixed export`).toBeGreaterThanOrEqual(0.7);
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
  await context.close();
});
