import { describe, it, expect } from 'vitest';
import { translateLine } from '../speechTranslate.js';
import { protect, restore, splitSegments, lostAmounts } from '../../../../features/personalization/shared/personalization/localAI/speech/protectedTokens';
import { checkTranslation } from '../../../../features/personalization/shared/personalization/localAI/translation/quality';
import { OPUS_PAIRS } from '../../../../features/personalization/shared/personalization/localAI/translation/TranslationProviderRegistry';

const fake = (id, run) => ({ id, label: id, sizeMB: () => 1, memoryMB: 1, availability: async () => 'ready', translate: async (texts, f, t) => run(texts, f, t) });

describe('placeholder styles for Arabic, Chinese and Japanese', () => {
  it('<n> and [n] restore exactly, tolerate spaces the model adds, and are numbered from 1', () => {
    for (const [style, wrap] of [['angle', (n) => `<${n}>`], ['square', (n) => `[${n}]`]]) {
      const p = protect('Hi {{firstName}}, welcome to Acme Dental.', { terms: ['Acme Dental'], style });
      expect(p.text).toBe(`Hi ${wrap(1)}, welcome to ${wrap(2)}.`);
      expect(restore(`你好 ${wrap(1)}，欢迎来到 ${wrap(2)}。`, p)).toMatchObject({ ok: true, text: '你好 {{firstName}}，欢迎来到 Acme Dental。' });
      expect(restore(style === 'angle' ? '你好 < 1 >，欢迎 <2>。' : '你好 [ 1 ]，欢迎 [2]。', p).ok).toBe(true);
      const lost = restore(`欢迎来到 ${wrap(2)}。`, p);
      expect(lost.ok).toBe(false);
      expect(lost.problems.join(' ')).toMatch(/Lost "\{\{firstName\}\}"/);
    }
  });
  it('literal leaves the words in place and only checks that each came back exactly as often as it went in', () => {
    const p = protect('Hi Sarah, thanks for choosing Acme Dental. Sarah, see you.', { terms: ['Sarah', 'Acme Dental'], style: 'literal' });
    expect(p.text).toBe('Hi Sarah, thanks for choosing Acme Dental. Sarah, see you.');
    expect(restore('こんにちは Sarah、Acme Dental ありがとう。Sarah、また。', p).ok).toBe(true);
    expect(restore('こんにちは Sarah、ACMDental ありがとう。Sarah、また。', p).problems).toEqual(['Lost "Acme Dental" in translation.']);
    expect(restore('こんにちは Sarah、Acme Dental ありがとう。', p).problems).toEqual(['Lost "Sarah" in translation.']);
  });
  it('a price stays in the sentence and its number must come back unchanged', () => {
    const p = protect('Your cleaning is only $49.99 this month, or 120 USD for two.', { style: 'angle' });
    expect(p.text).toContain('$49.99');
    expect(p.amounts).toEqual(['49.99', '120']);
    expect(lostAmounts('今月は49.99ドル、2回で120 USD', p)).toEqual([]);
    expect(lostAmounts('今月は49.9ドル', p)).toEqual(['The amount 49.99 was changed.', 'The amount 120 was changed.']);
    expect(restore('今月は49.9ドル', p).ok).toBe(false);
  });
  it('splitSegments follows the text order, not the order the placeholders were numbered in', () => {
    const p = protect('Hi Sarah, thanks for choosing Acme Dental.', { terms: ['Sarah', 'Acme Dental'], style: 'zqx' });
    // brand terms are numbered longest first, so "Acme Dental" is 0 although "Sarah" comes first in the text
    expect(splitSegments(p).map((s) => s.value)).toEqual(['Hi ', 'Sarah', ', thanks for choosing ', 'Acme Dental', '.']);
  });
});

describe('translateLine to ar, zh and ja', () => {
  it('tries <n> first for these targets and returns the protected words untouched', async () => {
    const seen = [];
    const zh = fake('opus-mt', (texts) => { seen.push(...texts); return texts.map((t) => t.replace('Hello', '你好').replace('welcome to', '欢迎来到').replace('Visit', '访问').replace('to book', '预订')); });
    const r = await translateLine({ text: 'Hello {{firstName}}, welcome to Acme Dental. Visit https://acme-dental.example to book.', from: 'en', to: 'zh', terms: ['Acme Dental'], providers: [zh] });
    expect(seen[0]).toBe('Hello <1>, welcome to <2>.');
    expect(r.text).toBe('你好 {{firstName}}, 欢迎来到 Acme Dental. 访问 https://acme-dental.example 预订.');
    expect(r.strategy).toBe('sentences');
  });
  it('moves to the next style when the model drops a <n>, and never speaks a line with a changed price', async () => {
    const calls = [];
    const dropAngle = fake('m2m100', (texts) => { calls.push(texts[0]); return texts.map((t) => (t.includes('<') ? 'こんにちは。' : t.includes('$') ? 'あなたの清掃は今月49ドルです。' : t)); });
    await expect(translateLine({ text: 'Hi Sarah, your cleaning is $49.99.', from: 'en', to: 'ja', terms: ['Sarah'], providers: [dropAngle] })).rejects.toThrow(/rejected/);
    // Japanese: stand-in names first (M2M100 copies them), then the word itself, then <n>, then [n]
    expect(calls[0]).toMatch(/^Hi Zorvax,/);
    expect(calls.some((c) => /^Hi Sarah,/.test(c))).toBe(true);
    expect(calls.some((c) => /<1>/.test(c))).toBe(true);
    expect(calls.some((c) => /\[1\]/.test(c))).toBe(true);
  });
  it('keeps rejecting the garbage the real runs produced, with the checker unchanged', () => {
    expect(checkTranslation('Hello and welcome to our dental clinic today', '你好 你好 你好 你好 你好 你好 你好 你好 你好 你好', 'zh').ok).toBe(false);
    expect(checkTranslation('Hello and welcome to our dental clinic today', 'また サラ を 産 ん で, Bonjour le monde et merci beaucoup', 'ja').ok).toBe(false);
    expect(checkTranslation('Hello {{firstName}} welcome to Acme Dental. Visit now.', 'أُجِي {{firstName}}في: Acme Dental:: زيارة زيارة', 'ar', ['{{firstName}}', 'Acme Dental']).ok).toBe(false);
  });
  it('lists no OPUS-MT checkpoint for English to Japanese (the only one on the hub, en-jap, is trained on Bible text)', () => {
    expect(OPUS_PAIRS.has('en-ja')).toBe(false);
    expect(OPUS_PAIRS.has('en-jap')).toBe(false);
    expect(OPUS_PAIRS.has('en-ar') && OPUS_PAIRS.has('en-zh')).toBe(true);
  });
});
