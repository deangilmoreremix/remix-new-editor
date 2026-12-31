#!/usr/bin/env node
/**
 * Voice matrix: for every ENABLED voice of every free in-browser engine, generate one short line in its language through the app's own
 * production path (audioGen.generateAudio -> speechRegistry.dispatchSpeech -> the engine), have Whisper listen to it, and record the verdict.
 *
 *   NODE_USE_ENV_PROXY=1 APP=http://127.0.0.1:3205 node scripts/speech-live/voiceMatrix.mjs [--providers local,head,multi,piper] [--chunk 10] [--limit N] [--retest] [--runs N: fresh page per run, majority passes] [--voices id,id] [--except id,id]
 *   --grid   Supertonic full grid: EVERY language x EVERY preset voice (scope 'grid', Whisper language forced to the target); written into results.json too
 *   --long   Supertonic long scripts (> 300 characters) in five script families; also scope 'grid', kind 'long'
 *   --node   run the local (Kokoro) provider in Node instead of the browser (no lock needed)
 *   node scripts/speech-live/voiceMatrix.mjs --report        (no browser: rebuild the generated files from results.json)
 *
 * Writes (all GENERATED, never edited by hand):
 *   docs/evidence/smart-speech/voice-matrix/results.json   one row per generated line, plus the not-run (paid / worker) providers
 *   src/lib/editor/agent/speechVoiceStatus.js              voices that failed are DISABLED in the product (registry + window refuse them)
 *   SMART_SPEECH_LANGUAGE_MATRIX.md                        per language: engines, voices tested / passed, Whisper agreement
 *   SMART_SPEECH_PROVIDER_MATRIX.md                        the voice counts block between the markers
 *
 * Browser runs hold the machine-wide browser lock for one chunk at a time. A passed voice needs: audio of at least 0.8 s, audible, and
 * Whisper's transcript at least THRESHOLD similar to the line. Agreement is intelligibility, not proof of pronunciation or accent.
 */
/* global localStorage, performance, fetch, FileReader, window */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowserLock } from './browserLock.mjs';
import { managedDir, assertFreeMB, removeManaged, MANAGED_ROOT } from './tempDirs.mjs';
import { PROVIDER_IDS, providerDef, providerVoices, languageList, languageName, voiceKey, listVoices } from '../../src/lib/editor/agent/speechRegistry.js';
import { kokoroLanguageOf } from '../../src/lib/editor/agent/localVoices.js';
import { SAMPLE_LINES } from '../../src/lib/editor/agent/speechSamples.js';
import { JAZH_TEST_LINES, kokoroJaZhLang } from '../../src/lib/editor/agent/kokoroJaZhVoices.js';
import { GRID_LINES, LONG_LINES } from './supertonicGridLines.mjs';
import { foldScript } from './scriptFold.mjs';
import { PIPER_LINES } from './piperLines.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/evidence/smart-speech/voice-matrix');
const RESULTS = path.join(OUT, 'results.json');
export const THRESHOLD = 0.7;
const MIN_SEC = 0.8;
const MIN_RMS = 0.004;
const WHISPER = process.env.WHISPER_MODEL || 'onnx-community/whisper-small';

// SS_LOCKED=1: the caller (run-locked.mjs) already holds the machine-wide Chromium lock for the whole run, so do not take it again
const lock = process.env.SS_LOCKED ? (_owner, fn) => fn() : withBrowserLock;
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };

// ---- the cases: what is generated -----------------------------------------------------------------------------------------------------

