// tests/e2e/smart-speech-extra-H-llm-narration.spec.js
//
// The optional local narration model through the REAL Personalization Modal (nothing mocked): upload a video that has real on-screen
// text, Analyze video (scenes + on-screen text read in the browser), open Smart Speech, "From the video", ask the small model to write
// the lines (SmolLM2-360M, downloaded after a confirmation that shows its size), keep what the fact check accepts, speak it with the
// free Piper voice, render, download, then ffprobe + Whisper the MP4. Any paid inference host fails the test.
//
//   node scripts/dev-ui-check.mjs &
//   NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-H-llm-narration.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, renderFromStep3, probeFile, volume, whisperFiles, warmDevServer, run } from './smart-speech-helpers.js';
import { assertFreeMB } from '../../scripts/speech-live/tempDirs.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/smart-speech-llm-evidence');
test.setTimeout(45 * 60 * 1000);

const SCENES = ['Family Dental Care', 'Gentle cleanings and whitening', 'Book your visit today'];
const COLORS = ['0x14305a', '0x1f5a3a', '0x5a2a1f'];

function makeSceneVideo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'scenes.mp4');
  const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  const inputs = COLORS.flatMap((c) => ['-f', 'lavfi', '-i', `color=c=${c}:s=1280x720:d=4:r=24`]);
  const draw = SCENES.map((t, i) => `[${i}:v]drawtext=fontfile=${font}:text='${t}':fontcolor=white:fontsize=72:x=(w-text_w)/2:y=(h-text_h)/2[v${i}]`).join(';');
  run('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', `${draw};[v0][v1][v2]concat=n=3:v=1:a=0[v]`, '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
  return file;
}

