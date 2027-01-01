#!/usr/bin/env node
/**
 * Smart Speech dependency pinning check (SEC-014). There is no lockfile in this repo, so a range ("^1.2.1") lets a fresh install pull a
 * different speech engine than the one that was tested. This script fails when:
 *   1. a package the speech, audio, translation or caption path uses is declared with a range, a tag or a file/git source other than a local file: package;
 *   2. the installed copy in node_modules is not the declared version;
 *   3. a speech voice file is fetched from a moving Hugging Face branch ("resolve/main") instead of a 40-character commit;
 *   4. a script loaded from a CDN has no version in its URL.
 * Model files that transformers.js loads by name (Kokoro, OPUS-MT, M2M100, Whisper) follow the library's default revision; they are listed
 * as "moving model sources" for information and are NOT counted as failures here.
 * Usage: node scripts/check-speech-pins.mjs [--json out.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.SPEECH_PINS_ROOT ? path.resolve(process.env.SPEECH_PINS_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const declared = { ...pkg.dependencies, ...pkg.devDependencies, ...(pkg.optionalDependencies || {}) };
const SPEECH = /^(kokoro-js|onnxruntime-web|onnxruntime-node|@huggingface\/transformers|@met4citizen\/headtts|@echogarden\/.+|@diffusionstudio\/.+|mediabunny|@mediabunny\/.+|idb-keyval|wavesurfer\.js|@ffmpeg\/.+|remotion|@remotion\/.+|sherpa-onnx.*)$/;
const exact = (v) => /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v) || /^file:/.test(v);

const problems = [], rows = [];
for (const [name, want] of Object.entries(declared).filter(([n]) => SPEECH.test(n)).sort(([a], [b]) => a.localeCompare(b))) {
  let installed = null;
  try { installed = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version; } catch { /* not installed (optional or local file) */ }
  const isExact = exact(want);
  const same = installed === null || /^file:/.test(want) || installed === want;
  rows.push({ name, declared: want, installed, exact: isExact });
  if (!isExact) problems.push(`${name}: "${want}" is not an exact version`);
  else if (!same) problems.push(`${name}: declared ${want} but ${installed} is installed`);
}

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '__tests__' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(js|mjs|ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
};
const files = [path.join(root, 'src/lib/editor/agent'), path.join(root, 'src/lib/editor/ml'), path.join(root, 'src/features/personalization/shared/personalization/localAI')].flatMap((d) => walk(d));
const VOICE_HOSTS = /huggingface\.co\/(diffusionstudio|rhasspy|csukuangfj|Supertone)\//i;
const moving = [], voiceFiles = [], cdn = [];
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const rel = path.relative(root, f);
  for (const m of text.matchAll(/https:\/\/huggingface\.co\/([\w.-]+\/[\w.-]+)\/resolve\/([\w.-]+)/g)) {
    const pinned = /^[0-9a-f]{40}$/.test(m[2]);
    (VOICE_HOSTS.test(m[0]) ? voiceFiles : moving).push({ file: rel, repo: m[1], rev: m[2], pinned });
    if (VOICE_HOSTS.test(m[0]) && !pinned) problems.push(`${rel}: ${m[1]} is fetched from the moving revision "${m[2]}"`);
  }
  for (const m of text.matchAll(/https:\/\/(cdn\.jsdelivr\.net\/npm\/[^"'`\s]+|cdnjs\.cloudflare\.com\/ajax\/libs\/[^"'`\s]+|unpkg\.com\/[^"'`\s]+)/g)) {
    const ok = /@\d+\.\d+\.\d+|\/\d+\.\d+\.\d+\//.test(m[0]) || /\$\{/.test(m[0]);
    cdn.push({ file: rel, url: m[0].slice(0, 110), versioned: ok });
    if (!ok) problems.push(`${rel}: CDN URL without a version: ${m[0].slice(0, 90)}`);
  }
}
const result = { checkedPackages: rows.length, packages: rows, voiceFiles, cdn, movingModelSources: moving, problems };
const out = process.argv.indexOf('--json');
if (out > 0) fs.writeFileSync(process.argv[out + 1], JSON.stringify(result, null, 2));
console.log(`speech packages checked: ${rows.length}, all exact: ${rows.every((r) => r.exact)}`);
console.log(`voice file sources: ${voiceFiles.length} (${voiceFiles.filter((v) => v.pinned).length} pinned to a commit), CDN scripts: ${cdn.length} (${cdn.filter((c) => c.versioned).length} versioned)`);
if (moving.length) console.log(`moving model sources (information only): ${moving.map((m) => `${m.repo}@${m.rev}`).join(', ')}`);
if (problems.length) { console.error(`\nSpeech dependency pinning failed:\n - ${problems.join('\n - ')}`); process.exit(1); }
console.log('Speech dependency pinning OK.');
