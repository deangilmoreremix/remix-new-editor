import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { layoutWords, layoutCaptionFrame, breakUnits, SAFE_ZONES } from '../layout.js';

const measure = (t) => Array.from(t).length * 40; // 40 px per character, a space is 40 px too
const tok = (text, from = 0) => ({ text, fromMs: from, toMs: from + 500 });
const lineTexts = (r) => r.lines.map((l) => l.words.map((w) => w.text).join(''));

describe('language-specific wrapping (CAP-022)', () => {
  it('breaks Chinese, which has no spaces, between words so every line fits', () => {
    const r = layoutWords([tok('欢迎来到我们的牙科诊所，今天预约可免费获得一次检查。')], measure, 600);
    expect(r.lines.length).toBeGreaterThan(1);
    r.lines.forEach((l) => expect(l.width).toBeLessThanOrEqual(600));
    expect(lineTexts(r).join('')).toBe('欢迎来到我们的牙科诊所，今天预约可免费获得一次检查。');
  });
  it('never starts a line with closing punctuation and keeps an opening bracket with the word after it', () => {
    const r = layoutWords([tok('こんにちは'), tok('世界。')], measure, 200);
    expect(lineTexts(r)).toEqual(['こんにちは', '世界。']);
    r.lines.forEach((l) => expect(/^[。、，]/.test(l.words[0].text)).toBe(false));
    const q = layoutWords([tok('今日はとても良い天気です「'), tok('晴れ」です')], measure, 400);
    q.lines.forEach((l) => expect(/「$/.test(l.words[l.words.length - 1].text) && l.words.length > 1).toBe(false));
  });
  it('breaks Thai text (no spaces between words) and keeps letter clusters whole', () => {
    const r = layoutWords([tok('ยินดีต้อนรับสู่คลินิกทันตกรรมของเราวันนี้นัดหมายรับการตรวจฟรี')], measure, 600);
    expect(r.lines.length).toBeGreaterThan(1);
    r.lines.forEach((l) => expect(l.width).toBeLessThanOrEqual(600));
    expect(lineTexts(r).join('')).toBe('ยินดีต้อนรับสู่คลินิกทันตกรรมของเราวันนี้นัดหมายรับการตรวจฟรี');
  });
  it('joins Whisper tokens of an unspaced script with no gap, but keeps the gap for spaced words', () => {
    const j = layoutWords([tok('你好'), tok('世界', 500)], measure, 1000);
    expect(j.lines[0].width).toBe(4 * 40); // no space drawn between the two tokens
    const e = layoutWords([tok('hello'), tok(' world', 500)], measure, 1000);
    expect(e.lines[0].width).toBe(5 * 40 + 40 + 5 * 40);
  });
  it('leaves Latin, Hindi, Korean and Arabic wrapping on spaces exactly as before', () => {
    for (const text of ['one two three four', 'नमस्ते दुनिया आज', '안녕하세요 세계 오늘', 'مرحبا بالعالم اليوم']) {
      const words = text.split(' ').map((w, i) => tok((i ? ' ' : '') + w, i * 100));
      const r = layoutWords(words, measure, 100000);
      expect(r.lines).toHaveLength(1);
      expect(r.lines[0].words.map((w) => w.text)).toEqual(text.split(' '));
    }
    expect(breakUnits('hello')).toEqual(['hello']);
  });
  it('lays a wrapped CJK page out inside the frame, centred', () => {
    const page = { startMs: 0, durationMs: 2000, tokens: [tok('欢迎来到我们的牙科诊所，今天预约可免费获得一次检查。')] };
    const f = layoutCaptionFrame({ page, style: { fontSize: 5 }, ms: 100, width: 1000, height: 1000, measure: (t) => Array.from(t).length * 50 });
    expect(new Set(f.words.map((w) => w.cy)).size).toBeGreaterThan(1);
    f.words.forEach((w) => { expect(w.cx - w.width / 2).toBeGreaterThanOrEqual(0); expect(w.cx + w.width / 2).toBeLessThanOrEqual(1000); });
  });
});

