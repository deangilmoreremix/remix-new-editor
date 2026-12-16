// tests/e2e/smart-speech-extra-N-recipient-language.spec.js
//
// Per-recipient language through the REAL batch panel (Personalization Modal > Batch personalized MP4 videos):
// a CSV "Language" column + "Translate each recipient's line ..." drives, per recipient, the translation of the spoken line and of the
// on-screen headline / offer / call to action, the voice of that language, the captions (burned in), and the exported MP4.
//   Sarah (en, the script's language), Carlos (es), Layla (ar). Names, business names and the product name "SmartBrace" must survive.
//   APP=http://127.0.0.1:3214 SS_OUT=<dir> SS_PROFILE=<profile> SS_LANGDIR=<tessdata dir>
//   node scripts/speech-live/run-locked.mjs c2-gcap npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-N
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, tickFeature, probeFile, volume, whisperFiles, run } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3214';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/translation-captions-v2/recipient-language');
const PROFILE = process.env.SS_PROFILE;
const LANGDIR = process.env.SS_LANGDIR;
test.setTimeout(90 * 60 * 1000);

const ROWS = [['Sarah', 'Maple Dental', 'en'], ['Carlos', 'Noor Dental', 'es'], ['Layla', 'Noor Dental', 'ar']];
// a fourth recipient has no Offer: it is stopped before anything is spoken or drawn (never a literal {{offer}})
const csv = ['First name,Business,Offer,CTA,Language', ...ROWS.map(([n, b, l]) => `${n},${b},Free dental checkup,Book your visit today,${l}`), 'Dan,Pine Dental,,Book your visit today,es'].join('\n');
const SCRIPT = 'Hi {{firstName}}, this video is for {{businessName}}. Ask about our SmartBrace plan and book your free checkup today.';
const ocr = (files, lang) => { if (!LANGDIR) return {}; process.env.OCR_LANG = lang; return JSON.parse(run('node', ['scripts/speech-live/ocr-frames.mjs', LANGDIR, ...files])); };

