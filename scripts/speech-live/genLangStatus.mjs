#!/usr/bin/env node
/** Prints the status.mjs lines for the Wave 3 language rows from the evidence files (only rows whose run passed are printed as verified). */
import fs from 'node:fs';
import path from 'node:path';
const BASE = 'docs/evidence/smart-speech/wave3-languages-library';
const plan = JSON.parse(fs.readFileSync(path.join(BASE, 'lang-plan.json'), 'utf8'));
const out = ['// Wave 3 languages (agent w3-lang), docs/evidence/smart-speech/wave3-languages-library/languages'];
const q = (s) => JSON.stringify(s);
for (const row of Object.keys(plan.rows)) {
  const f = path.join(BASE, 'languages', row.toLowerCase().replace(/[^a-z0-9]+/g, '-'), 'result.json');
  if (!fs.existsSync(f)) continue;
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (r.whisper.similarity < 0.7 || r.ocr.letterRecall < 0.5) continue;
  const ev = `${BASE}/languages/${path.basename(path.dirname(f))}: ${r.provider} voice ${r.voice} through the real window (Smart Speech -> Captions -> render) to an MP4 (${r.mp4.video} ${r.mp4.audio}, ${r.mp4.duration.toFixed(1)} s, mean ${r.mp4.meanDb} dB, max ${r.mp4.maxDb} dB); Whisper with the language forced heard it at ${r.whisper.similarity}; Tesseract (${r.ocr.lang}) read the burned-in caption, letter recall ${r.ocr.letterRecall}; window quality check: ${r.windowQualityCheck.items.map((i) => i.id + ' ' + i.cls.replace('is-', '')).join(', ') || 'none'}, paid-request check ${r.windowQualityCheck.paidCheck}`;
  out.push(`set('LANG', ${q(row)}, IV, { src: 'smartSpeechModal.js, speechRegistry.js, ' + ${q(r.provider)} + ' engine', ui: 'Smart Speech > engine, language, voice; Captions; Render', tests: 'tests/e2e/smart-speech-extra-Q-languages.spec.js', ev: ${q(ev)}, rem: 'Speech, voice, caption render and exported video verified in this language with this voice. Text was supplied in the language; translation into it is a separate row (TRN).' });`);
}
for (const [row, why] of Object.entries(plan.blocked)) out.push(`set('LANG', ${q(row)}, BL, { src: 'speechRegistry.js voice catalogue', ev: '${BASE}/lang-plan.json', rem: ${q(why)} });`);
console.log(out.join('\n'));
