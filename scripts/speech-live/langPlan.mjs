#!/usr/bin/env node
/**
 * The per-language plan for the Wave 3 language spec: for each language row, which engine and voice to drive through the real window, and the line.
 * Supertonic ("multi") languages use the grid line; Piper / Kokoro rows take the line and voice that passed the voice matrix (results.json),
 * choosing the smallest passing model of the wanted locale. Rows no engine can produce (no voice for that accent or language) are listed as blocked.
 *   node scripts/speech-live/langPlan.mjs  -> docs/evidence/smart-speech/wave3-languages-library/lang-plan.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { GRID_LINES } from './supertonicGridLines.mjs';

const OUT = 'docs/evidence/smart-speech/wave3-languages-library';
const cases = JSON.parse(fs.readFileSync('docs/evidence/smart-speech/voice-matrix/results.json', 'utf8')).cases.filter((c) => c.ok && c.scope === 'voice');
const piper = (code, locale) => {
  const rows = cases.filter((c) => c.provider === 'piper' && c.language === code && (!locale || c.voice.startsWith(locale + '-')) && c.similarity >= 0.7);
  rows.sort((a, b) => (/-x_low|-low/.test(a.voice) ? 0 : 1) - (/-x_low|-low/.test(b.voice) ? 0 : 1) || b.similarity - a.similarity);
  return rows[0] && { provider: 'piper', voice: rows[0].voice, text: rows[0].text, code, matrixSimilarity: rows[0].similarity };
};
const local = (code, voice) => { const c = cases.find((x) => x.provider === 'local' && x.voice === voice); return c && { provider: 'local', voice, text: c.text, code, matrixSimilarity: c.similarity }; };
const multi = (code, voice = 'F1') => ({ provider: 'multi', voice, text: GRID_LINES[code].text, spoken: GRID_LINES[code].spoken, code });

const rows = {
  'American English': piper('en', 'en_US'), 'British English': piper('en', 'en_GB'),
  'European Spanish': piper('es', 'es_ES'), 'Mexican Spanish': piper('es', 'es_MX'), 'Latin American Spanish': cases.find((c) => c.voice === 'es_MX-claude-high') && { provider: 'piper', voice: 'es_MX-claude-high', text: cases.find((c) => c.voice === 'es_MX-claude-high').text, code: 'es', matrixSimilarity: 0.85 },
  French: multi('fr', 'F2'), German: multi('de', 'M1'), Italian: multi('it', 'F3'), 'Brazilian Portuguese': piper('pt', 'pt_BR'), 'European Portuguese': piper('pt', 'pt_PT'),
  Dutch: multi('nl', 'M2'), Swedish: multi('sv', 'F4'), Norwegian: piper('no'), Danish: multi('da', 'M3'), Finnish: multi('fi', 'F5'), Icelandic: piper('is'), Catalan: piper('ca'),
  Polish: multi('pl', 'M4'), Ukrainian: multi('uk', 'F1'), Russian: multi('ru', 'M5'), Romanian: multi('ro', 'F2'), Hungarian: multi('hu', 'M1'), Bulgarian: multi('bg', 'F3'), Czech: multi('cs', 'M2'),
  Slovak: multi('sk', 'F4'), Croatian: multi('hr', 'M3'), Serbian: piper('sr'), Slovenian: multi('sl', 'F5'), Estonian: multi('et', 'M4'), Latvian: multi('lv', 'F1'), Lithuanian: multi('lt', 'M5'), Greek: multi('el', 'F2'),
  'Mandarin Chinese': local('zh', 'zf_xiaobei'), Japanese: multi('ja', 'F3'), Korean: multi('ko', 'M1'), Hindi: multi('hi', 'F4'), Nepali: piper('ne'),
  Indonesian: multi('id', 'M2'), Vietnamese: multi('vi', 'F5'), Arabic: multi('ar', 'M3'), Turkish: multi('tr', 'F1'),
};
const missing = Object.entries(rows).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) throw new Error('no passing voice for ' + missing.join(', '));
const blocked = {
  'Australian English': 'no voice in any installed engine speaks an Australian accent (Kokoro: US and UK; Piper: en_US, en_GB; Supertonic: no accent labels)',
  'Canadian English': 'no voice speaks a Canadian accent', 'Indian English': 'no voice speaks an Indian accent', 'Irish English': 'no voice speaks an Irish accent', 'South African English': 'no voice speaks a South African accent',
  'Canadian French': 'no Canadian French voice (Piper fr_FR only; Kokoro fr-fr; Supertonic has no accent labels)',
  Cantonese: 'no engine offers Cantonese (Kokoro/Piper/Sherpa Chinese voices are Mandarin; Supertonic has no Chinese)',
};
for (const l of ['Bengali', 'Tamil', 'Telugu', 'Marathi', 'Gujarati', 'Punjabi', 'Urdu', 'Malay', 'Thai', 'Filipino', 'Burmese', 'Hebrew']) blocked[l] = 'no engine in the app offers this language (not in Supertonic, Kokoro, Piper or Sherpa voice lists)';
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'lang-plan.json'), JSON.stringify({ generatedAt: new Date().toISOString(), rows, blocked }, null, 2));
console.log(Object.keys(rows).length, 'rows,', Object.keys(blocked).length, 'blocked');