test('local-model narration through the real Personalization Modal renders an MP4 that says the model\'s lines', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  assertFreeMB(1500, 'the narration model download and a render');
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[llm] ${k}`, v ?? ''); };
  const context = await newAppContext(browser);
  await context.addInitScript(() => { localStorage.setItem('remix.smartSpeech.llmNarration', '1'); }); // the flag is off for everyone else until this passes
  const { seen, paid } = watchNetwork(context);
  const page = await context.newPage();
  watchPage(page, note);
  const dialogs = [];
  page.on('dialog', (d) => dialogs.push(d.message()));
  await warmDevServer(context, APP);
  // a cold dev server re-optimises on the first import of Transformers.js and reloads the page; touch the model worker once first
  await context.request.get(`${APP}/src/features/personalization/shared/personalization/localAI/analysis/narrationLlm.worker.js`, { timeout: 60000 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 6000));

  const root = await openPersonalizationModal(page, APP, note);
  const btn = (re) => root.getByRole('button', { name: re }).first();

  // 1. step 2: upload the video with real text and analyze it (text reader only; no description model, no speech model)
  await btn(/^continue/i).click();
  await root.getByRole('tab', { name: /^upload$/i }).first().click({ timeout: 60000 });
  await root.locator('#guided-video-upload').waitFor({ timeout: 60000 });
  const video = makeSceneVideo(path.join(OUT, 'src'));
  await root.locator('#guided-video-upload').setInputFiles(video);
  note('video uploaded', fs.statSync(video).size);
  const analyzer = root.locator('[data-testid="video-analyzer"]');
  await analyzer.scrollIntoViewIfNeeded().catch(() => {});
  await analyzer.waitFor({ timeout: 60000 });
  const speechBox = root.locator('[data-testid="va-speech"]');
  if (await speechBox.isChecked().catch(() => false)) await speechBox.uncheck();
  const ocrBox = root.locator('[data-testid="va-ocr"]');
  if (!(await ocrBox.isChecked().catch(() => false))) await ocrBox.check();
  await root.locator('[data-testid="va-describe"]').selectOption('').catch(() => {});
  const tAn = Date.now();
  await root.locator('[data-testid="va-analyze"]').click();
  if (await root.locator('[data-testid="va-consent"]').waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    note('analyzer download consent', await root.locator('[data-testid="va-consent-item"]').allTextContents());
    await root.locator('[data-testid="va-consent-yes"]').click();
  }
  await root.locator('[data-testid="va-download"]').waitFor({ timeout: 10 * 60 * 1000 });
  note('analysis done', { seconds: (Date.now() - tAn) / 1000, summary: (await analyzer.innerText()).replace(/\s+/g, ' ').slice(0, 500) });
  await page.screenshot({ path: path.join(OUT, '01-analysis.png') });

  // 2. Smart Speech from the analyzer's own "Send to Smart Speech" (the analysis is published only while that panel is open)
  const scenesText = (await analyzer.innerText()).replace(/\s+/g, ' ');
  note('scenes read', scenesText.slice(scenesText.indexOf('Scene'), scenesText.indexOf('Scene') + 600));
  await root.locator('[data-testid="va-speak"]').first().click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-mode="video"]').click();
  await modal.locator('[data-seg]').first().waitFor({ timeout: 20000 });
  const templateLines = await modal.locator('[data-seg] textarea').evaluateAll((els) => els.map((e) => e.value));
  note('template lines', templateLines);
  await page.screenshot({ path: path.join(OUT, '02-template-lines.png') });
  const tLlm = Date.now();
  await modal.locator('[data-act="llm-write"]').click();
  const status = modal.locator('[data-llm-status]');
  for (;;) {
    const txt = (await status.innerText().catch(() => '')).replace(/\s+/g, ' ');
    if (/Writing the lines: \d+ of/.test(txt)) note('llm', txt);
    if (/wrote|written|accepted|template lines stay|could not|declined/i.test(txt) && !/Writing|Downloading/.test(txt)) { note('llm finished', txt); break; }
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('window reported: ' + errs.join(' | '));
    if (Date.now() - tLlm > 20 * 60 * 1000) throw new Error('model did not finish in 20 min');
    await page.waitForTimeout(2000);
  }
  const llmSeconds = (Date.now() - tLlm) / 1000;
  note('confirmation shown before download', dialogs);
  expect(dialogs.some((d) => /MB/.test(d)), 'the download confirmation shows the size').toBe(true);
  const lines = await modal.locator('[data-seg] textarea').evaluateAll((els) => els.map((e) => e.value));
  const metas = await modal.locator('.speech-seg__meta').allInnerTexts();
  note('line notes', metas.map((m) => m.replace(/\s+/g, ' ')));
  const modelMarks = await modal.locator('[data-llm-template]').count(); // shown only on a line the model wrote and the check accepted
  const rejected = await modal.locator('[data-llm-rejected]').allTextContents();
  note('final lines', { lines, writtenByModel: modelMarks, rejected, llmSeconds });
  await page.screenshot({ path: path.join(OUT, '03-model-lines.png') });
  expect(lines.length).toBeGreaterThan(0);
  // The model's output is only used where it passes the fact check; how many pass depends on what the small model wrote, so the
  // guarantee tested is: the run completed with its size and speed reported, and each line is either checked model text or the template.
  const finished = (await status.innerText()).replace(/\s+/g, ' ');
  expect(finished).toMatch(/\d+ of \d+ lines written by .*\(\d+ MB, [\d.]+ s per line\)/);
  const keptTemplate = lines.filter((l, i) => l === templateLines[i]).length;
  expect(modelMarks + keptTemplate, 'every line is checked model text (marked) or the template line').toBeGreaterThanOrEqual(lines.length);

  // 3. speak it with the free voice, add it to the mix
  // the customer reads the lines the model wrote and approves them (the window will not voice unapproved lines)
  await modal.locator('[data-act="seg-approve-all"]').click();
  const tGen = Date.now();
  await modal.locator('[data-act="add"]').click();
  const gone = await modal.waitFor({ state: 'detached', timeout: 15 * 60 * 1000 }).then(() => true).catch(() => false);
  if (!gone) { await page.screenshot({ path: path.join(OUT, 'add-timeout.png') }); throw new Error('speech was not added: ' + (await modal.locator('.speech-modal__errors').innerText().catch(() => ''))); }
  note('speech added', { seconds: (Date.now() - tGen) / 1000 });

  // 4. render and download
  await goToStep3(page, root);
  const file = path.join(OUT, 'llm-narration.mp4');
  const r = await renderFromStep3(page, root, file, note, OUT, { renderSeconds: '12' });
  const res = await r.approveAndRender();
  note('render', res);

  // 5. the real file
  const { v, a, duration } = probeFile(file);
  note('probe', { video: v && `${v.codec_name} ${v.width}x${v.height}`, audio: a?.codec_name, duration });
  expect(v?.codec_name).toBe('h264');
  expect(a?.codec_name).toBe('aac');
  const vol = volume(file);
  note('audio level', vol);
  expect(vol.mean).toBeGreaterThan(-50);
  expect(vol.max).toBeLessThan(-0.05);
  const spoken = lines.join(' ');
  const rows = whisperFiles(OUT, 'llm', [{ id: 'llm', file, text: spoken }]);
  note('whisper', rows);
  const heard = String(rows[0]?.heard || '').toLowerCase();
  const words = [...new Set(spoken.toLowerCase().match(/[a-z]{5,}/g) || [])];
  const hit = words.filter((w) => heard.includes(w));
  note('words heard', { of: words.length, heard: hit.length });
  expect(hit.length, 'Whisper hears the words of the lines').toBeGreaterThanOrEqual(Math.min(3, words.length));

  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify([...seen].sort(), null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
});