describe('platform safe zones (CAP-019)', () => {
  const page = { startMs: 0, durationMs: 2000, tokens: [tok('Safe words here')] };
  const frame = (style) => layoutCaptionFrame({ page, style: { fontSize: 6, ...style }, ms: 100, width: 1080, height: 1920, measure: (t) => t.length * 30 });
  it('keeps a caption dragged to the very bottom or top inside the TikTok zone', () => {
    const z = SAFE_ZONES.tiktok;
    const low = frame({ positionY: 0.99, safeZone: 'tiktok' });
    const high = frame({ positionY: 0.01, safeZone: 'tiktok' });
    expect(Math.max(...low.words.map((w) => w.cy)) + low.lineH / 2).toBeLessThanOrEqual(1920 * (1 - z.bottom) + 0.01);
    expect(Math.min(...high.words.map((w) => w.cy)) - high.lineH / 2).toBeGreaterThanOrEqual(1920 * z.top - 0.01);
    expect(Math.max(...frame({ positionY: 0.99 }).words.map((w) => w.cy))).toBeGreaterThan(Math.max(...low.words.map((w) => w.cy)));
  });
  it('wraps to the width left of the platform buttons', () => {
    const long = { startMs: 0, durationMs: 2000, tokens: 'a long caption that needs several lines on a narrow safe area'.split(' ').map((w, i) => tok((i ? ' ' : '') + w, i * 100)) };
    const f = layoutCaptionFrame({ page: long, style: { fontSize: 6, safeZone: 'tiktok' }, ms: 100, width: 1080, height: 1920, measure: (t) => t.length * 30 });
    const z = SAFE_ZONES.tiktok;
    f.words.forEach((w) => { expect(w.cx - w.width / 2).toBeGreaterThanOrEqual(1080 * z.left - 0.01); expect(w.cx + w.width / 2).toBeLessThanOrEqual(1080 * (1 - z.right) + 0.01); });
  });
  it('uses the same numbers as the platform zones the layout editor shows', () => {
    const src = fs.readFileSync('src/features/personalization/shared/personalization/intelligence/safeZones.ts', 'utf8');
    for (const [id, z] of Object.entries(SAFE_ZONES)) {
      const m = new RegExp(`id: '${id}'[^}]*top: ([\\d.]+), bottom: ([\\d.]+), left: ([\\d.]+), right: ([\\d.]+)`).exec(src);
      expect(m, id).toBeTruthy();
      expect([z.top, z.bottom, z.left, z.right]).toEqual(m.slice(1).map(Number));
    }
  });
});

describe('captionPages with imported lines in languages written without spaces', () => {
  it('keeps a Chinese, a Japanese and a Thai subtitle line on their own pages instead of merging them', async () => {
    const { captionPages } = await import('../model.js');
    const cue = (text, startMs) => ({ text, startMs, endMs: startMs + 800, timestampMs: startMs, confidence: null });
    const pages = captionPages([
      cue('欢迎来到我们的牙科诊所今天预约即可免费检查', 200),
      cue('ようこそ私たちの歯科医院へ今日ご予約いただくと無料', 1200),
      cue('ยินดีต้อนรับสู่คลินิกทันตกรรมของเรานัดหมายวันนี้', 2200),
    ], { combineMs: 1000 });
    expect(pages).toHaveLength(3);
  });
  it('still groups single Chinese characters spoken one after another (word-level captions)', async () => {
    const { captionPages } = await import('../model.js');
    const cue = (text, startMs) => ({ text, startMs, endMs: startMs + 200, timestampMs: startMs, confidence: null });
    const pages = captionPages(['你', '好', '世', '界'].map((t, i) => cue(t, i * 200)), { combineMs: 1000 });
    expect(pages).toHaveLength(1);
  });
});

describe('subtitle file cues follow the pages that are drawn', () => {
  it('writes one WebVTT and one SRT cue per imported sentence', async () => {
    const { captionsToVtt, captionsToSrt } = await import('../model.js');
    const cue = (text, startMs) => ({ text, startMs, endMs: startMs + 800, timestampMs: startMs, confidence: null });
    const caps = [cue('Hello there friend', 200), cue('欢迎来到我们的牙科诊所今天预约', 1200), cue('Hola amigos buenos días', 2200)];
    expect(captionsToVtt(caps, { combineMs: 1000 }).match(/-->/g)).toHaveLength(3);
    expect(captionsToSrt(caps, { combineMs: 1000 }).trim().split(/\n\n/)).toHaveLength(3);
  });
});
