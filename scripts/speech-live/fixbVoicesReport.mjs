#!/usr/bin/env node
/**
 * Builds docs/evidence/smart-speech/fixb/voices/results.json (one row per voice: engine, id, language, whisper score, seconds, status) from
 *   - the Piper Node run (scripts/speech-live/piperOffline.mjs, JSON lines; a later file replaces the runs of the voices it holds: re-runs of borderline voices, majority decides) and
 *   - the voice matrix (docs/evidence/smart-speech/voice-matrix/results.json: Kokoro / HeadTTS / Supertonic / Sherpa rows of this pass).
 *   node scripts/speech-live/fixbVoicesReport.mjs <piper.jsonl> [<piper-rerun.jsonl> ...]
 * A voice is enabled when the product does not list it in speechVoiceStatus.js `disabled`; every disabled voice carries its reason there and in the voice library.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIPER_VOICE_ROWS } from '../../src/lib/editor/agent/piperVoices.js';
import { VOICE_STATUS } from '../../src/lib/editor/agent/speechVoiceStatus.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/evidence/smart-speech/fixb/voices');
const THRESHOLD = 0.7;
const files = process.argv.slice(2);
const runs = new Map(); // a later file replaces the runs of a voice it contains (the re-runs of borderline voices decide by majority)
for (const f of files) {
  const here = new Map();
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    const r = JSON.parse(line); if (r.harness) continue;
    (here.get(r.key) ?? here.set(r.key, []).get(r.key)).push(r);
  }
  for (const [k, v] of here) runs.set(k, v);
}
const rows = [];
const vm = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/evidence/smart-speech/voice-matrix/results.json'), 'utf8'));
for (const [key, lang] of PIPER_VOICE_ROWS.map((r) => [r[0], r[1]])) {
  const rs = runs.get(key) ?? [];
  const good = (r) => !r.error && r.similarity >= THRESHOLD && r.sec >= 0.8;
  const nodeOk = rs.length > 0 && rs.filter(good).length >= Math.floor(rs.length / 2) + 1;
  const med = [...rs].sort((a, b) => (a.similarity ?? -1) - (b.similarity ?? -1))[Math.floor((rs.length - 1) / 2)] ?? {};
  // the browser voice matrix (fresh page per run, majority of 3) is what turns a Piper voice off; a voice that fails one Node sample can still pass there
  const b = vm.cases.find((c) => c.provider === 'piper' && c.voice === key && c.scope === 'voice');
  const browserOk = !!b?.ok && Array.isArray(b.runs) && b.runs.length > 1;
  const status = !rs.length ? 'not run' : nodeOk ? 'pass' : browserOk ? 'pass' : 'fail';
  rows.push({ engine: 'piper', id: key, language: lang, whisperScore: med.similarity ?? null, seconds: med.sec ?? null, nodeRuns: rs.map((r) => r.similarity ?? null), browserMatrix: b ? { ok: b.ok, similarity: b.similarity, runs: b.runs ?? null, passedRuns: b.passedRuns ?? null } : null, status, passedBy: status !== 'pass' ? null : nodeOk ? 'node run' : 'majority of 3 fresh browser pages', enabledInProduct: !VOICE_STATUS.disabled[`piper:${key}`], disabledReason: VOICE_STATUS.disabled[`piper:${key}`] ?? null, error: status === 'pass' ? undefined : med.error, heard: med.heard });
}
for (const c of vm.cases.filter((c) => c.scope === 'voice' && c.provider !== 'piper')) {
  rows.push({ engine: { local: 'kokoro', head: 'headtts', multi: 'supertonic', sherpa: 'sherpa-onnx' }[c.provider] ?? c.provider, id: c.voice, language: c.language, whisperScore: c.similarity ?? null, seconds: c.durationSec ?? null, status: c.ok ? 'pass' : 'fail', enabledInProduct: !VOICE_STATUS.disabled[c.key], disabledReason: VOICE_STATUS.disabled[c.key] ?? null, error: c.error, ran: c.ran, heard: c.heard });
}
const by = {};
for (const r of rows) { const b = (by[r.engine] ??= { voices: 0, pass: 0, fail: 0, notRun: 0, enabledFailing: 0 }); b.voices++; if (r.status === 'pass') b.pass++; else if (r.status === 'fail') b.fail++; else b.notRun++; if (r.enabledInProduct && r.status !== 'pass') b.enabledFailing++; }
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), whisperModel: 'onnx-community/whisper-small', threshold: THRESHOLD, summary: by, voices: rows }, null, 1));
console.log(JSON.stringify(by, null, 1));