/** One case = one generated line. `scope`: 'voice' decides whether the voice stays on; 'language' only reports on a language of a multilingual engine. */
export function buildCases({ includeDisabled = false, grid = false, long = false } = {}) {
  const cases = [];
  if (long) {
    // one long script (> 300 characters, several sentences) per script family, so the model's chunking and joining is heard, not just unit-tested
    Object.entries(LONG_LINES).forEach(([code, text], i) => { const v = providerVoices('multi')[(i * 2) % 10]; cases.push({ id: `multi:${v.id}:${code}:long`, key: voiceKey('multi', v.id), provider: 'multi', voice: v.id, language: code, scope: 'grid', kind: 'long', text }); });
    return cases;
  }
  if (grid) {
    for (const [code] of providerDef('multi').settings.languages) for (const v of providerVoices('multi')) cases.push({ id: `multi:${v.id}:${code}:grid`, key: voiceKey('multi', v.id), provider: 'multi', voice: v.id, language: code, scope: 'grid', text: GRID_LINES[code].text, spoken: GRID_LINES[code].spoken });
    return cases;
  }
  const add = (provider, voice, language, scope, text = (provider === 'piper' && PIPER_LINES[language]) || SAMPLE_LINES[language]) => cases.push({ id: `${provider}:${voice}:${language}`, key: voiceKey(provider, voice), provider, voice, language, scope, text });
  const enabled = (p) => providerVoices(p).filter((v) => includeDisabled || !isOff(p, v.id));
  // Kokoro voices speak their own language: es/fr/hi/it/pt through the eSpeak NG phonemizer with the shared sample line; ja/zh through their own front end with a natural line that has a name and a number
  for (const v of enabled('local')) { const jz = kokoroJaZhLang(v.id); if (jz) add('local', v.id, jz, 'voice', JAZH_TEST_LINES[jz]); else add('local', v.id, kokoroLanguageOf(v.id), 'voice'); }
  for (const v of enabled('head')) add('head', v.id, 'en', 'voice');
  // Supertonic: every voice in English (the voice verdict) and every language with a rotating voice, so 10 voices x 31 languages are sampled across the grid.
  const multi = enabled('multi');
  for (const v of multi) add('multi', v.id, 'en', 'voice');
  providerDef('multi').settings.languages.forEach(([code], i) => { if (multi.length) add('multi', multi[i % multi.length].id, code, 'language'); });
  // Piper: every voice in its own language.
  // first voice of every locale (accent) first, so a partial run still covers every language and accent; the rest follow
  const seenLocale = new Set(); const piper = enabled('piper');
  const firsts = piper.filter((v) => { const k = v.locale || v.id.split('-')[0]; if (seenLocale.has(k)) return false; seenLocale.add(k); return true; });
  for (const v of [...firsts, ...piper.filter((v) => !firsts.includes(v))]) add('piper', v.id, v.languages[0], 'voice');
  // Sherpa-ONNX: every voice in its own language (Kokoro multi-language: 54 voices; Piper Latvian through the same engine).
  for (const v of enabled('sherpa')) add('sherpa', v.id, v.languages[0], 'voice');
  return cases.filter((c, i) => cases.findIndex((x) => x.id === c.id) === i);
}
let statusNow = {};
const isOff = (p, id) => !!statusNow[voiceKey(p, id)];

// ---- reading and writing results ---------------------------------------------------------------------------------------------------------

const load = () => { try { return JSON.parse(fs.readFileSync(RESULTS, 'utf8')); } catch { return { generatedAt: null, whisperModel: WHISPER, threshold: THRESHOLD, cases: [], notRun: [] }; } };
const save = (r) => { fs.mkdirSync(OUT, { recursive: true }); r.generatedAt = new Date().toISOString(); fs.writeFileSync(RESULTS, JSON.stringify(r, null, 1)); };

// ---- audio and Whisper ---------------------------------------------------------------------------------------------------------------------

function readWav(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = 12, rate = 16000, fmt = 1, bits = 16, ch = 1;
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4), size = dv.getUint32(off + 4, true);
    if (id === 'fmt ') { fmt = dv.getUint16(off + 8, true); ch = dv.getUint16(off + 10, true); rate = dv.getUint32(off + 12, true); bits = dv.getUint16(off + 22, true); }
    if (id === 'data') {
      const bytes = bits / 8, n = Math.floor(Math.min(size, buf.length - off - 8) / bytes / ch), s = new Float32Array(n);
      for (let i = 0; i < n; i++) s[i] = fmt === 3 ? dv.getFloat32(off + 8 + i * ch * 4, true) : dv.getInt16(off + 8 + i * ch * 2, true) / 32768;
      return { samples: s, rate };
    }
    off += 8 + size + (size % 2);
  }
  throw new Error('no data chunk');
}
const resample16k = ({ samples, rate }) => { const ratio = rate / 16000, out = new Float32Array(Math.floor(samples.length / ratio)); for (let i = 0; i < out.length; i++) { const p = i * ratio, k = Math.floor(p), f = p - k; out[i] = samples[k] * (1 - f) + (samples[k + 1] ?? samples[k]) * f; } return out; };
// Chinese and Japanese: digits are compared as numerals, and Whisper's Traditional Chinese characters are read as Simplified (a script choice, not a different word)
const toSimplified = (await import('opencc-js')).Converter({ from: 't', to: 'cn' });
const cjkDigits = (s) => s.replace(/\d/g, (d) => '〇一二三四五六七八九'[+d]);
const norm = (s, lang) => (lang === 'ja' || lang === 'zh' ? cjkDigits(lang === 'zh' ? toSimplified(String(s)) : String(s)) : String(s)).toLowerCase().normalize('NFKD').replace(/[\p{P}\p{S}\s\p{M}]+/gu, '');
export function similarity(a, b, lang) {
  const x = norm(a, lang), y = norm(b, lang);
  if (!x.length && !y.length) return 1;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}
