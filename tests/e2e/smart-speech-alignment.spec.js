// tests/e2e/smart-speech-alignment.spec.js
// Forced alignment in REAL Chromium (nothing mocked): real Piper speech (en, es) -> buildTtsTiming({ forced: true }) -> the person is asked
// first (model name and size, read here) -> the pinned wav2vec2 model is downloaded from huggingface.co, checked (size + SHA-256) and run with
// onnxruntime-web in a worker -> word times with a confidence each. The same audio is then timed by Whisper (the app's transcribed path)
// and the two are compared. The forced words also become an SRT/VTT caption file (the export).
//
//   DEV_UI_PORT=3203 node scripts/dev-ui-check.mjs &
//   node scripts/speech-live/run-locked.mjs agent-e env PW_CHROMIUM_PATH=... NODE_USE_ENV_PROXY=1 APP=http://127.0.0.1:3203 npx playwright test --config=playwright.smart-speech-alignment.config.js -g forced
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3203';
const EV = process.env.SS_EVIDENCE || path.join(process.cwd(), 'docs/evidence/smart-speech/alignment-analyzer-scrapling');
const CASES = [
  { lang: 'en', wav: 'audio/piper-en.wav', script: 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.' },
  { lang: 'es', wav: 'audio/piper-es.wav', script: 'Hola Sarah, bienvenida a Acme Dental. Programa tu cita hoy.' },
];
test.setTimeout(30 * 60 * 1000);

const ts = (s) => { const t = Math.max(0, s); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(3).padStart(6, '0')}`; };
const srt = (cues) => cues.map((c, i) => `${i + 1}\n${ts(c.startSec).replace('.', ',')} --> ${ts(c.endSec).replace('.', ',')}\n${c.text}\n`).join('\n');

test('forced alignment: consent, download, run in a worker, compare with Whisper, captions export', async ({ browser }) => {
  fs.mkdirSync(EV, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  await disableTours(context);
  await warmDevServer(context, APP);
  await context.request.get(`${APP}/src/lib/editor/ml/ctcAlign.worker.js`, { timeout: 60000 }).catch(() => {});
  const net = watchNetwork(context);
  const page = await context.newPage();
  const logs = [];
  page.on('worker', (w) => logs.push('worker ' + w.url().slice(-60)));
  page.on('pageerror', (e) => logs.push('pageerror ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('console ' + m.text().slice(0, 200)); });
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(3000);
  // a heavy first import makes Vite reload the page once: import until it stays
  for (let i = 0; i < 6; i++) {
    const ok = await page.evaluate(async () => { await import('/src/lib/editor/agent/speechTiming.js'); await import('/src/lib/editor/agent/ctcAlignCore.js'); await import('/src/lib/editor/ml/mlClient.js'); await import('/src/features/personalization/shared/personalization/localAI/engine.ts'); return true; }).catch(() => false);
    await page.waitForLoadState('load').catch(() => {}); await page.waitForTimeout(4000);
    if (ok) break;
  }
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3000); // deps optimised during the first imports: start from a clean page
  const results = [];
  for (const c of CASES) {
    const b64 = fs.readFileSync(path.join(EV, c.wav)).toString('base64');
    const evalCase = () => page.evaluate(async ({ b64, script, lang }) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      const { buildTtsTiming } = await import('/src/lib/editor/agent/speechTiming.js');
      const { compareWordTimings } = await import('/src/lib/editor/agent/ctcAlignCore.js');
      const asked = []; const issues = [];
      const t0 = performance.now();
      const forced = await buildTtsTiming({ url, script, language: lang, forced: true, confirmDownload: async (i) => { asked.push(i); sessionStorage.setItem('ctc-asked-' + lang, JSON.stringify([...JSON.parse(sessionStorage.getItem('ctc-asked-' + lang) || '[]'), i])); return true; }, onIssue: (m) => issues.push(m) });
      const forcedMs = Math.round(performance.now() - t0);
      // a second run: the model is in this browser now, so it is used without asking again
      const asked2 = []; const t1 = performance.now();
      const again = await buildTtsTiming({ url, script, language: lang, confirmDownload: async (i) => { asked2.push(i); return true; } });
      const againMs = Math.round(performance.now() - t1);
      // the app's transcribed path (Whisper), forced switched off
      const wIssues = []; const t2 = performance.now();
      const whisper = await buildTtsTiming({ url, script, language: lang, forced: false, confirmDownload: async () => true, onIssue: (m) => wIssues.push(m) });
      const whisperMs = Math.round(performance.now() - t2);
      const norm = (w) => String(w).toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '');
      // words Whisper really heard (not interpolated): its words are interpolated when unmatched, so use only the ones whose time differs from an even spread is not decidable; compare all words and report
      const cmpAll = compareWordTimings(forced.words, whisper.words);
      return { asked, asked2, issues, wIssues, forcedMs, againMs, whisperMs, forced, again: { source: again.source, verified: again.verified, confidence: again.confidence }, whisper: { source: whisper.source, verified: whisper.verified, confidence: whisper.confidence, words: whisper.words }, cmpAll, norm: norm('x') };
    }, { b64, script: c.script, lang: c.lang });
    let out; for (let k = 0; k < 4 && !out; k++) { out = await evalCase().catch(async (e) => { if (!/context was destroyed|navigation/i.test(String(e))) throw e; await page.waitForLoadState('load').catch(() => {}); await page.waitForTimeout(4000); return null; }); }
    // the first attempt can be cut short by a Vite page reload after the download was asked for: keep what was asked across reloads
    out.asked = await page.evaluate((l) => JSON.parse(sessionStorage.getItem('ctc-asked-' + l) || '[]'), c.lang);
    console.log('[align] page log', JSON.stringify(logs.slice(0, 12)));
    results.push({ ...c, ...out });
    // the export: the app's own subtitle writers (social/subtitles.ts) fed the forced word-time captions
    const files = await page.evaluate(async (caps) => { const { toSrt, toVtt, validateCues } = await import('/src/features/personalization/shared/social/subtitles.ts'); const cues = caps.map((x) => ({ start: x.startSec, end: x.endSec, text: x.text })); return { srt: toSrt(cues), vtt: toVtt(cues), problems: validateCues(cues) }; }, out.forced.captions);
    fs.writeFileSync(path.join(EV, `captions-forced-${c.lang}.srt`), files.srt); fs.writeFileSync(path.join(EV, `captions-forced-${c.lang}.vtt`), files.vtt);
    expect(files.problems, 'the exported captions are valid').toEqual([]);
    console.log(`[align] ${c.lang}`, JSON.stringify({ issues: out.issues, wIssues: out.wIssues, asked: out.asked, source: out.forced.source, conf: out.forced.confidence, forcedMs: out.forcedMs, againMs: out.againMs, again: out.again, whisper: out.whisper.source, cmp: out.cmpAll }));
    expect(out.asked[0], 'asked first, with the model size').toMatchObject({ sizeMB: expect.any(Number) });
    expect(out.forced.source).toBe('forced');
    expect(out.forced.verified).toBe(true);
    expect(out.forced.words.every((w) => typeof w.confidence === 'number')).toBe(true);
    // the browser's storage quota in a throw-away test profile (and a nearly full disk) can refuse a 339 MB file: then it is asked for again, which is the right behaviour
    const est = await page.evaluate(async () => { const e = await navigator.storage.estimate(); return { quotaMB: Math.round((e.quota || 0) / 1048576), usageMB: Math.round((e.usage || 0) / 1048576) }; });
    out.storage = est; console.log(`[align] ${c.lang} storage`, JSON.stringify(est));
    expect(out.again.source, 'second run is forced too').toBe('forced');
    if (est.quotaMB - est.usageMB > 2 * out.asked[0].sizeMB) expect(out.asked2.length, 'model kept in this browser: no second download question').toBe(0);
  }
  fs.writeFileSync(path.join(EV, 'browser-forced-vs-whisper.json'), JSON.stringify({ app: 'real Chromium, onnxruntime-web WASM worker', results: results.map(({ asked, asked2, ...r }) => ({ ...r, asked, asked2 })) }, null, 2));
  fs.writeFileSync(path.join(EV, 'browser-network-hosts.json'), JSON.stringify([...net.seen].sort(), null, 2));
  fs.writeFileSync(path.join(EV, 'browser-console.json'), JSON.stringify(logs.slice(0, 40), null, 2));
  expectNoPaid(net);
});
