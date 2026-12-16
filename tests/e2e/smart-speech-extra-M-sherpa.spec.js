// tests/e2e/smart-speech-extra-M-sherpa.spec.js
//
// The free Sherpa-ONNX voices, end to end in the REAL app, nothing mocked:
//   Smart Speech window (opened from the Personalization Modal) -> provider "Sherpa-ONNX" -> language -> voice library (filter, pick a voice)
//   -> the ask-first download prompt (size shown) -> Preview (real WebAssembly engine in a worker) -> Add to timeline -> exported MP4
//   -> ffprobe, level, Whisper (language forced) on the downloaded file.
// SS_CASES=en-gb,es,zh picks the cases (the Latvian Piper voice and the Japanese voices failed the Whisper check and are turned off, so they have no case) (default: all). Each case is its own page, so the engine (one language per start) is exercised cold.
// Run it holding the machine-wide Chromium lock: node scripts/speech-live/run-locked.mjs c1-sherpa npx playwright test -c playwright.smart-speech.config.js <this file>
// APP=http://127.0.0.1:3212
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, openPersonalizationModal, goToStep3, probeFile, volume, whisperFiles, renderFromStep3, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/sherpa-onnx');
const CASES = [
  { id: 'en-gb', lang: 'en', voice: 'kokoro-multi/bf_emma', line: 'Hi Sarah, welcome to Acme Dental.', words: ['sarah', 'acme', 'dental'] },
  { id: 'es', lang: 'es', voice: 'kokoro-multi/ef_dora', line: 'Hola Sarah, bienvenida a Acme Dental.', words: ['sara', 'dental'] },
  { id: 'zh', lang: 'zh', voice: 'kokoro-multi/zf_xiaoxiao', line: '你好，亚历克斯，这个视频是专门为你和ABC Roofing制作的。', words: [] },
];
const WANT = (process.env.SS_CASES || CASES.map((c) => c.id).join(',')).split(',');
test.setTimeout(75 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

for (const c of CASES.filter((x) => WANT.includes(x.id))) {
  test(`M: Sherpa-ONNX ${c.id} (${c.voice}) from the window to the exported MP4`, async ({ browser }) => {
    const dir = path.join(OUT, c.id);
    fs.mkdirSync(dir, { recursive: true });
    {
      const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[M ${c.id}]`, k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
      const ctx = await newAppContext(browser);
      await warmDevServer(ctx, APP);
      const net = watchNetwork(ctx);
      const page = await ctx.newPage();
      watchPage(page, note); // accepts the dialogs; this one only records what they said
      const dialogs = []; page.on('dialog', (d) => dialogs.push(d.message()));
      const seen = new Set();
      page.on('worker', (w) => seen.add(`worker ${w.url().slice(0, 160)}`));
      page.on('request', (r) => { if (/huggingface|hf\.co|sherpa|\.onnx|\.wasm/i.test(r.url()) && !/\/(src|node_modules)\//.test(new URL(r.url()).pathname)) seen.add(`request ${r.url().slice(0, 160)}`); });
      const dispatched = () => page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })));

      const root = await openPersonalizationModal(page, APP, note);
      await goToStep3(page, root);
      await root.locator('[data-testid="free-content-toggle"]').click();
      await root.locator('[data-testid="fc-script"]').fill(c.line);
      await root.locator('[data-testid="fc-speak-script"]').click();
      const modal = page.locator('.speech-modal');
      await modal.waitFor({ timeout: 30000 });

      // 1. provider Sherpa-ONNX, language
      const btn = modal.locator('[data-provider="sherpa"]');
      await expect(btn, 'the Sherpa-ONNX provider is offered').toHaveCount(1);
      await btn.click();
      await expect(btn).toHaveAttribute('aria-checked', 'true');
      const status0 = await modal.locator('[data-model-status]').innerText();
      note('model status before download', status0);
      const langs = await modal.locator('[data-k="language"] option').evaluateAll((os) => os.map((o) => o.value));
      note('languages offered', langs);
      expect(langs).toContain(c.lang);
      await modal.locator('[data-k="language"]').selectOption(c.lang);
      await modal.locator('[data-k="text"]').fill(c.line);

      // 2. the voice library: filter by provider and language, pick the voice
      await modal.locator('[data-act="open-voices"]').click();
      const lib = modal.locator('[data-vlib]');
      await lib.waitFor();
      await lib.locator('[data-vl-f="provider"]').selectOption('sherpa');
      await lib.locator('[data-vl-f="language"]').selectOption(c.lang);
      const keys = await lib.locator('[data-vl-row]').evaluateAll((r) => r.map((x) => x.getAttribute('data-vl-row')));
      note('library rows', keys.length);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.every((k) => k.startsWith('sherpa:')), 'only Sherpa-ONNX rows').toBe(true);
      const key = `sherpa:${c.voice}`;
      expect(keys, 'the voice is in the library for its language').toContain(key);
      await lib.locator(`[data-vl-row="${key}"] [data-vl-act="use"]`).click();
      if (await modal.locator('[data-act="back"]').count()) await modal.locator('[data-act="back"]').click();
      await expect(modal.locator('[data-k="voice"]')).toHaveValue(c.voice);
      await expect(modal.locator('[data-k="language"]')).toHaveValue(c.lang);
      await page.screenshot({ path: path.join(dir, 'window-voice-chosen.png') });

      // 3. preview: the ask-first prompt, then real audio from the engine
      const audio = modal.locator('audio.speech-modal__audio');
      await modal.locator('[data-k="text"]').fill(c.line);
      const before = (await dispatched()).length;
      const t0 = Date.now();
      await modal.locator('[data-act="preview"]').click();
      for (;;) {
        if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
        const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
        if (errs.length) { await page.screenshot({ path: path.join(dir, 'error.png') }); throw new Error(`Smart Speech reported: ${errs.join(' | ')}`); }
        if (Date.now() - t0 > 30 * 60 * 1000) throw new Error('preview did not finish in 30 min');
        await page.waitForTimeout(2000);
      }
      const seconds = (Date.now() - t0) / 1000;
      const calls = (await dispatched()).slice(before);
      note('dialogs (the ask-first prompt)', dialogs);
      note('engine invoked', { calls, seconds });
      expect(dialogs.length, 'the person was asked before anything downloaded').toBeGreaterThan(0);
      expect(dialogs[0]).toMatch(/Sherpa-ONNX|Kokoro|Piper/);
      expect(dialogs[0]).toMatch(/\d+ MB/);
      expect(dialogs[0]).toMatch(/stays on your device/);
      expect(calls.length).toBeGreaterThanOrEqual(1);
      expect(calls.every((x) => x.provider === 'sherpa' && x.voice === c.voice && x.language === c.lang), `every dispatch went to sherpa/${c.voice}: ${JSON.stringify(calls)}`).toBe(true);
      expect([...seen].some((u) => /sherpa-tts\.worker/.test(u)), `the Sherpa-ONNX worker started. Seen: ${[...seen]}`).toBe(true);
      expect([...seen].some((u) => /sherpa-onnx-wasm-main-tts\.wasm/.test(u)), 'the engine WebAssembly was loaded from this app').toBe(true);
      expect([...seen].some((u) => /huggingface\.co\/csukuangfj/.test(u)), 'the model files came from the pinned Hugging Face repo').toBe(true);
      const wav = path.join(dir, `preview-${c.id}.wav`);
      const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
      fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
      const p = probeFile(wav); const vol = volume(wav);
      note('preview audio', { duration: p.duration, ...vol });
      expect(p.duration).toBeGreaterThan(1);
      expect(vol.mean).toBeGreaterThan(-50);
      const status1 = await modal.locator('[data-model-status]').getAttribute('data-model-status');
      expect(status1, 'after real audio the model is shown as downloaded').toBe('downloaded');
      await page.screenshot({ path: path.join(dir, 'window-preview.png') });

      // 4. add to the timeline, then the exported MP4
      const beforeAdd = (await dispatched()).length;
      await modal.locator('[data-act="add"]').click();
      await modal.waitFor({ state: 'detached', timeout: 15 * 60 * 1000 }).catch(() => {});
      const addCalls = (await dispatched()).slice(beforeAdd);
      note('add dispatched', addCalls);
      expect(addCalls.every((x) => x.provider === 'sherpa' && x.voice === c.voice), `Add used the chosen voice: ${JSON.stringify(addCalls)}`).toBe(true);
      const mp4 = path.join(dir, `final-${c.id}.mp4`);
      const r = await renderFromStep3(page, root, mp4, note, dir);
      await r.approveAndRender();
      const mp = probeFile(mp4); const mv = volume(mp4);
      fs.writeFileSync(path.join(dir, `final-${c.id}-ffprobe.json`), JSON.stringify(mp.probe, null, 2));
      note('mp4', { video: mp.v && `${mp.v.codec_name} ${mp.v.width}x${mp.v.height}`, audio: mp.a?.codec_name, duration: mp.duration, ...mv });
      expect(mp.v?.codec_name).toBe('h264');
      expect(mp.a?.codec_name).toBe('aac');
      expect(mp.duration).toBeGreaterThan(1);
      expect(mv.mean, 'the exported audio is not silent').toBeGreaterThan(-50);
      expect(mv.max, 'the exported audio does not clip').toBeLessThan(-0.05);
      const heard = whisperFiles(dir, `final-${c.id}`, [{ id: c.id, file: mp4, text: c.line, lang: c.lang }]);
      note('whisper on the MP4 (language forced)', heard);
      expect(heard[0].similarity, `Whisper agreement on the exported MP4: ${heard[0].heard}`).toBeGreaterThanOrEqual(0.7);
      const said = heard[0].heard.toLowerCase();
      for (const w of c.words) expect(said, `transcript contains "${w}"`).toContain(w);
      expect(net.paid, `paid hosts: ${net.paid}`).toEqual([]);
      fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ case: c, dialogs, seconds, preview: { duration: p.duration, ...vol }, dispatched: calls, mp4: { v: mp.v?.codec_name, a: mp.a?.codec_name, duration: mp.duration, ...mv }, whisper: heard[0], hosts: [...net.seen].sort(), evidence: [...seen] }, null, 2));
      fs.writeFileSync(path.join(dir, 'run-log.json'), JSON.stringify(log, null, 2));
      await ctx.close();
    }
  });
}