const dn = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch { return null; } })();
const whisperLang = (code) => ({ fa: 'persian', zh: 'chinese', no: 'norwegian' }[code] || (dn ? dn.of(code).toLowerCase() : code));
let asr = null;
const LOOP = /(\S+)(\s+\1){5,}/u;
async function listen(wavPath, language) {
  if (!asr) { const { pipeline } = await import('@huggingface/transformers'); asr = await pipeline('automatic-speech-recognition', WHISPER, { dtype: 'q8' }); }
  const wav = readWav(fs.readFileSync(wavPath));
  const rms = Math.sqrt(wav.samples.reduce((a, v) => a + v * v, 0) / Math.max(1, wav.samples.length));
  const audio = resample16k(wav);
  let out = await asr(audio, { language: whisperLang(language), task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
  // Whisper-small sometimes falls into a repetition loop on a language it knows little of; that is the listener failing, not the voice. Decode again once with a repetition guard. The 0.7 threshold and the comparison are untouched.
  if (LOOP.test(out.text)) out = await asr(audio, { language: whisperLang(language), task: 'transcribe', chunk_length_s: 30, stride_length_s: 5, no_repeat_ngram_size: 3, repetition_penalty: 1.3 });
  return { heard: out.text.trim(), rms: +rms.toFixed(4), durationSec: +(wav.samples.length / wav.rate).toFixed(2) };
}

// ---- the browser run ---------------------------------------------------------------------------------------------------------------------------

async function runChunk(cases, dir, { app }) {
  const { chromium } = await import('@playwright/test');
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu'], ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}), ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}) });
  const out = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    await ctx.addInitScript(() => { const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } }); for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v); });
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept()); // the one-time model download confirmations (size shown first)
    await page.exposeFunction('__vmReport', (r) => {
      const { b64, ...row } = r;
      if (b64) fs.writeFileSync(path.join(dir, `${row.file}`), Buffer.from(b64, 'base64'));
      out.push(row);
      console.log(`  ${row.error ? 'ERR ' : 'ok  '} ${row.id} ${row.genSec}s ${row.error ? row.error.slice(0, 100) : ''}`);
    });
    await page.goto(`${app}/?dev#/image`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(4000);
    await page.evaluate(async (list) => {
      const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js');
      const { runPiperTask } = await import('/src/lib/editor/ml/mlClient.js');
      for (const c of list) {
        const t0 = performance.now();
        const file = `${(c.runId ?? c.id).replace(/[^\w.-]+/g, '_')}.wav`;
        try {
          // the shared model host rate-limits (HTTP 429) when several jobs download at once: wait and try again, up to 3 times
          let url, lastErr;
          for (let attempt = 1; attempt <= 3 && !url; attempt++) {
            try { url = await generateAudio('tts', { provider: c.provider, voice: c.voice, language: c.language, text: c.text, speed: 1 }); } catch (e) {
              lastErr = e;
              if (!/429|too many|failed to (fetch|load)|network|timed out/i.test(String(e?.message || e)) || attempt === 3) throw e;
              await new Promise((r) => setTimeout(r, 20000 * attempt));
            }
          }
          if (!url) throw lastErr;
          const blob = await (await fetch(url)).blob();
          const b64 = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
          await window.__vmReport({ id: c.runId ?? c.id, file, genSec: +((performance.now() - t0) / 1000).toFixed(1), b64 });
        } catch (e) { await window.__vmReport({ id: c.runId ?? c.id, file, genSec: +((performance.now() - t0) / 1000).toFixed(1), error: String(e?.message || e) }); }
        // a Piper voice is 20-140 MB in the browser's private file system: free it as soon as the line exists
        if (c.provider === 'piper' && c.lastRun !== false) { try { await runPiperTask('remove', { voice: c.voice }); } catch { /* not stored */ } }
      }
    }, cases);
  } finally { await browser.close().catch(() => {}); }
  return out;
}