test('N: per-recipient language (CSV Language column) -> translated speech, on-screen text and captions in each MP4', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[N]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    viewport: { width: 1500, height: 1000 }, acceptDownloads: true,
    executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-gpu'],
    ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
  });
  await disableTours(ctx);
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('n-clean')) { sessionStorage.setItem('n-clean', '1'); localStorage.removeItem('remix.smartSpeech.tm.v1'); const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } }); for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v); } });
  const net = watchNetwork(ctx);
  const page = ctx.pages()[0] || await ctx.newPage();
  watchPage(page, note);
  await warmDevServer(ctx, APP);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  // the approved design has a headline, an offer and a call to action on screen (their text is replaced per recipient)
  await root.locator('#guided-headline').fill('Welcome to our clinic', { timeout: 60000 });
  await root.locator('#guided-offer').fill('Free dental checkup').catch(() => {});
  await root.locator('#guided-cta').fill('Book your visit today').catch(() => {});

  await tickFeature(root, 'batch-video-mp4');
  const panel = root.locator('[data-testid="batchvid-panel"]');
  await panel.waitFor({ timeout: 30000 });
  // the browser profile keeps an earlier finished batch: clear it so this run makes its own videos
  const clear = panel.locator('[data-testid="batchvid-clear"]');
  if (await clear.isVisible({ timeout: 5000 }).catch(() => false)) await clear.click();
  await panel.locator('[data-testid="batchvid-provider"]').selectOption('piper');
  await panel.locator('[data-testid="batchvid-script"]').fill(SCRIPT);
  await panel.locator('[data-testid="batchvid-visual-headline"]').fill('Welcome to {{businessName}}');
  await panel.locator('[data-testid="batchvid-visual-offer"]').fill('{{offer}}');
  await panel.locator('[data-testid="batchvid-visual-cta"]').fill('{{callToAction}}');
  await panel.locator('[data-testid="batchvid-csv-text"]').fill(csv);
  await panel.locator('[data-testid="batchvid-csv-read"]').click();
  await panel.locator('[data-testid="batchvid-mapping"]').waitFor();
  const mappingText = await panel.locator('[data-testid="batchvid-mapping"]').innerText();
  note('mapping', mappingText.replace(/\s+/g, ' ').slice(0, 300));
  await panel.locator('[data-testid="batchvid-size"]').selectOption('540');
  await panel.locator('[data-testid="batchvid-concurrency"]').selectOption('1');
  await panel.locator('[data-testid="batchvid-consent"]').check();

  // Without translation the Spanish and Arabic recipients have no voice that matches: shown BEFORE anything is made
  const before = await panel.locator('[data-testid="batchvid-summary-pre"]').innerText();
  note('without translation', before);
  await page.screenshot({ path: path.join(OUT, '01-before-translate-on.png') });

  await panel.locator('[data-testid="batchvid-translate"]').check();
  await panel.locator('[data-testid="batchvid-keep-words"]').fill('SmartBrace');
  await panel.locator('[data-testid="batchvid-translate-consent"]').check();
  await expect(panel.locator('[data-testid="batchvid-summary-pre"]')).toContainText('4 recipients · 3 ready');
  const checksText = (await panel.locator('[data-testid="batchvid-checks"]').innerText()).replace(/\s+/g, ' ');
  note('recipient checks', checksText);
  expect(checksText).toMatch(/Pine Dental[^·]*Missing offer/i);
  expect(checksText, 'the resolved line is shown for each ready recipient').toMatch(/Hi Sarah, this video is for Maple Dental/);
  expect(checksText).not.toMatch(/\{\{/);
  await panel.locator('[data-testid="batchvid-approve"]').check();
  await page.screenshot({ path: path.join(OUT, '02-translate-on.png') });
  const hostsBefore = new Set(net.seen);
  await panel.locator('[data-testid="batchvid-start"]').click();
  const t0 = Date.now();
  for (;;) {
    const s = await panel.locator('[data-testid="batchvid-summary"]').innerText({ timeout: 8000 }).catch(() => '');
    if (/Finished · 3 of 3 done/.test(s)) break;
    if (/Finished/.test(s) && !/3 of 3 done/.test(s)) { await page.screenshot({ path: path.join(OUT, 'failed.png') }); throw new Error('batch finished with failures: ' + (await panel.locator('[data-testid="batchvid-jobs"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600)); }
    const err = await panel.locator('[data-testid="batchvid-error"]').innerText({ timeout: 1500 }).catch(() => '');
    if (err) throw new Error('batch panel error: ' + err);
    if (Date.now() - t0 > 40 * 60 * 1000) throw new Error(`not finished in 40 min; last: ${s}`);
    await page.waitForTimeout(3000);
  }
  note('batch finished', (Date.now() - t0) / 1000);
  await page.screenshot({ path: path.join(OUT, '03-finished.png') });
  const jobTexts = await panel.locator('[data-testid="batchvid-job-translation"]').allInnerTexts();
  note('job translation lines', jobTexts);

  const dlm = page.waitForEvent('download', { timeout: 60000 });
  await panel.locator('[data-testid="batchvid-manifest"]').click();
  const mf = path.join(OUT, 'manifest.json'); await (await dlm).saveAs(mf);
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  const items = manifest.items ?? manifest.videos ?? manifest.recipients ?? [];
  note('manifest items', items.map((i) => ({ file: i.file, language: i.language, voice: i.voice, translation: i.translation, spokenText: i.spokenText, onScreen: i.onScreen })));

  const files = [];
  for (let i = 0; i < ROWS.length; i++) {
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await panel.locator('[data-testid="batchvid-job"]').nth(i).locator('[data-testid="batchvid-save"]').click();
    const f = path.join(OUT, `recipient-${ROWS[i][0].toLowerCase()}-${ROWS[i][2]}.mp4`); await (await dl).saveAs(f); files.push(f);
  }
  const results = [];
  for (let i = 0; i < ROWS.length; i++) {
    const [name, biz, lang] = ROWS[i];
    const it = items.find((x) => /^[^_]*__/.test(x.file ?? '') && (x.file || '').includes(`${biz.replace(/ /g, '_')}`) && x.language === lang) ?? items.find((x) => x.language === lang);
    const p = probeFile(files[i]); const vol = volume(files[i]);
    expect(p.v?.codec_name).toBe('h264'); expect(p.a?.codec_name).toBe('aac'); expect(vol.mean).toBeGreaterThan(-50);
    results.push({ name, biz, lang, file: path.basename(files[i]), ...vol, duration: p.duration, size: `${p.v?.width}x${p.v?.height}`, item: it });
  }
  // the manifest says what was translated and spoken
  const [en, es, ar] = results;
  expect(en.item?.translation, 'the script-language recipient is not translated').toBeUndefined();
  expect(es.item?.translation?.to).toBe('es'); expect(ar.item?.translation?.to).toBe('ar');
  expect(es.item.voice).toMatch(/^es_/); expect(ar.item.voice).toMatch(/^ar_/);
  expect(es.item.spokenText).toContain('Carlos'); expect(es.item.spokenText).toContain('Noor Dental'); expect(es.item.spokenText).toContain('SmartBrace');
  expect(ar.item.spokenText).toContain('Layla'); expect(ar.item.spokenText).toContain('SmartBrace');
  expect(es.item.spokenText.toLowerCase()).not.toMatch(/\b(this video|book|free checkup|ask about)\b/);
  expect(ar.item.spokenText).toMatch(/[؀-ۿ]/);
  expect(es.item.translation.onScreenTranslated).toBeGreaterThan(0);
  expect(es.item.onScreen.cta ?? '').not.toMatch(/Book your visit/i);
  expect(en.item.spokenText).toContain('Sarah');
  expect(items.length, 'the recipient with a missing value made no video').toBe(3);
  expect(JSON.stringify(items.map((i) => [i.spokenText, i.onScreen])), 'no unfilled {{token}} in the spoken line or on-screen text').not.toMatch(/\{\{/);

  // Whisper on each MP4's audio, in the recipient's language, against the translated line
  const heard = whisperFiles(OUT, 'n', results.map((r) => ({ id: r.name.toLowerCase(), file: path.join(OUT, r.file), text: (r.lang === 'ar' ? r.item.spokenText.replace(/[A-Za-z][A-Za-z0-9'-]*/g, ' ') : r.item.spokenText).replace(/[$€£]/g, ''), lang: r.lang })));
  // Arabic: the Arabic voice reads the protected Latin words (names, product) as Arabic sounds, so the Arabic WORDS are what is compared (threshold unchanged, 0.6)
  results.forEach((r) => { const h = heard.find((x) => x.id === r.name.toLowerCase()); r.heard = h.heard; r.similarity = h.similarity; });
  note('whisper', results.map((r) => ({ name: r.name, lang: r.lang, similarity: r.similarity, heard: r.heard })));
  results.forEach((r) => expect(r.similarity, `Whisper (${r.lang}) agreement for ${r.name}: ${r.heard}`).toBeGreaterThan(0.6));

  // on-screen text read from frames: captions and the headline / offer / call to action in the recipient's language
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const times = [1.2, 2.5, 3.8, 5.0, 6.5].filter((t) => t < r.duration - 0.2);
    const fr = times.map((t, k) => { const f = path.join(OUT, `frame-${r.name.toLowerCase()}-${k}.png`); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', path.join(OUT, r.file), '-frames:v', '1', f]); return f; });
    const text = ocr(fr, r.lang === 'ar' ? 'ara+eng' : r.lang === 'es' ? 'spa+eng' : 'eng');
    r.frames = fr.map((f, k) => ({ t: times[k], file: path.basename(f), ocr: text[f] }));
  }
  note('frames', results.map((r) => ({ name: r.name, frames: r.frames })));
  const all = (r) => r.frames.map((f) => f.ocr || '').join(' ');
  results[0].onScreenEnglish = /welcome|dental|checkup|book|maple/i.test(all(results[0]));
  results[1].onScreenSpanish = /bienvenid|clínica|clinica|cita|visita|gratis|revisi|reserva|hola|carlos|noor/i.test(all(results[1]));
  results[2].onScreenArabic = (all(results[2]).match(/[؀-ۿ]/g) || []).length;
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results: results.map(({ item, ...r }) => ({ ...r, translation: item?.translation, voice: item?.voice, onScreen: item?.onScreen })), jobTexts, hostsAdded: [...net.seen].filter((h) => !hostsBefore.has(h)).sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  expect(results[1].onScreenSpanish, 'Spanish words drawn in the Spanish recipient frames: ' + all(results[1])).toBe(true);
  expect(results[2].onScreenArabic, 'Arabic letters drawn in the Arabic recipient frames').toBeGreaterThan(3);
  await ctx.close();
});
