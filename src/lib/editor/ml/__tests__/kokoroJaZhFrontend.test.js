import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { jaToPhonemes, fromKuromoji, numberToKana, normalizeJa, phonemeChunks, spellAcronyms as jaSpell } from '../kokoroJaFrontend.js';
import { zhToPhonemes, syllableToPhonemes, integerToHan, numbersToHan, spellAcronyms as zhSpell } from '../kokoroZhFrontend.js';
import { kokoroJaZhLang, JAZH_DOWNLOAD, KOKORO_JAZH_VOICES } from '../../agent/kokoroJaZhVoices.js';

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const SYLLABLES = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/misaki-zh-syllables.json'), 'utf8'));
const REF = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/misaki-reference.json'), 'utf8'));
const strip = (s) => s.replace(/̯/g, '');
const lev = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
const agreement = (rows) => { let tot = 0, dist = 0; for (const [got, ref] of rows) { dist += lev(strip(got), strip(ref)); tot += strip(ref).length; } return 1 - dist / tot; };

describe('Mandarin front end (port of misaki zh)', () => {
  it('every pinyin syllable pypinyin can produce maps exactly like the Python original', () => {
    const bad = Object.entries(SYLLABLES).filter(([k, v]) => strip(syllableToPhonemes(k)) !== v);
    expect(Object.keys(SYLLABLES).length).toBeGreaterThan(2000);
    expect(bad).toEqual([]);
  });
  it('writes digits as Chinese numerals like cn2an', () => {
    expect(integerToHan('15')).toBe('十五');
    expect(integerToHan('105')).toBe('一百零五');
    expect(integerToHan('10086')).toBe('一万零八十六');
    expect(integerToHan('0')).toBe('零');
    expect(numbersToHan('2024年3月15日')).toBe('二零二四年三月十五日');
    expect(numbersToHan('50%')).toBe('百分之五十');
    expect(numbersToHan('3.14')).toBe('三点一四');
  });
  it('spells capital-letter words and keeps other Latin words', () => { expect(zhSpell('和ABC Roofing')).toBe('和诶比西 Roofing'); });
  it('turns a sentence into phonemes with an injected splitter and pinyin source', () => {
    const syl = { 你好: ['ni3', 'hao3'] };
    const ph = zhToPhonemes('你好', { segment: () => ['你好'], syllables: (r) => syl[r] });
    expect(ph).toBe('ni↓xau↓');
  });
  it('reads neutral tone (0 or 5) without a tone mark and keeps punctuation as a pause', () => {
    const ph = zhToPhonemes('了，', { segment: () => ['了'], syllables: () => ['le0'] });
    expect(ph).toBe('lɤ,');
  });
  it('agrees with the Python original on real sentences (jieba-wasm + pinyin-pro)', () => {
    const jieba = require('jieba-wasm'); const { pinyin } = require('pinyin-pro');
    const deps = { segment: (s) => jieba.cut(s, true), syllables: (s) => pinyin(s, { toneType: 'num', type: 'array', v: true, toneSandhi: false, nonZh: 'removed' }) };
    // the Python output keeps full-width punctuation (not in Kokoro's vocabulary); ours turns it into ASCII pauses, so punctuation is compared out
    const nop = (s) => strip(s).replace(/[，。？！、,.?!]/g, '');
    const rows = Object.values(REF.zh).filter((r) => !/ABC/.test(r.text)).map((r) => [nop(zhToPhonemes(r.text, deps)), nop(r.phonemes)]);
    expect(rows.length).toBeGreaterThan(15);
    expect(agreement(rows)).toBeGreaterThan(0.97);
  });
});

describe('Japanese front end (port of misaki ja)', () => {
  let tokenize; let words;
  beforeAll(async () => {
    const kuromoji = require('@sglkc/kuromoji');
    const tk = await new Promise((res, rej) => kuromoji.builder({ dicPath: path.join(here, '../../../../../node_modules/@sglkc/kuromoji/dict') }).build((e, t) => (e ? rej(e) : res(t))));
    tokenize = (s) => fromKuromoji(tk.tokenize(s));
    words = new Set(fs.readFileSync(path.join(here, '../kokoroJaWords.txt'), 'utf8').split('\n').filter(Boolean));
  }, 120000);
  it('reads numbers as kana like misaki num2kana', () => {
    expect(numberToKana('15')).toBe('じゅうご');
    expect(numberToKana('300')).toBe('さんびゃく');
    expect(numberToKana('3000')).toBe('さんぜん');
    expect(numberToKana('2024')).toBe('にせんにじゅうよん');
    expect(numberToKana('0')).toBe('ゼロ');
  });
  it('normalises width forms and spells capital-letter words', () => {
    expect(normalizeJa('ＡＢＣ １２３ ｶﾀｶﾅ')).toBe('エービーシー 123 カタカナ');
    expect(jaSpell('ABCルーフィング')).toBe('エービーシールーフィング');
  });
  it('handles the sound rules: particles, long vowels, small tsu, moraic n', () => {
    const t = (s) => jaToPhonemes(s, tokenize, words);
    expect(t('私は学校へ行きます')).toMatch(/βa .*ɡaʔkoː e /);   // は read wa, へ read e, small tsu, long o
    expect(t('本を読む')).toContain('hoɴ o ');                   // を read o, ん before a vowel-less boundary
    expect(t('勉強')).toContain('beŋkʲoː');                      // ん before k becomes ŋ
    expect(t('ちょっと')).toContain('ʔ');
  });
  it('reads a number with its counter the way a reader does (3時 san-ji, 4月 shi-gatsu)', () => {
    const t = (s) => jaToPhonemes(s, tokenize, words);
    expect(t('3時')).toMatch(/saɲʥi|saɴʥi/);
    expect(t('4月')).toContain('ɕiɡaʦɨ');
    expect(t('2人')).toContain('ɸɯtaɾʲi');
  });
  it('agrees with the Python original on real sentences (kuromoji IPADIC vs MeCab UniDic)', () => {
    const rows = Object.values(REF.ja).filter((r) => !/ABC/.test(r.text)).map((r) => [jaToPhonemes(r.text, tokenize, words), r.phonemes]);
    expect(rows.length).toBeGreaterThan(15);
    expect(agreement(rows)).toBeGreaterThan(0.95);
  });
  it('cuts long text into pieces under the 510-token limit, at sentence ends', () => {
    const text = 'こんにちは。'.repeat(120);
    const chunks = phonemeChunks(text, (s) => jaToPhonemes(s, tokenize, words));
    expect(chunks.length).toBeGreaterThan(1);
    expect(Math.max(...chunks.map((c) => c.length))).toBeLessThanOrEqual(400);
  });
});

describe('voice list', () => {
  it('has the 5 Japanese and 8 Mandarin voices and tells them apart by id', () => {
    expect(KOKORO_JAZH_VOICES.map(([id]) => id).filter((id) => kokoroJaZhLang(id) === 'ja')).toHaveLength(5);
    expect(KOKORO_JAZH_VOICES.map(([id]) => id).filter((id) => kokoroJaZhLang(id) === 'zh')).toHaveLength(8);
    expect(kokoroJaZhLang('af_heart')).toBeNull();
    expect(JAZH_DOWNLOAD.ja.mb).toBeGreaterThan(JAZH_DOWNLOAD.zh.mb);
  });
});