/** Kokoro runs in Node (ONNX Runtime): same model and voice files as the app, no browser and no lock needed. */
async function runNode(cases, dir) {
  const { spawnSync } = await import('node:child_process');
  fs.writeFileSync(path.join(dir, 'cases.json'), JSON.stringify(cases.map((c) => ({ id: c.id, voice: c.voice, text: c.text }))));
  // Sherpa-ONNX voices: the app's own WebAssembly engine and model files in Node (one process per model and language); the model files are cached between chunks
  const sherpa = cases[0]?.provider === 'sherpa';
  const script = sherpa ? 'sherpaTtsNode.mjs' : 'kokoroNode.mjs';
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/speech-live', script), path.join(dir, 'cases.json'), dir, ...(sherpa ? [path.join(MANAGED_ROOT, 'sherpa-tts-cache')] : [])], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) throw new Error(`${script} failed`);
  return JSON.parse(fs.readFileSync(path.join(dir, sherpa ? 'sherpa-node.json' : 'kokoro-node.json'), 'utf8'));
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const results = load();
  statusNow = Object.fromEntries(results.cases.filter((c) => c.scope === 'voice' && !c.ok && c.provider !== 'multi-language').map((c) => [c.key, 1]));
  if (!flag('report')) {
    const wanted = (opt('providers', flag('grid') || flag('long') ? 'multi' : 'local,head,multi,piper,sherpa')).split(',');
    let todo = buildCases({ includeDisabled: flag('retest'), grid: flag('grid'), long: flag('long') }).filter((c) => wanted.includes(c.provider));
    if (!flag('retest')) { const done = new Set(results.cases.map((c) => c.id)); todo = todo.filter((c) => !done.has(c.id)); }
    if (opt('voices')) { const only = new Set(opt('voices').split(',')); todo = todo.filter((c) => only.has(c.voice)); }
    if (opt('except')) { const skip = new Set(opt('except').split(',')); todo = todo.filter((c) => !skip.has(c.voice)); }
    if (opt('limit')) todo = todo.slice(0, Number(opt('limit')));
    console.log(`voice matrix: ${todo.length} lines to generate (${[...new Set(todo.map((c) => c.provider))].join(', ')})`);
    if (flag('dry')) { console.log(todo.map((c) => c.id).join('\n')); return; }
    const size = Number(opt('chunk', 12));
    const app = process.env.APP || 'http://127.0.0.1:3205';
    for (let i = 0; i < todo.length; i += size) {
      // chunk boundaries keep one provider per browser page (memory) and let other agents take their turn with Chromium
      const first = todo[i].provider;
      const chunk = []; for (let j = i; j < todo.length && chunk.length < size && todo[j].provider === first; j++) chunk.push(todo[j]);
      i += chunk.length - size; // advance by the real chunk length
      assertFreeMB(600, 'a voice-matrix chunk');
      const dir = managedDir('vmatrix');
      try {
        console.log(`chunk ${first}: ${chunk.length} lines`);
        const viaNode = (first === 'local' || first === 'sherpa') && flag('node');
        // --runs N: the line is generated N times, each in a FRESH browser page (inside one page every run comes out identical: the noise seed is per page),
        // and the voice passes when a majority of the runs is heard back. Borderline voices flip between 0.6 and 0.85 from page to page.
        const runs = Number(opt('runs', 1));
        const runIdOf = (c, k) => (k ? `${c.id}~${k + 1}` : c.id);
        const generate = async () => { // every run of the chunk under ONE lock hold: fresh page per run, but no queueing between runs
          let out = [];
          for (let k = 0; k < runs; k++) out = out.concat(await runChunk(chunk.map((c) => ({ ...c, runId: runIdOf(c, k), lastRun: true })), dir, { app }));
          return out;
        };
        const made = viaNode ? await runNode(chunk, dir) : await lock('agentD-voiceMatrix', generate);
        // the page stopped, the model host refused (429) or the network dropped: that says nothing about the voice, so the line is not recorded
        // and the voice is neither passed nor turned off; the next run tries it again
        const INFRA = /429|too many requests|byte length of float32array|error loading voice|could not start|connection failed|failed to fetch|failed to load|networkerror|net::|timed out|target (page|closed)|execution context|navigation/i;
        for (const c of chunk) {
          const ms = Array.from({ length: runs }, (_, k) => made.find((x) => x.id === runIdOf(c, k)));
          const bad = ms.find((m) => !m || (m.error && INFRA.test(m.error)));
          if (bad !== undefined || ms.some((m) => !m)) { console.log(`SKIP ${c.id}: ${(ms.find((m) => !m || m.error) || {}).error?.slice(0, 90) ?? 'the page stopped'} (not recorded)`); continue; }
          const row = { ...c, ok: false, ran: viaNode ? 'node: kokoro-js on ONNX Runtime (same model and voice files as the app)' : 'browser: the app\'s own generateAudio' };
          delete row.runId; delete row.lastRun;
          const fold = (t) => (c.provider === 'piper' ? foldScript(c.language, t) : t); // Serbian/Georgian come back from Whisper in Latin letters
          const judged = [];
          for (const m of ms) {
            if (m.error) { judged.push({ ok: false, sim: null, error: m.error, genSec: m.genSec }); continue; }
            const heard = await listen(path.join(dir, m.file), c.language);
            const sim = +Math.max(similarity(fold(heard.heard), fold(c.text), c.language), c.spoken ? similarity(fold(heard.heard), fold(c.spoken), c.language) : 0).toFixed(2);
            const ok = sim >= THRESHOLD && heard.durationSec >= MIN_SEC && heard.rms >= MIN_RMS;
            judged.push({ ok, sim, genSec: m.genSec, ...heard, error: ok ? undefined : heard.durationSec < MIN_SEC ? 'audio shorter than 0.8 s' : heard.rms < MIN_RMS ? 'silent audio' : `Whisper heard something else (agreement ${sim}, needs ${THRESHOLD})` });
          }
          const byQuality = [...judged].sort((a, b) => (a.sim ?? -1) - (b.sim ?? -1));
          const worst = byQuality[Math.floor((byQuality.length - 1) / 2)]; // the median run is the one recorded
          row.ok = judged.filter((j) => j.ok).length >= Math.floor(runs / 2) + 1;
          const { sim, ok: _ok, ...rest } = worst;
          Object.assign(row, rest, sim == null ? {} : { similarity: sim });
          if (row.ok) delete row.error;
          if (runs > 1) { row.runs = judged.map((j) => j.sim); row.passedRuns = judged.filter((j) => j.ok).length; if (!row.ok) row.error = `${row.error || 'Whisper heard something else'} (${row.passedRuns} of ${runs} runs heard back)`; }
          results.cases = results.cases.filter((x) => x.id !== c.id); results.cases.push(row);
          console.log(`${row.ok ? 'PASS' : 'FAIL'} ${c.id} sim=${row.similarity ?? '-'}${runs > 1 ? ` runs=${JSON.stringify(row.runs)}` : ''} ${row.error ?? ''}`);
        }
        save(results);
      } finally { removeManaged(dir); }
    }
  }
  report(load());
}

