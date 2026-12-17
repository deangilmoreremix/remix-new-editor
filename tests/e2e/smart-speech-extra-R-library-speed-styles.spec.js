// tests/e2e/smart-speech-extra-R-library-speed-styles.spec.js
//
// LIB rows in the REAL Smart Speech window:
//   Speed control: the slider at 0.6x, 1.0x and 1.6x on one real Piper voice; the finished audio gets shorter as the slider goes up, the window's
//     measured duration equals ffprobe of the same audio.
//   Styles: only styles an engine can really produce are shown. The "Style it can produce" filter and the Recommended list are read for each
//     engine: free in-browser engines offer none, the cloud and worker engines that take a delivery instruction offer them.
//   Download progress: the "Downloading the voice model N%" line while a voice file is fetched (a Piper voice not downloaded before).
//   Pitch: the slider exists only for an engine with pitch control.
// APP=http://127.0.0.1:3222
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3222';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-languages-library/library');
const LINE = 'Hi Sarah, welcome to Acme Dental. We would love to see you this week.';
const STYLES = ['Professional', 'Friendly', 'Promotional', 'Conversational', 'Storytelling', 'Energetic', 'Calm', 'Corporate', 'Educational', 'Documentary', 'Customer service', 'Sales presentation', 'Video outreach', 'Podcast narration'];
test.setTimeout(60 * 60 * 1000);

test('R: speed measured on real audio, styles only where producible, download progress, pitch only where supported', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[R]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300) ?? ''); };
  const ctx = await newAppContext(browser);
  await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx);
  const page = await ctx.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const audio = modal.locator('audio.speech-modal__audio');
  const R = { speed: [], styles: {}, recommended: {}, progress: null, pitch: {} };
  const clear = () => audio.evaluate((el) => { el.removeAttribute('src'); el.hidden = true; }).catch(() => {});
  const waitAudio = async () => {
    const t0 = Date.now(); const pcts = [];
    for (;;) {
      if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) return pcts;
      const busy = modal.locator('.is-busy');
      if (await busy.count()) { const pc = await busy.first().getAttribute('data-progress').catch(() => null); if (pc) pcts.push(Number(pc)); }
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) throw new Error('window reported ' + errs.join(' | '));
      if (Date.now() - t0 > 8 * 60 * 1000) throw new Error('not finished');
      await page.waitForTimeout(150);
    }
  };

  // ---- download progress + speed on Piper ---------------------------------------------------------------------------------------------------------
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="voice"]').selectOption('en_US-ryan-medium');
  await modal.locator('[data-k="text"]').fill(LINE);
  expect(await modal.locator('[data-model-status]').getAttribute('data-model-status')).toBe('not-downloaded');
  expect(await modal.locator('[data-k="pitch"]').count(), 'Piper has no pitch control, so the window shows none').toBe(0);
  R.pitch.piper = 'no slider';
  for (const speed of [1.0, 0.6, 1.6]) {
    await modal.locator('[data-k="speed"]').evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, speed);
    expect(Number(await modal.locator('[data-k="speed"]').inputValue())).toBeCloseTo(speed, 2);
    await clear();
    await modal.locator('[data-act="preview"]').click();
    const pcts = await waitAudio();
    if (speed === 1.0) { R.progress = { percentsSeen: [...new Set(pcts)], first: pcts[0], last: pcts[pcts.length - 1] }; note('download progress', R.progress); }
    const rep = modal.locator('[data-run-report]');
    const shown = Number(/([\d.]+) s measured/.exec(await rep.locator('[data-r="duration"]').innerText())[1]);
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    const wav = path.join(OUT, `speed-${speed}.wav`); fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
    const dur = probeFile(wav).duration;
    expect(Math.abs(shown - dur), `speed ${speed}: window duration equals ffprobe`).toBeLessThan(0.06);
    R.speed.push({ speed, windowSec: shown, ffprobeSec: dur });
    note('speed', R.speed[R.speed.length - 1]);
  }
  const by = Object.fromEntries(R.speed.map((r) => [r.speed, r.ffprobeSec]));
  expect(by[0.6], '0.6x is slower than 1.0x').toBeGreaterThan(by[1.0] * 1.2);
  expect(by[1.6], '1.6x is faster than 1.0x').toBeLessThan(by[1.0] * 0.85);
  await page.screenshot({ path: path.join(OUT, 'speed-window.png') });

  // ---- the voice library: styles ------------------------------------------------------------------------------------------------------------------------
  await modal.locator('[data-act="open-voices"]').click();
  const lib = modal.locator('[data-vlib]');
  await lib.waitFor();
  const styleOptions = async () => lib.locator('[data-vl-f="style"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  const providers = await lib.locator('[data-vl-f="provider"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  note('providers in the library', providers);
  const allStyleOpts = await styleOptions();
  note('style filter options (all engines)', allStyleOpts);
  for (const p of providers) {
    await lib.locator('[data-vl-f="provider"]').selectOption(p);
    const counts = {};
    for (const st of STYLES) {
      await lib.locator('[data-vl-f="style"]').selectOption(allStyleOpts.includes(st) ? st : '').catch(() => {});
      counts[st] = allStyleOpts.includes(st) ? await lib.locator('[data-vl-row]').count() : 0;
    }
    await lib.locator('[data-vl-f="style"]').selectOption('');
    R.styles[p] = counts;
    const free = ['local', 'head', 'piper', 'multi', 'sherpa'].includes(p);
    if (free) expect(Object.values(counts).every((n) => n === 0), `${p}: a free engine has no delivery control, so no voice is listed under any style: ${JSON.stringify(counts)}`).toBe(true);
  }
  expect(Object.values(R.styles.openai).every((n) => n > 0), 'OpenAI takes a delivery instruction: its voices are listed under every style').toBe(true);
  await lib.locator('[data-vl-f="provider"]').selectOption('');
  await page.screenshot({ path: path.join(OUT, 'library-styles.png') });
  // Recommended: each style's list holds only engines that can produce it; for a free-only choice it says so
  await lib.locator('[data-vl-tab="recommended"]').click();
  for (const s of STYLES) {
    await lib.locator('[data-vl="usecase"]').selectOption(`style:${s}`);
    const rows = await lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-vl-row').split(':')[0]));
    const provs = [...new Set(rows)];
    R.recommended[s] = provs;
    expect(provs.filter((p) => ['local', 'head', 'piper', 'multi', 'sherpa'].includes(p)), `Style ${s}: no free engine is listed for it`).toEqual([]);
  }
  note('recommended providers per style', R.recommended);
  await page.screenshot({ path: path.join(OUT, 'library-recommended-style.png') });
  await modal.locator('[data-act="back"]').click();

  // ---- pitch exists only where an engine has it -----------------------------------------------------------------------------------------------------------
  await modal.locator('[data-provider="minimax"]').click();
  R.pitch.minimax = (await modal.locator('[data-k="pitch"]').count()) ? 'slider shown' : 'no slider';
  expect(R.pitch.minimax).toBe('slider shown');
  for (const p of ['head', 'multi']) { await modal.locator(`[data-provider="${p}"]`).click(); R.pitch[p] = (await modal.locator('[data-k="pitch"]').count()) ? 'slider shown' : 'no slider'; expect(R.pitch[p]).toBe('no slider'); }
  expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
  fs.writeFileSync(path.join(OUT, 'results-R.json'), JSON.stringify(R, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log-R.json'), JSON.stringify(log, null, 2));
  await ctx.close();
});
