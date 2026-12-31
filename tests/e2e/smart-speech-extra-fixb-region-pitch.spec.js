// tests/e2e/smart-speech-extra-fixb-region-pitch.spec.js
//
// REAL Smart Speech window (opened from the Personalization Modal), nothing mocked.
//   ENG-079  voice library > Region filter: en-GB, es-MX and pt-BR list only voices of that region; one voice of each is previewed (real Piper in the browser),
//            the audio is saved so scripts/speech-live/whisper-verify.mjs can check that Whisper hears the line in the right LANGUAGE (it cannot judge accent).
//   LIB-022  no pitch slider on any free engine (local, head, piper, multi, sherpa); the paid MiniMax engine still has one.
// Run: APP=http://127.0.0.1:3651 node scripts/speech-live/run-locked.mjs fixb-region npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-fixb-region-pitch.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3651';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/fixb/region-pitch');
const REGIONS = [['en-GB', 'piper:en_GB-', 'en'], ['es-MX', 'piper:es_MX-', 'es'], ['pt-BR', 'piper:pt_BR-', 'pt']];
test.setTimeout(40 * 60 * 1000);

test('ENG-079 region filter lists and speaks en-GB, es-MX, pt-BR; LIB-022 no pitch control on free engines', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[fixb]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 400) ?? ''); };
  const ctx = await newAppContext(browser);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill('Hello there.');
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const R = { regions: [], pitch: {} };

  // ---- LIB-022: pitch ----
  for (const p of ['local', 'head', 'piper', 'multi', 'sherpa', 'minimax']) {
    const btn = modal.locator(`[data-provider="${p}"]`);
    if (!(await btn.count())) { R.pitch[p] = 'provider button not present'; continue; }
    await btn.click();
    await expect(btn).toHaveAttribute('aria-checked', 'true');
    R.pitch[p] = { pitchSliders: await modal.locator('[data-k="pitch"]').count(), pitchWords: await modal.locator('.speech-modal__sliders').innerText().then((t) => /pitch/i.test(t)).catch(() => false) };
  }
  note('pitch controls per engine', R.pitch);
  for (const p of ['local', 'head', 'piper', 'multi', 'sherpa']) if (typeof R.pitch[p] === 'object') expect(R.pitch[p].pitchSliders, `${p} must not show a pitch slider`).toBe(0);
  expect(R.pitch.minimax.pitchSliders, 'the paid MiniMax engine keeps its real pitch input').toBe(1);
  await page.screenshot({ path: path.join(OUT, 'pitch-minimax.png') });
  await modal.locator('[data-provider="piper"]').click();
  await page.screenshot({ path: path.join(OUT, 'pitch-none-piper.png') });

  // ---- ENG-079: the region filter in the voice library ----
  await modal.locator('[data-act="open-voices"]').click();
  const lib = modal.locator('[data-vlib]');
  await lib.waitFor();
  await lib.locator('[data-vl-f="provider"]').selectOption('piper');
  const options = await lib.locator('[data-vl-f="locale"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  R.regionOptions = options; note('region options', options);
  for (const code of ['en-GB', 'en-US', 'es-ES', 'es-MX', 'pt-BR', 'pt-PT', 'fr-FR']) expect(options, `region ${code} is offered`).toContain(code);
  const sample = await page.evaluate(async () => { const m = await import('/src/lib/editor/agent/speechSamples.js'); return Object.fromEntries(['en', 'es', 'pt'].map((l) => [l, m.SAMPLE_LINES[l]])); });
  const expected = {};
  for (const [code, prefix, lang] of REGIONS) {
    await lib.locator('[data-vl-f="locale"]').selectOption(code);
    await lib.locator('[data-vl="showoff"]').uncheck().catch(() => {});
    const keys = await lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-vl-row')));
    note(`region ${code}`, keys);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((k) => k.startsWith(prefix)), `${code}: every row is a ${prefix} voice`).toBe(true);
    await page.screenshot({ path: path.join(OUT, `region-${code}.png`) });
    const key = keys[0];
    const row = lib.locator(`[data-vl-row="${key}"]`);
    await lib.locator('[data-vl="text"]').fill('');
    await row.locator('[data-vl-act="preview"]').click();
    await lib.locator('[data-vl-audio]').waitFor({ timeout: 8 * 60 * 1000 });
    const b64 = await lib.locator('[data-vl-audio]').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    const id = key.split(':')[1];
    const file = path.join(OUT, `region-${id}__${lang}.wav`);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    const p = probeFile(file); const vol = volume(file);
    expect(p.duration).toBeGreaterThan(1); expect(vol.mean).toBeGreaterThan(-50);
    expected[`${id}__${lang}`] = sample[lang];
    R.regions.push({ region: code, rows: keys.length, voices: keys, previewed: key, language: lang, seconds: p.duration, meanDb: vol.mean, expectedText: sample[lang] });
    // clear the preview audio so the next region waits for its own
    await lib.locator('[data-vl-audio]').evaluate((el) => el.remove()).catch(() => {});
  }
  fs.writeFileSync(path.join(OUT, 'samples.json'), JSON.stringify(expected, null, 1));
  R.network = expectNoPaid(net);
  fs.writeFileSync(path.join(OUT, 'results-playwright.json'), JSON.stringify(R, null, 1));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 1));
  await ctx.close();
});