// ---- the generated files ------------------------------------------------------------------------------------------------------------------------

export function report(results) {
  const byVoice = new Map();
  for (const c of results.cases) if (c.scope === 'voice') byVoice.set(c.key, c);
  const disabled = {}, verified = {};
  for (const [key, c] of byVoice) { if (c.ok) verified[key] = { similarity: c.similarity, language: c.language }; else disabled[key] = `${c.error || 'failed'} (voice-matrix run ${String(results.generatedAt).slice(0, 10)})`; }
  fs.writeFileSync(path.join(ROOT, 'src/lib/editor/agent/speechVoiceStatus.js'), `/**\n * GENERATED by scripts/speech-live/voiceMatrix.mjs from docs/evidence/smart-speech/voice-matrix/results.json. Do not edit by hand.\n * \`disabled\`: voices whose generated line Whisper did not hear back; the Smart Speech window and the registry refuse them.\n * \`verified\`: voices that passed (key -> { similarity, language }).\n */\nexport const VOICE_STATUS = ${JSON.stringify({ generatedAt: results.generatedAt, disabled, verified }, null, 2)};\n`);

  const freeIds = PROVIDER_IDS.filter((id) => providerDef(id).kind === 'free');
  const rows = freeIds.map((id) => {
    const listed = providerVoices(id).length;
    const own = results.cases.filter((c) => c.provider === id && c.scope === 'voice');
    const passed = own.filter((c) => c.ok).length;
    return { id, listed, tested: own.length, passed, failed: own.length - passed, untested: listed - own.length };
  });
  const paid = PROVIDER_IDS.filter((id) => providerDef(id).kind !== 'free').map((id) => ({ id, listed: providerVoices(id).length, reason: providerDef(id).kind === 'cloud' ? 'paid cloud voice: needs your own key, never run by this check' : 'needs your own GPU worker (paid compute): not deployed here' }));
  results.notRun = paid;
  fs.writeFileSync(RESULTS, JSON.stringify(results, null, 1));

  // provider matrix: only the generated block between the markers changes
  const pm = path.join(ROOT, 'SMART_SPEECH_PROVIDER_MATRIX.md');
  const block = ['<!-- voice-counts:start (generated by scripts/speech-live/voiceMatrix.mjs from docs/evidence/smart-speech/voice-matrix/results.json) -->',
    `Last run: ${results.generatedAt ?? 'never'} · Whisper model ${results.whisperModel} · pass = line heard back at agreement >= ${results.threshold}, at least ${MIN_SEC} s, audible.`, '',
    '| Provider | Voices listed | Lines generated and heard | Passed | Failed (turned off in the product) | Not yet generated |', '|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${providerDef(r.id).label} (${r.id}) | ${r.listed} | ${r.tested} | ${r.passed} | ${r.failed} | ${r.untested} |`),
    ...paid.map((p) => `| ${providerDef(p.id).label} (${p.id}) | ${p.listed} | 0 | 0 | 0 | not run: ${p.reason} |`),
    '<!-- voice-counts:end -->'].join('\n');
  let text = fs.readFileSync(pm, 'utf8');
  text = /<!-- voice-counts:start[\s\S]*<!-- voice-counts:end -->/.test(text) ? text.replace(/<!-- voice-counts:start[\s\S]*<!-- voice-counts:end -->/, block) : `${text.trimEnd()}\n\n## Voice counts\n\n${block}\n`;
  fs.writeFileSync(pm, text);

  // language matrix
  const lm = ['# Language matrix', '', '_Generated by `scripts/speech-live/voiceMatrix.mjs` from `docs/evidence/smart-speech/voice-matrix/results.json`. Do not edit by hand._', '',
    `Last run: ${results.generatedAt ?? 'never'}. Each free engine voice generated one short line in the language, and Whisper (${results.whisperModel}) listened. **Agreement is intelligibility, not proof of accent or pronunciation.** Translation, word alignment accuracy, captions rendering, RTL layout and exported video are tracked per feature in the master checklist, not here.`, '',
    '| Language | Code | Direction | Free engines that offer it | Lines heard back / generated | Best agreement | Status |', '|---|---|---|---|---|---|---|'];
  for (const l of languageList()) {
    const free = l.providers.filter((p) => providerDef(p).kind === 'free');
    const cs = results.cases.filter((c) => c.language === l.code);
    const ok = cs.filter((c) => c.ok);
    const best = cs.length ? Math.max(...cs.map((c) => c.similarity ?? 0)) : null;
    const only = l.providers.filter((p) => providerDef(p).kind !== 'free');
    const status = !free.length ? `not run (${only.map((p) => providerDef(p).label).join(', ')} only: paid)` : !cs.length ? 'not generated yet' : ok.length === cs.length ? 'heard back' : ok.length ? `partly: ${cs.length - ok.length} line(s) not heard back` : 'FAILED: no line heard back';
    lm.push(`| ${l.name} | ${l.code} | ${l.rtl ? 'right-to-left' : 'left-to-right'} | ${free.map((p) => providerDef(p).label).join(', ') || '-'}${only.length ? ` (+ ${only.map((p) => providerDef(p).label).join(', ')}, paid)` : ''} | ${ok.length}/${cs.length} | ${best == null ? '-' : best.toFixed(2)} | ${status} |`);
  }
  const off = Object.entries(disabled);
  lm.push('', '## Voices turned off because their line was not heard back', '', off.length ? off.map(([k, why]) => `- \`${k}\`: ${why}`).join('\n') : 'None.');
  fs.writeFileSync(path.join(ROOT, 'SMART_SPEECH_LANGUAGE_MATRIX.md'), `${lm.join('\n')}\n`);
  console.log(`report: ${rows.map((r) => `${r.id} ${r.passed}/${r.tested}`).join(', ')}; ${off.length} voices turned off`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
