// tests/e2e/smart-speech-extra-M-piper-fixed-voices.spec.js
//
// Piper voices that failed before the phoneme-id fix (docs/evidence/smart-speech/piper-root-cause/README.md), proven CONNECTED in the REAL app:
// Smart Speech window -> Piper -> Browse voices (library) -> search the voice -> "Use" -> generate -> preview -> Add to timeline -> exported MP4,
// checked with ffprobe (h264 + aac, audible, not clipped) and Whisper (the line is heard back at the same >= 0.7 agreement the voice matrix uses).
// The registry's own dispatch log (window.__smartSpeechDispatchLog) must show provider piper and THIS voice for the preview and for Add.
//   SS_PIPER_VOICES=de_DE-thorsten-low,fr_FR-siwis-low (default: the list below)   APP=http://127.0.0.1:3209
//   NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs piper-fixed npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-M-piper-fixed-voices.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, whisperFiles, renderFromStep3, warmDevServer } from './smart-speech-helpers.js';
import { SAMPLE_LINES } from '../../src/lib/editor/agent/speechSamples.js';
import { PIPER_LINES } from '../../scripts/speech-live/piperLines.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/piper-root-cause/real-app');
// one voice per fixed language (voice -> language code); the default is the set that passed the matrix after the fix
const DEFAULT = 'de_DE-thorsten-low,fr_FR-siwis-low,is_IS-salka-medium,vi_VN-vais1000-medium,uk_UA-ukrainian_tts-medium,zh_CN-huayan-medium,ka_GE-natia-medium,sr_RS-serbski_institut-medium,cy_GB-gwryw_gogleddol-medium,it_IT-paola-medium,en_US-bryce-medium,ar_JO-kareem-medium';
const VOICES = (process.env.SS_PIPER_VOICES || DEFAULT).split(',').filter(Boolean);
const MIN_AGREEMENT = 0.7;
test.setTimeout(30 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

for (const voice of VOICES) {
  const lang = voice.split('_')[0];
  // short enough for the 8 s render: the first sentence of the language's line
  const line = (PIPER_LINES[lang] || SAMPLE_LINES[lang] || SAMPLE_LINES.en);
  test(`${voice}: library -> generate -> preview -> add -> MP4 heard back`, async ({ browser }) => {
    const dir = path.join(OUT, voice); fs.mkdirSync(dir, { recursive: true });
    const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[${voice}]`, k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
    const ctx = await newAppContext(browser);
    await warmDevServer(ctx, APP);
    const net = watchNetwork(ctx);
    const page = await ctx.newPage();
    watchPage(page, note);
    const dispatched = () => page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })));
    const root = await openPersonalizationModal(page, APP, note);
    await goToStep3(page, root);
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill(line);
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await expect(modal.locator('[data-provider="piper"]')).toHaveAttribute('aria-checked', 'true');

    // 1. the voice is in the library, offered (not turned off), and picked there
    await modal.locator('[data-act="open-voices"]').click();
    const lib = modal.locator('[data-vlib]');
    await lib.waitFor();
    await lib.locator('[data-vl-f="provider"]').selectOption('piper');
    await lib.locator('[data-vl="q"]').fill(voice.split('-')[1]);
    const row = lib.locator(`[data-vl-row="piper:${voice}"]`);
    await expect(row, `${voice} is listed in the voice library (not turned off)`).toHaveCount(1, { timeout: 30000 });
    await row.locator('[data-vl-act="use"]').click();
    if (await modal.locator('[data-act="back"]').count()) await modal.locator('[data-act="back"]').click();
    await expect(modal.locator('[data-k="voice"]')).toHaveValue(voice);

    // 2. generate + preview with the real engine (the worker, the phonemiser and the model all run in this page)
    await modal.locator('[data-k="text"]').fill(line);
    const audio = modal.locator('audio.speech-modal__audio');
    const before = (await dispatched()).length;
    await modal.locator('[data-act="preview"]').click();
    const t0 = Date.now();
    for (;;) {
      if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) { await page.screenshot({ path: path.join(dir, 'error.png') }); throw new Error(`Smart Speech reported: ${errs.join(' | ')}`); }
      if (Date.now() - t0 > 10 * 60 * 1000) throw new Error('preview not finished in 10 min');
      await page.waitForTimeout(1500);
    }
    const genSeconds = (Date.now() - t0) / 1000;
    const prev = (await dispatched()).slice(before);
    note('preview dispatched', { genSeconds, prev });
    expect(prev.length).toBeGreaterThanOrEqual(1);
    expect(prev.every((c) => c.provider === 'piper' && c.voice === voice), `preview used piper:${voice}: ${JSON.stringify(prev)}`).toBe(true);
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
    const wav = path.join(dir, 'preview.wav'); fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
    const pv = probeFile(wav); const pvol = volume(wav);
    expect(pv.duration).toBeGreaterThan(1); expect(pvol.mean).toBeGreaterThan(-50);
    await page.screenshot({ path: path.join(dir, 'preview.png') });

    // 3. Add to timeline uses the same voice
    const beforeAdd = (await dispatched()).length;
    await modal.locator('[data-act="add"]').click();
    // read the registry log while the window is still open (the app may reload the page state once Add finishes)
    let add = [];
    for (const t1 = Date.now(); Date.now() - t1 < 20000;) {
      add = (await dispatched().catch(() => null))?.slice(beforeAdd) ?? add;
      if (add.length) break;
      await page.waitForTimeout(1000);
    }
    await modal.waitFor({ state: 'detached', timeout: 10 * 60 * 1000 }).catch(() => {});
    // Add reuses the previewed audio (no second generation) when the text is unchanged; any generation it does start must still be this voice
    note('add dispatched (empty = reused the preview audio)', add);
    expect(add.every((c) => c.provider === 'piper' && c.voice === voice), `Add used piper:${voice}: ${JSON.stringify(add)}`).toBe(true);

    // 4. the exported MP4
    const mp4 = path.join(dir, 'final.mp4');
    const r = await renderFromStep3(page, root, mp4, note, dir);
    await r.approveAndRender();
    const p = probeFile(mp4); const vol = volume(mp4);
    expect(p.v?.codec_name).toBe('h264'); expect(p.a?.codec_name).toBe('aac');
    expect(p.duration).toBeGreaterThan(1.5);
    expect(vol.mean, 'audible').toBeGreaterThan(-50); expect(vol.max, 'not clipped').toBeLessThan(-0.05);
    fs.writeFileSync(path.join(dir, 'ffprobe.json'), JSON.stringify(p.probe, null, 2));
    const heard = whisperFiles(dir, 'mp4', [{ id: 'v', file: mp4, text: line, lang }])[0];
    note('whisper heard the MP4', heard);
    expect(heard.similarity, `Whisper must hear the line in the MP4 (agreement ${heard.similarity}): ${heard.heard}`).toBeGreaterThanOrEqual(MIN_AGREEMENT);
    expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ voice, lang, line, genSeconds, preview: { duration: pv.duration, ...pvol }, dispatched: { prev, add }, mp4: { codecs: `${p.v.codec_name}/${p.a.codec_name}`, duration: p.duration, ...vol }, whisper: heard, hosts: [...net.seen].sort() }, null, 2));
    fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
    await ctx.close();
  });
}
